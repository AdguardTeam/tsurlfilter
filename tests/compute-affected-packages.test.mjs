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
    isBenignPath,
    masterRef,
    resolveChangedFilesPlan,
    targets,
} from '../scripts/ci/affected-classifier.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const dirByName = createPackageIndex(repoRoot);
const allTargets = targets.map(({ target }) => target);

/**
 * Targets of `@adguard/tswebextension` and of every package that depends on it.
 */
const tswebextensionWithDependents = ['tswebextension', 'adguard-api', 'adguard-api-mv3', 'examples'];

/**
 * Targets of `@adguard/tsurlfilter` and of every package that depends on it.
 */
const tsurlfilterWithDependents = ['tsurlfilter', 'dnr-converter', 'dnr-rulesets', ...tswebextensionWithDependents];

/**
 * Targets of `@adguard/agtree` and of every package that depends on it.
 */
const agtreeWithDependents = ['agtree', ...tsurlfilterWithDependents];

/**
 * Classifies a synthetic change list against the real workspace.
 *
 * @param {string[] | null} changed Changed paths, or null for "no change list".
 * @returns {{ include: Array<{ target: string }>, rootAffected: boolean, affectedTargets: string[], withoutDependents: string[] }}
 * Classifier output.
 */
const classify = (changed) => classifyChangedFiles({ changed, dirByName, rootDir: repoRoot });

test('benign root CHANGELOG.md does not force the matrix', () => {
    const { include, rootAffected } = classify(['CHANGELOG.md']);

    assert.deepEqual(include, []);
    assert.equal(rootAffected, false);
});

test('a self-contained workflow change does not force the matrix', () => {
    // Workflows that do not run package jobs (mirror, companiesdb, release
    // plumbing) stay benign: they exercise their own behavior when they
    // trigger, and the workflows job validates the repo scripts on every PR.
    const { include, rootAffected } = classify(['.github/workflows/mirror.yml']);

    assert.deepEqual(include, []);
    assert.equal(rootAffected, false);
});

test('build.yml and devex-bridge.yml changes force the full matrix', () => {
    // These two workflows define the package/bridge jobs and their Docker
    // targets, so a semantic edit (a wrong target, a broken job) must fail on
    // the PR run instead of surfacing only after the merge.
    for (const file of ['.github/workflows/build.yml', '.github/workflows/devex-bridge.yml']) {
        const { affectedTargets, rootAffected } = classify([file]);

        assert.deepEqual(affectedTargets, allTargets, file);
        assert.equal(rootAffected, true, file);
    }
});

test('composite action change forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['.github/actions/docker-build/action.yml']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(allTargets.length, 11);
    assert.equal(rootAffected, true);
});

test('tswebextension change selects the package and its dependents', () => {
    const { include, rootAffected, affectedTargets } = classify(['packages/tswebextension/src/x.ts']);

    assert.deepEqual(affectedTargets, tswebextensionWithDependents);
    assert.deepEqual(include, affectedTargets.map((target) => ({ target })));
    assert.equal(rootAffected, false);
});

test('a file renamed out of a package attributes the package, not the benign destination', () => {
    // With --no-renames git reports both paths of a rename; the deleted
    // packages/... path keeps the source package covered even though the
    // destination is a benign root path.
    const { affectedTargets, rootAffected } = classify([
        'docs/moved.ts',
        'packages/tswebextension/src/moved.ts',
    ]);

    assert.deepEqual(affectedTargets, tswebextensionWithDependents);
    assert.equal(rootAffected, false);
});

test('unknown root path forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['foo.txt']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(rootAffected, true);
});

test('benign root change mixed with a package change keeps only the package matrix', () => {
    const mixed = classify(['CHANGELOG.md', 'packages/tswebextension/src/x.ts']);

    assert.deepEqual(mixed.affectedTargets, tswebextensionWithDependents);
    assert.equal(mixed.rootAffected, false);
});

test('a package CHANGELOG.md-only change skips CI', () => {
    // Release PRs touch only packages/<pkg>/CHANGELOG.md: the version is
    // injected at publish time, so neither the package nor its dependents
    // need a CI run (AG-63644).
    const { include, rootAffected, changelogOnly } = classify(['packages/agtree/CHANGELOG.md']);

    assert.deepEqual(include, []);
    assert.equal(rootAffected, false);
    assert.equal(changelogOnly, true);
});

test('a changelog change mixed with code keeps the matrix', () => {
    // Only a package-root CHANGELOG.md is ignored; any other file in the
    // directory still counts as a change. The real workspace graph applies:
    // agtree's dependents (tsurlfilter and up) come back with it.
    const { affectedTargets, rootAffected, changelogOnly } = classify([
        'packages/agtree/CHANGELOG.md',
        'packages/agtree/src/x.ts',
    ]);

    assert.deepEqual(affectedTargets, agtreeWithDependents);
    assert.equal(rootAffected, false);
    assert.equal(changelogOnly, false);
});

test('.github/docs change does not force the matrix', () => {
    const { include, rootAffected } = classify(['.github/docs/prepare-release-monorepo.md']);

    assert.deepEqual(include, []);
    assert.equal(rootAffected, false);
});

test('root .gitignore change does not force the matrix', () => {
    const { include, rootAffected } = classify(['.gitignore']);

    assert.deepEqual(include, []);
    assert.equal(rootAffected, false);
});

test('Markdown in packages/benchmarks does not force the matrix', () => {
    const { include, rootAffected } = classify(['packages/benchmarks/DEVELOPMENT.md']);

    assert.deepEqual(include, []);
    assert.equal(rootAffected, false);
});

test('any other file in packages/benchmarks forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['packages/benchmarks/run.ts']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(rootAffected, true);
});

test('unattributed packages/ path forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['packages/foo/x.ts']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(rootAffected, true);
});

test('Markdown in an unknown packages/ directory forces the full matrix', () => {
    const { affectedTargets, rootAffected } = classify(['packages/foo/README.md']);

    assert.deepEqual(affectedTargets, allTargets);
    assert.equal(rootAffected, true);
});

test('a test-only change selects only the package itself', () => {
    const { include, rootAffected } = classify(['packages/agtree/test/parser/x.test.ts']);

    assert.deepEqual(include, [{ target: 'agtree' }]);
    assert.equal(rootAffected, false);
});

test('a change in the tests directory of logger selects only logger', () => {
    // logger is the only package that keeps its tests in tests/.
    const { affectedTargets, rootAffected } = classify(['packages/logger/tests/logger.test.ts']);

    assert.deepEqual(affectedTargets, ['logger']);
    assert.equal(rootAffected, false);
});

test('a change in the e2e directory selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/adguard-api-mv3/e2e/index.spec.ts']);

    assert.deepEqual(affectedTargets, ['adguard-api-mv3']);
    assert.equal(rootAffected, false);
});

test('tswebextension tests do not select the example apps', () => {
    const { affectedTargets, rootAffected } = classify(['packages/tswebextension/test/lib/x.test.ts']);

    assert.deepEqual(affectedTargets, ['tswebextension']);
    assert.equal(rootAffected, false);
});

test('a package README.md change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/README.md']);

    assert.deepEqual(affectedTargets, ['agtree']);
    assert.equal(rootAffected, false);
});

test('Markdown next to the package sources selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/src/structural/README.md']);

    assert.deepEqual(affectedTargets, ['agtree']);
    assert.equal(rootAffected, false);
});

test('a README.md of an example app selects only the examples target', () => {
    const { affectedTargets, rootAffected } = classify(['packages/examples/tswebextension-mv3/README.md']);

    assert.deepEqual(affectedTargets, ['examples']);
    assert.equal(rootAffected, false);
});

test('an .eslintrc change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/.eslintrc.cjs']);

    assert.deepEqual(affectedTargets, ['agtree']);
    assert.equal(rootAffected, false);
});

test('a nested .eslintrc change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/scripts/.eslintrc.cjs']);

    assert.deepEqual(affectedTargets, ['agtree']);
    assert.equal(rootAffected, false);
});

test('an .eslintignore change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/.eslintignore']);

    assert.deepEqual(affectedTargets, ['agtree']);
    assert.equal(rootAffected, false);
});

test('a flat ESLint config change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/dnr-rulesets/eslint.config.mjs']);

    assert.deepEqual(affectedTargets, ['dnr-rulesets']);
    assert.equal(rootAffected, false);
});

test('a Vitest config change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/vitest.config.ts']);

    assert.deepEqual(affectedTargets, ['agtree']);
    assert.equal(rootAffected, false);
});

test('a Vitest setup file change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/tswebextension/vitest.setup.ts']);

    assert.deepEqual(affectedTargets, ['tswebextension']);
    assert.equal(rootAffected, false);
});

test('an extra Vitest config change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/vitest.bench.config.ts']);

    assert.deepEqual(affectedTargets, ['agtree']);
    assert.equal(rootAffected, false);
});

test('a benign change mixed with a test change selects only the package itself', () => {
    const { affectedTargets, rootAffected } = classify([
        '.gitignore',
        'packages/agtree/test/parser/x.test.ts',
    ]);

    assert.deepEqual(affectedTargets, ['agtree']);
    assert.equal(rootAffected, false);
});

test('a test change mixed with a source change keeps the dependents', () => {
    const { affectedTargets, rootAffected } = classify([
        'packages/agtree/src/x.ts',
        'packages/agtree/test/parser/x.test.ts',
    ]);

    assert.deepEqual(affectedTargets, agtreeWithDependents);
    assert.equal(rootAffected, false);
});

test('tests of one package do not add dependents to a source change in another', () => {
    const { affectedTargets, rootAffected } = classify([
        'packages/css-tokenizer/test/css-tokenizer/x.test.ts',
        'packages/tswebextension/src/x.ts',
    ]);

    assert.deepEqual(affectedTargets, ['css-tokenizer', ...tswebextensionWithDependents]);
    assert.equal(rootAffected, false);
});

test('a test directory inside the package sources keeps the dependents', () => {
    // Only the top-level test directories count as tests.
    const { affectedTargets, rootAffected } = classify(['packages/agtree/src/test/x.ts']);

    assert.deepEqual(affectedTargets, agtreeWithDependents);
    assert.equal(rootAffected, false);
});

test('a test-only change reports the package as selected without its dependents', () => {
    const { withoutDependents } = classify([
        'packages/agtree/test/parser/x.test.ts',
        'packages/tswebextension/src/x.ts',
    ]);

    assert.deepEqual(withoutDependents, ['agtree']);
});

test('a package is not reported when its dependency selects all the dependents', () => {
    const { affectedTargets, withoutDependents } = classify([
        'packages/agtree/test/parser/x.test.ts',
        'packages/css-tokenizer/src/x.ts',
    ]);

    assert.deepEqual(affectedTargets, ['css-tokenizer', ...agtreeWithDependents]);
    assert.deepEqual(withoutDependents, []);
});

test('a package is not reported when one of its dependents selects all the others', () => {
    const { affectedTargets, withoutDependents } = classify([
        'packages/agtree/test/parser/x.test.ts',
        'packages/tsurlfilter/src/x.ts',
    ]);

    assert.deepEqual(affectedTargets, agtreeWithDependents);
    assert.deepEqual(withoutDependents, []);
});

test('the full matrix reports no package as selected without its dependents', () => {
    const { rootAffected, withoutDependents } = classify(['Dockerfile', 'packages/agtree/test/parser/x.test.ts']);

    assert.equal(rootAffected, true);
    assert.deepEqual(withoutDependents, []);
});

test('a package.json change keeps the dependents', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/package.json']);

    assert.deepEqual(affectedTargets, agtreeWithDependents);
    assert.equal(rootAffected, false);
});

test('the package.json of a test fixture keeps the dependents', () => {
    // The fixture is a workspace project, so `pnpm install` in the jobs of the
    // dependents checks its manifest against the lockfile.
    const { affectedTargets, rootAffected } = classify(['packages/tsurlfilter/test/builders/rollup-ts/package.json']);

    assert.deepEqual(affectedTargets, tsurlfilterWithDependents);
    assert.equal(rootAffected, false);
});

test('a tsconfig change keeps the dependents', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/tsconfig.json']);

    assert.deepEqual(affectedTargets, agtreeWithDependents);
    assert.equal(rootAffected, false);
});

test('a build config change keeps the dependents', () => {
    const { affectedTargets, rootAffected } = classify(['packages/agtree/rollup.config.ts']);

    assert.deepEqual(affectedTargets, agtreeWithDependents);
    assert.equal(rootAffected, false);
});

test('a package script change keeps the dependents', () => {
    // The agtree build runs scripts/transform-dts.ts.
    const { affectedTargets, rootAffected } = classify(['packages/agtree/scripts/transform-dts.ts']);

    assert.deepEqual(affectedTargets, agtreeWithDependents);
    assert.equal(rootAffected, false);
});

test('null change list (full run) forces the full matrix', () => {
    const { include, rootAffected } = classify(null);

    assert.deepEqual(include.map(({ target }) => target), allTargets);
    assert.equal(rootAffected, true);
});

test('benign paths are limited to the documented set', () => {
    const benign = [
        'CHANGELOG.md',
        'README.md',
        'LICENSE',
        '.gitignore',
        'docs/guide.md',
        '.github/pull_request_template.md',
        '.github/docs/prepare-release-monorepo.md',
        '.github/workflows/mirror.yml',
        'packages/benchmarks/DEVELOPMENT.md',
        'packages/examples/DEVELOPMENT.md',
    ];
    const failClosed = [
        'Dockerfile',
        'pnpm-workspace.yaml',
        '.dockerignore',
        'scripts/ci/compute-affected-packages.mjs',
        '.github/actions/docker-build/action.yml',
        '.github/docs',
        'docs',
        '.github/workflows',
        '.github/workflows/build.yml',
        '.github/workflows/devex-bridge.yml',
        'packages/foo/x.ts',
        'packages/foo/README.md',
        'packages/foo/.gitignore',
        'packages/benchmarks/run.ts',
        'packages/examples/new-app/README.md',
    ];

    for (const file of benign) {
        assert.equal(isBenignPath(file), true, `${file} must be benign`);
    }
    for (const file of failClosed) {
        assert.equal(isBenignPath(file), false, `${file} must force the full matrix`);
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
 * Creates the throwaway git repository the end-to-end tests clone and run the
 * CLI in: one package.json per target and one per watched example, so the
 * CLI's drift assertions pass over the synthetic workspace. Every git call
 * pins the identity and disables signing: the result must not depend on the
 * machine's global git identity or gpg/ssh signing config (GIT_CONFIG_*
 * isolate it; the -c flags supply a fixed one).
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

    // A clone gives the CLI the origin/<BASE_REF> the pull_request diff reads
    // against.
    const clone = path.join(root, 'clone');
    execFileSync('git', [...gitArgs, 'clone', '--quiet', root, clone], { env: gitEnv });
    return { root, clone, git, gitEnv, gitArgs };
};

/**
 * Runs the CLI inside the fixture clone with the given event environment.
 *
 * The $GITHUB_OUTPUT file is read only when the process succeeded: on a
 * failure the caller asserts `status` first and keeps `stderr` — the
 * diagnostic these tests exist for. Reading a file the dying CLI never wrote
 * would replace the real error with ENOENT.
 *
 * @param {object} fixture The createGitFixture() result.
 * @param {Record<string, string>} eventEnv Event fields (EVENT_NAME, BASE_REF).
 * @returns {{ status: number | null, stderr: string, outputs: Record<string, string> | null }}
 * Process result plus the parsed GITHUB_OUTPUT key/value map (null on failure).
 */
const runCli = (fixture, eventEnv) => {
    const outputFile = path.join(fixture.root, 'github-output.txt');
    const run = spawnSync(process.execPath, [path.join(repoRoot, 'scripts', 'ci', 'compute-affected-packages.mjs')], {
        cwd: fixture.clone,
        encoding: 'utf8',
        env: { ...fixture.gitEnv, GITHUB_OUTPUT: outputFile, ...eventEnv },
    });
    const outputs = run.status === 0
        ? Object.fromEntries(fs.readFileSync(outputFile, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
        : null;
    return { status: run.status, stderr: run.stderr, outputs };
};

test('a real git rename out of a package keeps the package affected', () => {
    // The pure-classifier test above feeds both rename paths by hand, so it
    // cannot catch a deleted `--no-renames` flag: plain `git diff --name-only`
    // reports only the destination of a rename, which is a benign root path,
    // and the source package would silently drop out of the matrix. This test
    // drives the real CLI over a real rename so the flag stays pinned.
    const fixture = createGitFixture();

    try {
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
    } finally {
        fs.rmSync(fixture.root, { recursive: true, force: true });
    }
});

test('a non-ASCII path inside a package attributes the package', () => {
    // Without -z git quotes non-ASCII paths ("packages/.../\321...") — the
    // quoted form matches neither packages/ nor a benign rule, so the matrix
    // silently over-tests to the full run. Driving the real CLI over a file
    // whose name needs quoting keeps the flag pinned, the way the rename test
    // above pins --no-renames.
    const fixture = createGitFixture();

    try {
        const srcDir = path.join(fixture.clone, 'packages', 'tswebextension', 'src');
        fs.mkdirSync(srcDir, { recursive: true });
        fs.writeFileSync(path.join(srcDir, 'файл.ts'), 'export {};\n');
        execFileSync('git', [...fixture.gitArgs, 'add', '.'], { cwd: fixture.clone, env: fixture.gitEnv });
        execFileSync('git', [...fixture.gitArgs, 'commit', '-m', 'non-ascii path'], { cwd: fixture.clone, env: fixture.gitEnv });

        const { status, stderr, outputs } = runCli(fixture, { EVENT_NAME: 'pull_request', BASE_REF: 'master' });
        assert.equal(status, 0, `CLI failed: ${stderr}`);
        const { include } = JSON.parse(outputs.matrix.replace(/^matrix=/, ''));

        // Without -z the quoted path fails the packages/ prefix check and the
        // matrix comes back as the full run (rootAffected). The fixture has no
        // workspace edges, so only tswebextension itself plus the examples
        // watcher come back (same shape the rename test asserts).
        assert.deepEqual(include.map(({ target }) => target), [
            'tswebextension',
            'examples',
        ]);
        assert.equal(outputs['root-affected'], 'false');
    } finally {
        fs.rmSync(fixture.root, { recursive: true, force: true });
    }
});

test('a master push diffs its own before..HEAD range', () => {
    // Three commits touch different packages and `before` points at the first
    // one, so before..HEAD covers exactly the middle and last commits. Both
    // substitutions a careless CLI could make yield a different matrix —
    // HEAD~1..HEAD drops the middle commit and origin/master...HEAD adds the
    // first one — so ignoring BEFORE_SHA fails here either way (a single
    // commit on top of the clone cannot tell those diffs apart).
    const fixture = createGitFixture();

    try {
        const commitFile = (dir, name) => {
            fs.writeFileSync(path.join(fixture.clone, 'packages', dir, name), 'export {};\n');
            execFileSync('git', [...fixture.gitArgs, 'add', '.'], { cwd: fixture.clone, env: fixture.gitEnv });
            execFileSync('git', [...fixture.gitArgs, 'commit', '-m', `touch ${dir}`], { cwd: fixture.clone, env: fixture.gitEnv });
        };

        commitFile('logger', 'first.ts');
        commitFile('css-tokenizer', 'second.ts');
        commitFile('agtree', 'third.ts');
        const beforeSha = execFileSync('git', [...fixture.gitArgs, 'rev-parse', 'HEAD~2'], { cwd: fixture.clone, encoding: 'utf8' }).trim();

        const { status, stderr, outputs } = runCli(fixture, {
            EVENT_NAME: 'push',
            GITHUB_REF: 'refs/heads/master',
            BEFORE_SHA: beforeSha,
        });
        assert.equal(status, 0, `CLI failed: ${stderr}`);
        const { include } = JSON.parse(outputs.matrix.replace(/^matrix=/, ''));

        // Exactly the two commits after `before`: the logger commit sits at
        // `before` itself and must NOT be in the diff.
        assert.deepEqual(include.map(({ target }) => target), ['css-tokenizer', 'agtree']);
        assert.equal(outputs['root-affected'], 'false');
    } finally {
        fs.rmSync(fixture.root, { recursive: true, force: true });
    }
});

test('an unreachable previous commit falls back to the full matrix', () => {
    const fixture = createGitFixture();

    try {
        fs.writeFileSync(path.join(fixture.clone, 'packages', 'agtree', 'changed.ts'), 'export {};\n');
        execFileSync('git', [...fixture.gitArgs, 'add', '.'], { cwd: fixture.clone, env: fixture.gitEnv });
        execFileSync('git', [...fixture.gitArgs, 'commit', '-m', 'change agtree'], { cwd: fixture.clone, env: fixture.gitEnv });

        // Well-formed 40-hex but never fetched: the force-push case. The CLI
        // must probe reachability and overstate to a full run instead of
        // failing.
        const { status, stderr, outputs } = runCli(fixture, {
            EVENT_NAME: 'push',
            GITHUB_REF: 'refs/heads/master',
            BEFORE_SHA: '1234567890abcdef1234567890abcdef12345678',
        });
        assert.equal(status, 0, `CLI failed: ${stderr}`);
        const { include } = JSON.parse(outputs.matrix.replace(/^matrix=/, ''));
        assert.equal(include.length, targets.length);
        assert.equal(outputs['root-affected'], 'true');
    } finally {
        fs.rmSync(fixture.root, { recursive: true, force: true });
    }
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
