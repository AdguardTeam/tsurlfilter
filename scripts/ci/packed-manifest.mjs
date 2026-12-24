/**
 * @file Shared reader of the manifest of a packed npm package.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fail } from './std-errors.mjs';

/**
 * Reads `package/package.json` from a packed npm tarball. Exits with an error
 * when the tarball does not exist, or has no valid manifest.
 *
 * @param {string} tarball Path of the `.tgz` file.
 *
 * @returns {Record<string, any>} Parsed manifest.
 */
export const readPackedManifest = (tarball) => {
    if (!fs.existsSync(tarball)) {
        fail(`Tarball not found: ${tarball}`);
    }

    let raw;
    try {
        raw = execFileSync('tar', ['-xOf', tarball, 'package/package.json'], { encoding: 'utf8' });
    } catch (error) {
        fail(`${tarball}: cannot extract package/package.json (${error.message})`);
    }

    let manifest;
    try {
        manifest = JSON.parse(raw);
    } catch (error) {
        fail(`${tarball}: package/package.json is not valid JSON (${error.message})`);
    }

    if (manifest === null || typeof manifest !== 'object') {
        fail(`${tarball}: package/package.json is not a JSON object`);
    }

    return manifest;
};
