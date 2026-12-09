/**
 * @file Tests for `scripts/ci/affected-classifier.mjs` and the CLI entry that
 * drives it.
 *
 * The unit tests feed the pure classifier and event planner synthetic inputs
 * and never call git, the network or GitHub Actions; the package index is
 * built from the real workspace, so they also guard the workspace graph used
 * by CI. The end-to-end tests at the bottom spawn the real CLI in a throwaway
 * git repository to pin the `git diff` invocations themselves (rename
 * handling and the master-push diff).
 */

import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
    classifyChangedFiles,
    createPackageIndex,
    examplesWatched,
    isBenignRootPath,
    masterRef,
    resolveChangedFilesPlan,
    targets,
} from '../scripts/ci/affected-classifier.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const dirByName = createPackageIndex(repoRoot);
const allTargets = targets.map(({ target }) => target);

/**
 * Classifies a synthetic change list against the real workspace.
 *
 * @param {string[] | null} changed Changed paths, or null for "no change list".
 * @returns {{ include: Array<{ target: string }>, rootAffected: boolean, affectedTargets: string[] }}
 * Classifier output.
 */
const classify = (changed) => classifyChangedFiles({ changed, dirByName, rootDir: repoRoot });

test('benign root CHANGELOG.md does not force the matrix', () => {
    const { include, rootAffected } = classify(['CHANGELOG.md']);

    assert.deepEqual(include, []);
    assert.equal(rootAffected, false);
});

test('workflow change does not force the matrix', () => {
    const { include, rootAffected } = classify(['.github/workflows/build.yml']);

    assert.deepEqual(include, []);
    assert.equal(rootAffected, false);
});

test('composite action change forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['.github/actions/docker-build/action.yml']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(allTargets.length, 11);
    assert.equal(rootAffected, true);
});

test('tswebextension change selects the package and its dependents', () => {
    const { include, rootAffected, affectedTargets } = classify(['packages/tswebextension/src/x.ts']);

    assert.deepEqual(affectedTargets, [
        'tswebextension',
        'adguard-api',
        'adguard-api-mv3',
        'examples',
    ]);
    assert.deepEqual(include, affectedTargets.map((target) => ({ target })));
    assert.equal(rootAffected, false);
});

test('a file renamed out of a package attributes the package, not the benign destination', () => {
    // With --no-renames git reports both paths of a rename; the deleted
    // packages/... path keeps the source package covered even though the
    // destination is a benign root path.
    const { affectedTargets, rootAffected } = classify([
        'docs/moved.md',
        'packages/tswebextension/src/moved.md',
    ]);

    assert.deepEqual(affectedTargets, [
        'tswebextension',
        'adguard-api',
        'adguard-api-mv3',
        'examples',
    ]);
    assert.equal(rootAffected, false);
});

test('unknown root path forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['foo.txt']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(rootAffected, true);
});

test('benign root change mixed with a package change keeps only the package matrix', () => {
    const mixed = classify(['CHANGELOG.md', 'packages/tswebextension/src/x.ts']);

    assert.deepEqual(mixed.affectedTargets, [
        'tswebextension',
        'adguard-api',
        'adguard-api-mv3',
        'examples',
    ]);
    assert.equal(mixed.rootAffected, false);
});

test('.github/docs change stays fail-closed and forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['.github/docs/x.md']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(rootAffected, true);
});

test('unattributed packages/ path forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['packages/foo/x.ts']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(rootAffected, true);
});

test('null change list (full run) forces the full matrix', () => {
    const { include, rootAffected } = classify(null);

    assert.deepEqual(include.map(({ target }) => target), allTargets);
    assert.equal(rootAffected, true);
});

test('benign root paths are limited to the documented set', () => {
    const benign = [
        'CHANGELOG.md',
        'README.md',
        'LICENSE',
        'docs/guide.md',
        '.github/pull_request_template.md',
        '.github/workflows/build.yml',
    ];
    const failClosed = [
        'Dockerfile',
        'pnpm-workspace.yaml',
        '.dockerignore',
        'scripts/ci/compute-affected-packages.mjs',
        '.github/actions/docker-build/action.yml',
        '.github/docs/x.md',
        'docs',
        '.github/workflows',
        'packages/foo/x.ts',
    ];

    for (const file of benign) {
        assert.equal(isBenignRootPath(file), true, `${file} must be benign`);
    }
    for (const file of failClosed) {
        assert.equal(isBenignRootPath(file), false, `${file} must force the full matrix`);
    }
});

test('examples are watched through their API dependencies', () => {
    assert.ok(examplesWatched.includes('@adguard/tswebextension'));
    assert.ok(examplesWatched.includes('@adguard/api'));
    assert.ok(examplesWatched.includes('@adguard/api-mv3'));

    const { affectedTargets } = classify(['packages/logger/src/index.ts']);

    assert.ok(affectedTargets.includes('logger'));
    assert.ok(affectedTargets.includes('examples'));
    assert.equal(affectedTargets.includes('css-tokenizer'), false);
});

/**
 * Builds a throwaway git workspace with one package.json per target (the CLI's
 * drift assertions require every target's npm name to resolve) and one per
 * watched example, commits it on master and clones it, so tests can commit on
 * top and the CLI can diff against `origin/master`.
 *
 * Every git call pins the identity and disables signing: the result must not
 * depend on the machine's global git identity or gpg/ssh signing config
 * (GIT_CONFIG_* isolate it; the -c flags supply a fixed one).
 *
 * @returns {{ root: string, clone: string, git: Function, gitEnv: object, gitArgs: string[] }}
 * Fixture paths plus a pinned-identity git runner bound to the fixture root.
 */
const createGitFixture = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'affected-classifier-e2e-'));
    const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
    const gitArgs = ['-c', 'user.name=CI', '-c', 'user.email=ci@example.com', '-c', 'commit.gpgsign=false'];
    const git = (...args) => execFileSync('git', [...gitArgs, ...args], { cwd: root, encoding: 'utf8', env: gitEnv });

    for (const { target, npm } of targets) {
        if (!npm) continue;
        fs.mkdirSync(path.join(root, 'packages', target), { recursive: true });
        fs.writeFileSync(path.join(root, 'packages', target, 'package.json'), JSON.stringify({ name: npm }));
    }
    for (const watched of examplesWatched) {
        // Watched names usually resolve to the top-level packages already
        // created from the targets list; create a standalone example only
        // when a watched name is not covered there.
        if (targets.some(({ npm }) => npm === watched)) continue;
        fs.mkdirSync(path.join(root, 'packages', 'examples', watched.replace(/^@adguard\//, '')), { recursive: true });
        fs.writeFileSync(path.join(root, 'packages', 'examples', watched.replace(/^@adguard\//, ''), 'package.json'), JSON.stringify({ name: watched }));
    }
    git('init', '--initial-branch=master');
    fs.writeFileSync(path.join(root, 'packages', 'agtree', 'notes.md'), 'moved later\n');
    git('add', '.');
    git('commit', '-m', 'fixture');

    const clone = path.join(root, 'clone');
    execFileSync('git', [...gitArgs, 'clone', '--quiet', root, clone], { env: gitEnv });
    return { root, clone, git, gitEnv, gitArgs };
};

/**
 * Runs the CLI inside the fixture clone with the given event environment.
 *
 * @param {object} fixture The createGitFixture() result.
 * @param {Record<string, string>} eventEnv Event fields (EVENT_NAME, BASE_REF,
 * GITHUB_REF, BEFORE_SHA).
 * @returns {{ status: number | null, stderr: string, outputs: Record<string, string> }}
 * Process result plus the parsed GITHUB_OUTPUT key/value map.
 */
const runCli = (fixture, eventEnv) => {
    const outputFile = path.join(fixture.root, 'github-output.txt');
    const run = spawnSync(process.execPath, [path.join(repoRoot, 'scripts', 'ci', 'compute-affected-packages.mjs')], {
        cwd: fixture.clone,
        encoding: 'utf8',
        env: { ...fixture.gitEnv, GITHUB_OUTPUT: outputFile, ...eventEnv },
    });
    const outputs = Object.fromEntries(fs.readFileSync(outputFile, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
    return { status: run.status, stderr: run.stderr, outputs };
};

test('a real git rename out of a package keeps the package affected', async () => {
    // The pure-classifier test above feeds both rename paths by hand, so it
    // cannot catch a deleted `--no-renames` flag: plain `git diff --name-only`
    // reports only the destination of a rename, which is a benign root path,
    // and the source package would silently drop out of the matrix. This test
    // drives the real CLI over a real rename so the flag stays pinned.
    const fixture = createGitFixture();

    fs.mkdirSync(path.join(fixture.clone, 'docs'));
    execFileSync('git', [...fixture.gitArgs, 'mv', 'packages/agtree/notes.md', 'docs/moved.md'], { cwd: fixture.clone, env: fixture.gitEnv });
    execFileSync('git', [...fixture.gitArgs, 'commit', '-am', 'rename out of a package'], { cwd: fixture.clone, env: fixture.gitEnv });

    const { status, stderr, outputs } = runCli(fixture, { EVENT_NAME: 'pull_request', BASE_REF: 'master' });
    assert.equal(status, 0, `CLI failed: ${stderr}`);
    const { include } = JSON.parse(outputs.matrix.replace(/^matrix=/, ''));

    // Without --no-renames git reports only docs/moved.md, the matrix
    // comes back empty and this assertion fails.
    assert.deepEqual(include, [{ target: 'agtree' }]);
    assert.equal(outputs['root-affected'], 'false');

    await fs.promises.rm(fixture.root, { recursive: true, force: true });
});

test('a master push diffs its own before..HEAD range', async () => {
    const fixture = createGitFixture();

    fs.writeFileSync(path.join(fixture.clone, 'packages', 'agtree', 'changed.ts'), 'export {};\n');
    execFileSync('git', [...fixture.gitArgs, 'add', '.'], { cwd: fixture.clone, env: fixture.gitEnv });
    execFileSync('git', [...fixture.gitArgs, 'commit', '-m', 'change agtree'], { cwd: fixture.clone, env: fixture.gitEnv });
    const beforeSha = execFileSync('git', [...fixture.gitArgs, 'rev-parse', 'HEAD~1'], { cwd: fixture.clone, encoding: 'utf8' }).trim();

    const { status, stderr, outputs } = runCli(fixture, {
        EVENT_NAME: 'push',
        GITHUB_REF: 'refs/heads/master',
        BEFORE_SHA: beforeSha,
    });
    assert.equal(status, 0, `CLI failed: ${stderr}`);
    const { include } = JSON.parse(outputs.matrix.replace(/^matrix=/, ''));
    assert.deepEqual(include, [{ target: 'agtree' }]);
    assert.equal(outputs['root-affected'], 'false');

    await fs.promises.rm(fixture.root, { recursive: true, force: true });
});

test('an unreachable previous commit falls back to the full matrix', async () => {
    const fixture = createGitFixture();

    fs.writeFileSync(path.join(fixture.clone, 'packages', 'agtree', 'changed.ts'), 'export {};\n');
    execFileSync('git', [...fixture.gitArgs, 'add', '.'], { cwd: fixture.clone, env: fixture.gitEnv });
    execFileSync('git', [...fixture.gitArgs, 'commit', '-m', 'change agtree'], { cwd: fixture.clone, env: fixture.gitEnv });

    // Well-formed 40-hex but never fetched: the force-push case. The CLI must
    // probe reachability and overstate to a full run instead of failing.
    const { status, stderr, outputs } = runCli(fixture, {
        EVENT_NAME: 'push',
        GITHUB_REF: 'refs/heads/master',
        BEFORE_SHA: '1234567890abcdef1234567890abcdef12345678',
    });
    assert.equal(status, 0, `CLI failed: ${stderr}`);
    const { include } = JSON.parse(outputs.matrix.replace(/^matrix=/, ''));
    assert.equal(include.length, targets.length);
    assert.equal(outputs['root-affected'], 'true');

    await fs.promises.rm(fixture.root, { recursive: true, force: true });
});

const realSha = '97adc0ad9e95dcf3c4dd1cf2f6ee6a3f4d7f4c8e';
const zeroSha = '0'.repeat(40);

test('planner diffs pull requests against the base branch', () => {
    const plan = resolveChangedFilesPlan({
        eventName: 'pull_request',
        ref: 'refs/pull/42/merge',
        baseRef: 'master',
        beforeSha: undefined,
    });

    assert.deepEqual(plan, { mode: 'diff-base' });
});

test('planner requires a base branch for pull requests', () => {
    assert.throws(
        () => resolveChangedFilesPlan({
            eventName: 'pull_request',
            ref: 'refs/pull/42/merge',
            baseRef: '',
            beforeSha: undefined,
        }),
        /Missing BASE_REF/,
    );
});

test('planner diffs master pushes against the previous commit', () => {
    // Pins the constant: GITHUB_REF carries the literal ref, so a renamed
    // masterRef must fail here instead of silently degrading to full runs.
    assert.equal(masterRef, 'refs/heads/master');

    const plan = resolveChangedFilesPlan({
        eventName: 'push',
        ref: masterRef,
        beforeSha: realSha,
    });

    assert.deepEqual(plan, { mode: 'diff-before' });
});

test('planner runs the full suite for a master push without a usable previous commit', () => {
    for (const beforeSha of [undefined, '', zeroSha]) {
        const plan = resolveChangedFilesPlan({
            eventName: 'push',
            ref: masterRef,
            beforeSha,
        });

        assert.deepEqual(plan, { mode: 'full' }, `beforeSha=${String(beforeSha)}`);
    }
});

test('planner runs the full suite for pushes to other branches', () => {
    for (const ref of [
        'refs/heads/release/browser-extension-v5.6',
        'refs/heads/some-feature',
        'refs/tags/v1.0.0',
    ]) {
        const plan = resolveChangedFilesPlan({
            eventName: 'push',
            ref,
            beforeSha: realSha,
        });

        assert.deepEqual(plan, { mode: 'full' }, ref);
    }
});

test('planner runs the full suite for schedule and workflow_dispatch', () => {
    for (const eventName of ['schedule', 'workflow_dispatch', 'repository_dispatch']) {
        const plan = resolveChangedFilesPlan({
            eventName,
            ref: masterRef,
            beforeSha: zeroSha,
        });

        assert.deepEqual(plan, { mode: 'full' }, eventName);
    }
});
