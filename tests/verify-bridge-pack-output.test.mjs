#!/usr/bin/env node
/**
 * @file Regression tests for scripts/ci/verify-bridge-pack-output.mjs.
 *
 * Each case builds a throwaway `<output>/artifacts/*.tgz` fixture with the
 * system `tar` (no dependencies) and runs the script as a child process, so
 * the exit-code and stderr contracts are exercised the way the Pack job sees
 * them.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'ci', 'verify-bridge-pack-output.mjs');
const bridged = JSON.parse(fs.readFileSync(path.join(repoRoot, 'scripts', 'ci', 'bridged-packages.json'), 'utf8'));
const suffix = 'pr7.42';
const validVersion = `1.2.3-dev.${suffix}`;

/**
 * Create `<output>/artifacts/<fileName>` containing package/package.json.
 *
 * @param {string} outputDir The pack-output directory to populate.
 * @param {string} fileName Tarball file name inside artifacts/.
 * @param {object} manifest Manifest to serialize.
 */
const writeTarball = (outputDir, fileName, manifest) => {
    const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-pack-stage-'));
    const packageDir = path.join(stageDir, 'package');
    fs.mkdirSync(packageDir);
    fs.writeFileSync(path.join(packageDir, 'package.json'), `${JSON.stringify(manifest)}\n`);
    const artifactsDir = path.join(outputDir, 'artifacts');
    fs.mkdirSync(artifactsDir, { recursive: true });
    execFileSync('tar', ['-czf', path.join(artifactsDir, fileName), '-C', stageDir, 'package']);
    fs.rmSync(stageDir, { recursive: true, force: true });
};

/**
 * Build a complete six-package pack output, then apply per-case overrides.
 *
 * @param {(entries: Array<{ fileName: string, manifest: object }>) => void} [mutate]
 *   Optional mutation hook for negative cases.
 * @returns {string} The temporary pack-output directory.
 */
const makeOutput = (mutate) => {
    const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-pack-out-'));
    const entries = bridged.map((dir) => ({
        fileName: `${dir}.tgz`,
        manifest: { name: `@adguard/${dir}`, version: validVersion },
    }));
    if (mutate) {
        mutate(entries);
    }
    for (const { fileName, manifest } of entries) {
        writeTarball(outputDir, fileName, manifest);
    }
    return outputDir;
};

/**
 * Run the script against an output directory.
 *
 * @param {string} outputDir Pack-output directory.
 * @returns {{ status: number, stdout: string, stderr: string }} Process result.
 */
const run = (outputDir) => spawnSync(process.execPath, [script, outputDir, suffix], { encoding: 'utf8' });

/** Remove a temporary output directory after a case. */
const cleanup = (outputDir) => fs.rmSync(outputDir, { recursive: true, force: true });

test('accepts the exact bridged set and writes flat version records', () => {
    const outputDir = makeOutput();
    try {
        const result = run(outputDir);
        assert.equal(result.status, 0, result.stderr);
        const records = fs.readdirSync(path.join(outputDir, 'versions')).sort();
        assert.deepEqual(records, bridged.map((dir) => `${dir}.json`).sort());
        for (const dir of bridged) {
            const record = JSON.parse(fs.readFileSync(path.join(outputDir, 'versions', `${dir}.json`), 'utf8'));
            assert.deepEqual(record, { name: `@adguard/${dir}`, version: validVersion });
        }
    } finally {
        cleanup(outputDir);
    }
});

test('rejects a tarball with the wrong run suffix', () => {
    const outputDir = makeOutput((entries) => {
        entries[0].manifest = { ...entries[0].manifest, version: '1.2.3-dev.pr7.41' };
    });
    try {
        const result = run(outputDir);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /does not end with -dev\.pr7\.42/);
    } finally {
        cleanup(outputDir);
    }
});

test('rejects a package outside the bridged list', () => {
    const outputDir = makeOutput((entries) => {
        entries.push({ fileName: 'evil.tgz', manifest: { name: '@adguard/evil', version: validVersion } });
    });
    try {
        const result = run(outputDir);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /is not one of the bridged packages/);
    } finally {
        cleanup(outputDir);
    }
});

test('rejects a missing tarball', () => {
    const outputDir = makeOutput((entries) => {
        entries.pop();
    });
    try {
        const result = run(outputDir);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /missing tarballs for:/);
    } finally {
        cleanup(outputDir);
    }
});

test('rejects a tarball without package/package.json', () => {
    const outputDir = makeOutput();
    try {
        const broken = path.join(outputDir, 'artifacts', 'broken.tgz');
        fs.writeFileSync(broken, 'not a tarball');
        const result = run(outputDir);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /cannot extract package\/package\.json/);
    } finally {
        cleanup(outputDir);
    }
});

test('rejects a second tarball carrying an already-seen manifest name', () => {
    // Two files can hold the same embedded package identity under different
    // file names; the duplicate check is the integrity guard that keeps one
    // bridged package from publishing twice.
    const outputDir = makeOutput((entries) => {
        entries.push({
            fileName: 'agtree-copy.tgz',
            manifest: { name: '@adguard/agtree', version: validVersion },
        });
    });
    try {
        const result = run(outputDir);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /duplicate tarball for @adguard\/agtree/);
    } finally {
        cleanup(outputDir);
    }
});

test('removes stale version records from a reused output directory', () => {
    // The script wipes <out>/versions before writing, so a reused output
    // directory cannot advertise a version from a previous run to the comment
    // job.
    const outputDir = makeOutput();
    try {
        const versionsDir = path.join(outputDir, 'versions');
        fs.mkdirSync(versionsDir, { recursive: true });
        fs.writeFileSync(path.join(versionsDir, 'stale.json'), '{"name":"@adguard/stale","version":"0.0.0-dev.pr0.0"}\n');

        const result = run(outputDir);
        assert.equal(result.status, 0, result.stderr);
        const records = fs.readdirSync(versionsDir).sort();
        assert.deepEqual(records, bridged.map((dir) => `${dir}.json`).sort());
        assert.equal(records.includes('stale.json'), false);
    } finally {
        cleanup(outputDir);
    }
});
