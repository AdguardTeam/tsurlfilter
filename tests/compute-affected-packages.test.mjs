/**
 * @file Unit tests for `scripts/ci/affected-classifier.mjs`.
 *
 * The classifier is pure: these tests feed synthetic changed-file lists and
 * never call git, the network or GitHub Actions. The package index is built
 * from the real workspace, so the tests also guard the workspace graph used by
 * CI.
 */

import assert from 'node:assert/strict';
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
const classify = (changed) => classifyChangedFiles({ changed, dirByName });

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
