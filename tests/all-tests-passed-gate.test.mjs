/**
 * @file Regression tests for the `all-tests-passed` aggregate gate defined
 * inline in `.github/workflows/build.yml`.
 *
 * The gate script is extracted from the workflow YAML at runtime and executed
 * with a stubbed `core`, so the test reads the exact predicate CI runs. The
 * critical case is the master-push docs skip (AG-63602): pull-request CI never
 * takes the `ref_name == 'master'` branch, so only this simulation can catch a
 * regression that would redden every push to master.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

/**
 * Extracts the inline `script: |` block of the `all-tests-passed` gate from
 * the workflow YAML: everything between the block start and the next line
 * that dedents below the step level, with the block's 10-space indent
 * stripped.
 *
 * @returns {string} The JavaScript source of the gate, placeholder included.
 */
const extractGateScript = () => {
    const lines = fs.readFileSync(path.join(repoRoot, '.github', 'workflows', 'build.yml'), 'utf8').split('\n');
    const start = lines.findIndex((line) => line === '      - name: Verify the required jobs passed');
    assert.notEqual(start, -1, 'gate step found in build.yml');
    const scriptStart = lines.findIndex((line, index) => index > start && line.trim() === 'script: |');
    assert.notEqual(scriptStart, -1, 'gate script block found');
    const body = [];
    for (let index = scriptStart + 1; index < lines.length; index += 1) {
        const line = lines[index];
        // The script block ends at the first line that dedents under the
        // 10-space script indent (a step key or a new list item).
        if (line.trim() !== '' && !line.startsWith(' '.repeat(10))) break;
        body.push(line.slice(10));
    }
    const source = body.join('\n');
    assert.ok(source.includes('${{ toJSON(needs) }}'), 'gate script carries the needs placeholder');
    return source;
};

const gateSource = extractGateScript();

/**
 * Runs the gate with a stubbed `core` under the given event environment.
 *
 * @param {{ GITHUB_EVENT_NAME: string, GITHUB_REF_NAME: string }} env Event
 * environment the gate reads via `process.env`.
 * @param {object} needs The `needs` context as GitHub would serialize it.
 * @returns {string | null} The failure message, or null when the gate passes.
 */
const runGate = (env, needs) => {
    process.env.GITHUB_EVENT_NAME = env.GITHUB_EVENT_NAME;
    process.env.GITHUB_REF_NAME = env.GITHUB_REF_NAME;
    /** @type {{ failed: string | null }} */
    const core = { failed: null, info: () => {}, setFailed: (message) => { core.failed = message; } };
    const body = gateSource.replace('const needs = ${{ toJSON(needs) }};', `const needs = ${JSON.stringify(needs)};`);
    assert.ok(!body.includes('${{'), 'needs placeholder substituted before execution');
    new Function('core', body)(core);
    return core.failed;
};

/** Full matrix + root-affected, the shape a master push produces. */
const masterPushNeeds = {
    changes: {
        result: 'success',
        outputs: {
            matrix: JSON.stringify({ include: [{ target: 'dnr-converter' }] }),
            'root-affected': 'true',
        },
    },
    test: { result: 'success' },
    workflows: { result: 'success' },
};

test('a master push may skip docs even with dnr-converter in the full matrix', () => {
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'master' },
        { ...masterPushNeeds, docs: { result: 'skipped' } },
    );

    assert.equal(failed, null);
});

test('a push to another branch may not skip docs', () => {
    // Pins the GITHUB_REF_NAME conjunct: a release-branch push must run the
    // docs check itself, so a skipped docs job fails the gate there even with
    // dnr-converter in the matrix.
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'refs/heads/release/browser-extension-v5.6' },
        { ...masterPushNeeds, docs: { result: 'skipped' } },
    );

    assert.match(String(failed), /docs: skipped/);
});

test('a failed docs job still fails the gate on a master push', () => {
    // Pins the flag living inside the skipped-result guard: only a *skipped*
    // docs job is excused on a master push; a real docs failure must fail the
    // gate there too.
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'master' },
        { ...masterPushNeeds, docs: { result: 'failure' } },
    );

    assert.match(String(failed), /docs: failure/);
});

test('a pull request with dnr-converter affected must run docs', () => {
    // Pins the matrix half of nothingToDoc: root-affected is false, so only
    // the dnr-converter term can keep docs required — a skipped docs job must
    // fail the gate.
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF_NAME: 'refs/pull/42/merge' },
        {
            changes: {
                result: 'success',
                outputs: {
                    matrix: JSON.stringify({ include: [{ target: 'dnr-converter' }] }),
                    'root-affected': 'false',
                },
            },
            test: { result: 'success' },
            workflows: { result: 'success' },
            docs: { result: 'skipped' },
        },
    );

    assert.match(String(failed), /docs: skipped/);
});

test('a root-affected pull request must run docs even without a dnr-converter target', () => {
    // Pins the rootAffected half of nothingToDoc. The payload is synthetic
    // (a real root-affected run always carries dnr-converter in its full
    // matrix), but the gate reads only the outputs, so a regression that
    // drops the rootAffected term would silently excuse a docs skip here.
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF_NAME: 'refs/pull/42/merge' },
        {
            changes: {
                result: 'success',
                outputs: {
                    matrix: JSON.stringify({ include: [{ target: 'tsurlfilter' }] }),
                    'root-affected': 'true',
                },
            },
            test: { result: 'success' },
            workflows: { result: 'success' },
            docs: { result: 'skipped' },
        },
    );

    assert.match(String(failed), /docs: skipped/);
});

test('a tswebextension-only pull request may skip docs while test runs', () => {
    // Non-empty matrix outside the dnr-converter closure: `test` runs, `docs`
    // is legitimately skipped. Pins the difference between the two clauses —
    // swapping nothingToDoc for nothingToTest would fail this case.
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF_NAME: 'refs/pull/42/merge' },
        {
            changes: {
                result: 'success',
                outputs: {
                    matrix: JSON.stringify({ include: [{ target: 'tswebextension' }] }),
                    'root-affected': 'false',
                },
            },
            test: { result: 'success' },
            workflows: { result: 'success' },
            docs: { result: 'skipped' },
        },
    );

    assert.equal(failed, null);
});

test('a scheduled run may not skip docs', () => {
    // Pins the GITHUB_EVENT_NAME conjunct: only pushes to master get the docs
    // exception. A scheduled run has no green PR run to duplicate, so the
    // skipped docs job must fail the gate there too.
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'schedule', GITHUB_REF_NAME: 'master' },
        { ...masterPushNeeds, docs: { result: 'skipped' } },
    );

    assert.match(String(failed), /docs: skipped/);
});

test('an empty-matrix pull request may skip test and docs', () => {
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF_NAME: 'refs/pull/42/merge' },
        {
            changes: {
                result: 'success',
                outputs: { matrix: JSON.stringify({ include: [] }), 'root-affected': 'false' },
            },
            test: { result: 'skipped' },
            workflows: { result: 'success' },
            docs: { result: 'skipped' },
        },
    );

    assert.equal(failed, null);
});

test('a real test failure blocks the gate on any event', () => {
    const failed = runGate(
        { GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'master' },
        { ...masterPushNeeds, test: { result: 'failure' }, docs: { result: 'skipped' } },
    );

    assert.match(String(failed), /test: failure/);
});
