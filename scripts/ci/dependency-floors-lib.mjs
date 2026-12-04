/**
 * @file Shared helpers for dependency-floor release checks.
 */

import { spawnSync } from 'node:child_process';
import process from 'node:process';

/**
 * Scope of the packages whose floors are checked.
 */
const SCOPE = '@adguard/';

/**
 * A dependency range that is a plain floor, e.g. `^5.0.0-alpha.0` or `~6.0.3`.
 */
const FLOOR_RANGE = /^[\^~]?(\d+\.\d+\.\d+(?:-[a-z]+\.[0-9]+)?)$/;

/**
 * Default maximum number of attempts for a registry operation.
 */
const DEFAULT_NPM_MAX_ATTEMPTS = 3;

/**
 * Default timeout for one registry operation.
 */
const DEFAULT_NPM_TIMEOUT_MS = 60_000;

/**
 * Default delay between registry attempts.
 */
const DEFAULT_NPM_RETRY_DELAY_MS = 1_000;

/**
 * Shared array used to sleep between retries without spawning another process.
 */
const RETRY_WAIT_ARRAY = new Int32Array(new SharedArrayBuffer(4));

/**
 * Reads a non-negative integer environment override.
 *
 * @param {string} name Environment variable name.
 * @param {number} fallback Value used when the variable is absent.
 *
 * @returns {number} Parsed non-negative integer or the fallback.
 */
const getEnvironmentNumber = (name, fallback) => {
    const value = process.env[name];
    if (value === undefined) {
        return fallback;
    }

    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
};

/**
 * Reads the `@adguard/*` runtime dependencies of a packed manifest with the floor of each range.
 *
 * @param {Record<string, any>} manifest Packed `package.json`.
 * @param {(message: string) => void} onInvalidRange Called for an unsupported range.
 *
 * @returns {Array<[string, string]>} Pairs of dependency name and floor version.
 */
export const getFloors = (manifest, onInvalidRange) => {
    const floors = [];

    for (const [name, range] of Object.entries(manifest.dependencies ?? {})) {
        if (!name.startsWith(SCOPE) || name === manifest.name) {
            continue;
        }

        const match = String(range).match(FLOOR_RANGE);
        if (!match) {
            onInvalidRange(`Unexpected dependency range ${name}@${range} in the packed package.json`);
            continue;
        }

        floors.push([name, match[1]]);
    }

    return floors;
};

/**
 * Runs an npm command with a timeout and bounded retries.
 *
 * @param {string[]} args npm command arguments.
 * @param {{ cwd?: string }} options Process options.
 *
 * @returns {import('node:child_process').SpawnSyncReturns<string>} Final npm result.
 */
export const runNpmWithRetry = (args, { cwd = process.cwd() } = {}) => {
    const maxAttempts = Math.max(1, getEnvironmentNumber('DEPENDENCY_FLOORS_NPM_MAX_ATTEMPTS', DEFAULT_NPM_MAX_ATTEMPTS));
    const timeout = getEnvironmentNumber('DEPENDENCY_FLOORS_NPM_TIMEOUT_MS', DEFAULT_NPM_TIMEOUT_MS);
    const retryDelay = getEnvironmentNumber('DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS', DEFAULT_NPM_RETRY_DELAY_MS);
    let result;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        result = spawnSync(process.env.DEPENDENCY_FLOORS_NPM ?? 'npm', args, {
            cwd,
            encoding: 'utf8',
            timeout,
        });

        if (result.status === 0 || attempt === maxAttempts) {
            return result;
        }

        console.error(`npm ${args[0]} attempt ${attempt}/${maxAttempts} failed; retrying`);
        if (retryDelay > 0) {
            Atomics.wait(RETRY_WAIT_ARRAY, 0, 0, retryDelay);
        }
    }

    // The loop always returns on its last attempt.
    throw new Error('Unreachable npm retry state');
};
