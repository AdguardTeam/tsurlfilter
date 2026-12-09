/**
 * @file Tests for `scripts/ci/affected-classifier.mjs` and the CLI entry that
 * drives it.
 *
 * The unit tests feed the pure classifier synthetic changed-file lists and
 * never call git, the network or GitHub Actions; the package index is built
 * from the real workspace, so they also guard the workspace graph used by CI.
 * The end-to-end test at the bottom spawns the real CLI in a throwaway git
 * repository to pin the `git diff` invocation itself (rename handling).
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

test('null change list (push or other event) forces the full matrix', () => {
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

test('a real git rename out of a package keeps the package affected', () => {
    // The pure-classifier test above feeds both rename paths by hand, so it
    // cannot catch a deleted `--no-renames` flag: plain `git diff --name-only`
    // reports only the destination of a rename, which is a benign root path,
    // and the source package would silently drop out of the matrix. This test
    // drives the real CLI over a real rename so the flag stays pinned.
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'affected-classifier-e2e-'));
    // Every git call in this test pins the identity and disables signing: the
    // result must not depend on the machine's global git identity or gpg/ssh
    // signing config (GIT_CONFIG_* isolate it; the -c flags supply a fixed one).
    const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
    const gitArgs = ['-c', 'user.name=CI', '-c', 'user.email=ci@example.com', '-c', 'commit.gpgsign=false'];
    const git = (...args) => execFileSync('git', [...gitArgs, ...args], { cwd: fixture, encoding: 'utf8', env: gitEnv });

    try {
        // Fixture workspace: one package.json per target (the CLI's drift
        // assertions require every target's npm name to resolve) and one per
        // watched example. Names derive from the classifier module itself, so
        // the fixture cannot drift from the target list.
        for (const { target, npm } of targets) {
            if (!npm) continue;
            fs.mkdirSync(path.join(fixture, 'packages', target), { recursive: true });
            fs.writeFileSync(path.join(fixture, 'packages', target, 'package.json'), JSON.stringify({ name: npm }));
        }
        for (const watched of examplesWatched) {
            // Watched names usually resolve to the top-level packages already
            // created from the targets list; create a standalone example only
            // when a watched name is not covered there.
            if (targets.some(({ npm }) => npm === watched)) continue;
            fs.mkdirSync(path.join(fixture, 'packages', 'examples', watched.replace(/^@adguard\//, '')), { recursive: true });
            fs.writeFileSync(path.join(fixture, 'packages', 'examples', watched.replace(/^@adguard\//, ''), 'package.json'), JSON.stringify({ name: watched }));
        }
        fs.writeFileSync(path.join(fixture, 'packages', 'agtree', 'notes.md'), 'moved later\n');
        git('init', '--initial-branch=master');
        git('add', '.');
        git('commit', '-m', 'fixture');

        // A clone gives the CLI the origin/<BASE_REF> the pull_request diff
        // reads against.
        const clone = path.join(fixture, 'clone');
        execFileSync('git', [...gitArgs, 'clone', '--quiet', fixture, clone], { env: gitEnv });
        fs.mkdirSync(path.join(clone, 'docs'));
        execFileSync('git', [...gitArgs, 'mv', 'packages/agtree/notes.md', 'docs/moved.md'], { cwd: clone, env: gitEnv });
        execFileSync('git', [...gitArgs, 'commit', '-am', 'rename out of a package'], { cwd: clone, env: gitEnv });

        const outputFile = path.join(fixture, 'github-output.txt');
        const run = spawnSync(process.execPath, [path.join(repoRoot, 'scripts', 'ci', 'compute-affected-packages.mjs')], {
            cwd: clone,
            encoding: 'utf8',
            env: { ...gitEnv, EVENT_NAME: 'pull_request', BASE_REF: 'master', GITHUB_OUTPUT: outputFile },
        });

        assert.equal(run.status, 0, `CLI failed: ${run.stderr}`);
        const outputs = Object.fromEntries(fs.readFileSync(outputFile, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
        const { include } = JSON.parse(outputs.matrix.replace(/^matrix=/, ''));

        // Without --no-renames git reports only docs/moved.md, the matrix
        // comes back empty and this assertion fails.
        assert.deepEqual(include, [{ target: 'agtree' }]);
        assert.equal(outputs['root-affected'], 'false');
    } finally {
        fs.rmSync(fixture, { recursive: true, force: true });
    }
});
