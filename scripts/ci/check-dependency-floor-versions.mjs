#!/usr/bin/env node
/**
 * @file Release-time check that the floor version of every `@adguard/*`
 * dependency of a packed package exists on npm.
 *
 * Why: `workspace:^` is rewritten at pack time to `^<latest changelog version
 * of the dependency>`. When that version was never released, the published
 * package would point at a version that npm cannot install. Unlike
 * check-dependency-floors.mjs, this check also covers devDependencies.
 *
 * Usage: check-dependency-floor-versions.mjs <tarball>
 *   <tarball>  Packed package (`pnpm pack`), entries under a `package/` prefix.
 *
 * Exit codes:
 *   0  every floor version exists on npm.
 *   1  a floor version is not on npm, or could not be checked.
 *   2  usage error.
 */

import process from 'node:process';
import {
    getFloors,
    getNpmErrorCode,
    getNpmFailure,
    INSTALLED_GROUPS,
    NPM_NOT_FOUND,
    runNpmWithRetry,
} from './dependency-floors-lib.mjs';
import { readPackedManifest } from './packed-manifest.mjs';
import { fail, usageError } from './std-errors.mjs';

const args = process.argv.slice(2);
if (args.length !== 1) {
    usageError('check-dependency-floor-versions.mjs <tarball>');
}

const manifest = readPackedManifest(args[0]);
const floors = getFloors(manifest, [...INSTALLED_GROUPS, 'devDependencies']);

const missing = [];
const unchecked = [];

for (const [name, version] of floors) {
    const spec = `${name}@${version}`;
    // npm waits up to 70 seconds between its own retries, more than the whole time budget here
    const result = runNpmWithRetry(['view', spec, 'version', '--fetch-retries=0']);

    if (result.status === 0 && result.stdout.trim()) {
        continue;
    }

    // Some npm versions print nothing and succeed for a version that does not exist
    (result.status === 0 || getNpmErrorCode(result) === NPM_NOT_FOUND ? missing : unchecked).push(spec);
    console.error(getNpmFailure(result));
}

const problems = [];
if (missing.length > 0) {
    problems.push(`Not on npm: ${missing.join(', ')}. Release the dependency first, or fix the injected version.`);
}
if (unchecked.length > 0) {
    problems.push(`Could not be checked on npm: ${unchecked.join(', ')}. See the npm error above.`);
}
if (problems.length > 0) {
    fail(problems.join(' '));
}

console.log(`All ${floors.length} @adguard/* dependency floors exist on npm`);
