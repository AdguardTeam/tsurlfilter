#!/usr/bin/env node
/**
 * @file Validates the tarballs produced by the DevEx bridge's single pack
 * stage (Dockerfile `build-bridge-packages-output`) and writes one version
 * record per package for the comment job.
 *
 * Usage: verify-bridge-pack-output.mjs <pack-output-dir> <expected-suffix>
 *
 * The Pack job builds once and packs all six bridged packages, so one
 * malformed tarball must fail the whole set before anything is published. For
 * each <pack-output-dir>/artifacts/*.tgz this script:
 *   1. extracts package/package.json (tar -xOf) and requires the manifest name
 *      to be one of scripts/ci/bridged-packages.json;
 *   2. requires the manifest version to end with `-dev.<expected-suffix>`;
 *   3. requires the set of names to be exactly the bridged set (all six, no
 *      extras) and every dev suffix to be identical;
 *   4. writes <pack-output-dir>/versions/<package>.json = { name, version } —
 *      the flat field shape the comment job's versions map already consumes.
 *
 * The expected suffix is the workflow-level VERSION_SUFFIX (pr<PR>.<run>), so
 * the six tarballs cannot advertise versions from different runs. Records are
 * keyed by the unscoped package directory (`agtree.json`), not the npm name:
 * the directory must stay flat because the comment job lists versions/*.json
 * with readdirSync.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { fail, usageError } from './std-errors.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const usage = 'verify-bridge-pack-output.mjs <pack-output-dir> <expected-suffix>';

/**
 * Read the bridged package directory names from the single source of truth.
 *
 * @returns {string[]} Package directory names, e.g. `['dnr-converter', ...]`.
 */
const readBridgedPackages = () => {
    const file = path.join(repoRoot, 'scripts', 'ci', 'bridged-packages.json');
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(parsed) || parsed.length === 0) {
        fail(`${file}: expected a non-empty JSON array of package names`);
    }
    return parsed;
};

/**
 * Extract and parse `package/package.json` from a packed npm tarball.
 *
 * @param {string} tarball Path to the `.tgz` file.
 * @returns {{ name: string, version: string }} The packed manifest.
 */
const readPackedManifest = (tarball) => {
    let raw;
    try {
        raw = execFileSync('tar', ['-xOf', tarball, 'package/package.json'], { encoding: 'utf8' });
    } catch (error) {
        fail(`${tarball}: cannot extract package/package.json (${error.message})`);
    }
    try {
        return JSON.parse(raw);
    } catch (error) {
        fail(`${tarball}: package/package.json is not valid JSON (${error.message})`);
    }
};

/**
 * Validate the six tarballs and write one version record per package.
 */
const main = () => {
    const [outputDir, expectedSuffix] = process.argv.slice(2);
    if (!outputDir || !expectedSuffix) {
        usageError(usage);
    }

    const bridged = readBridgedPackages();
    const expectedByName = new Map(bridged.map((dir) => [`@adguard/${dir}`, dir]));

    const artifactsDir = path.join(outputDir, 'artifacts');
    if (!fs.existsSync(artifactsDir)) {
        fail(`${artifactsDir}: no artifacts directory — the pack stage produced no tarballs`);
    }
    const tarballs = fs.readdirSync(artifactsDir)
        .filter((file) => file.endsWith('.tgz'))
        .sort()
        .map((file) => path.join(artifactsDir, file));
    if (tarballs.length === 0) {
        fail(`${artifactsDir}: no .tgz files — the pack stage produced no tarballs`);
    }

    const records = new Map();
    const suffixes = new Set();
    const stamp = `-dev.${expectedSuffix}`;

    for (const tarball of tarballs) {
        const manifest = readPackedManifest(tarball);
        if (manifest === null || typeof manifest !== 'object') {
            fail(`${tarball}: package/package.json is not a JSON object`);
        }
        const { name, version } = manifest;

        if (typeof name !== 'string' || !expectedByName.has(name)) {
            fail(`${tarball}: package name '${name}' is not one of the bridged packages (${[...expectedByName.keys()].join(', ')})`);
        }
        if (typeof version !== 'string') {
            fail(`${tarball}: package '${name}' has no version string`);
        }
        if (!version.endsWith(stamp)) {
            fail(`${tarball}: ${name}@${version} does not end with ${stamp} — all six tarballs must carry this run's suffix`);
        }
        if (records.has(name)) {
            fail(`${tarball}: duplicate tarball for ${name}`);
        }

        suffixes.add(version.slice(version.lastIndexOf(stamp)));
        records.set(name, { dir: expectedByName.get(name), version });
    }

    const missing = [...expectedByName.keys()].filter((name) => !records.has(name));
    if (missing.length > 0) {
        fail(`pack output is missing tarballs for: ${missing.join(', ')}`);
    }
    // Belt-and-suspenders: both checks are unreachable while the per-tarball
    // `endsWith(stamp)` and duplicate checks above hold. They stay so a future
    // edit to the per-tarball loop cannot silently weaken the set invariant.
    if (records.size !== expectedByName.size) {
        fail(`pack output has ${records.size} tarballs, expected exactly ${expectedByName.size}`);
    }
    if (suffixes.size !== 1) {
        fail(`tarballs carry different dev suffixes: ${[...suffixes].sort().join(', ')}`);
    }

    // Rewrite rather than append: a reused output directory must not keep stale
    // records that would make the comment job advertise the wrong version.
    const versionsDir = path.join(outputDir, 'versions');
    fs.rmSync(versionsDir, { recursive: true, force: true });
    fs.mkdirSync(versionsDir, { recursive: true });
    for (const [name, { dir, version }] of records) {
        fs.writeFileSync(path.join(versionsDir, `${dir}.json`), `${JSON.stringify({ name, version })}\n`);
    }

    console.log(`verified ${records.size} tarballs, all ${[...suffixes][0]}: ${[...records.keys()].sort().join(', ')}`);
};

main();
