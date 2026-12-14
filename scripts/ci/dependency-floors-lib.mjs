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
 * Default total timeout for one registry operation, including retries.
 */
const DEFAULT_NPM_TIMEOUT_MS = 60_000;

/**
 * Default delay between registry attempts.
 */
const DEFAULT_NPM_RETRY_DELAY_MS = 1_000;

/**
 * Transport failures for which retrying an npm command can succeed.
 */
const TRANSIENT_NPM_ERROR_CODES = new Set([
    'ETIMEDOUT',
    'ECONNRESET',
    'ECONNREFUSED',
    'EPIPE',
    'ENETUNREACH',
    'EAI_AGAIN',
    'ENOTFOUND',
]);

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
export const getEnvironmentNumber = (name, fallback) => {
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
 *
 * @returns {Array<[string, string]>} Pairs of dependency name and floor version.
 *
 * @throws If an `@adguard/*` dependency has an unsupported range.
 */
export const getFloors = (manifest) => {
    const floors = [];

    for (const [name, range] of Object.entries(manifest.dependencies ?? {})) {
        if (!name.startsWith(SCOPE) || name === manifest.name) {
            continue;
        }

        const match = String(range).match(FLOOR_RANGE);
        if (!match) {
            throw new Error(`Unexpected dependency range ${name}@${range} in the packed package.json`);
        }

        floors.push([name, match[1]]);
    }

    return floors;
};

/**
 * Checks whether an npm failure can be a transient transport problem.
 *
 * @param {import('node:child_process').SpawnSyncReturns<string>} result Completed npm process.
 *
 * @returns {boolean} Whether retrying is appropriate.
 */
const isTransientNpmFailure = (result) => {
    if (result.error?.code && TRANSIENT_NPM_ERROR_CODES.has(result.error.code)) {
        return true;
    }

    const output = `${result.stderr ?? ''}\n${result.stdout ?? ''}`;
    return [...TRANSIENT_NPM_ERROR_CODES].some((code) => (
        output.includes(`npm ERR! code ${code}`) || output.includes(`npm error code ${code}`)
    ));
};

/**
 * Runs an npm command with a total time budget and bounded retries for
 * transient transport failures. A zero timeout disables the time budget.
 *
 * @param {string[]} args npm command arguments.
 * @param {{ cwd?: string, timeoutMs?: number }} options Process options, including the total timeout across attempts.
 *
 * @returns {import('node:child_process').SpawnSyncReturns<string>} Final npm result.
 */
export const runNpmWithRetry = (args, { cwd = process.cwd(), timeoutMs } = {}) => {
    const maxAttempts = Math.max(1, getEnvironmentNumber('DEPENDENCY_FLOORS_NPM_MAX_ATTEMPTS', DEFAULT_NPM_MAX_ATTEMPTS));
    const timeout = timeoutMs ?? getEnvironmentNumber('DEPENDENCY_FLOORS_NPM_TIMEOUT_MS', DEFAULT_NPM_TIMEOUT_MS);
    const retryDelay = getEnvironmentNumber('DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS', DEFAULT_NPM_RETRY_DELAY_MS);
    const deadline = timeout > 0 ? Date.now() + timeout : Number.POSITIVE_INFINITY;
    let result;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const remaining = deadline - Date.now();
        result = spawnSync(process.env.DEPENDENCY_FLOORS_NPM ?? 'npm', args, {
            cwd,
            encoding: 'utf8',
            timeout: Number.isFinite(remaining) ? Math.max(1, remaining) : 0,
        });

        if (
            result.status === 0
            || attempt === maxAttempts
            || Date.now() >= deadline
            || !isTransientNpmFailure(result)
        ) {
            return result;
        }

        console.error(`npm ${args[0]} attempt ${attempt}/${maxAttempts} failed; retrying`);
        if (retryDelay > 0) {
            Atomics.wait(RETRY_WAIT_ARRAY, 0, 0, Math.min(retryDelay, deadline - Date.now()));
        }
    }

    // The loop always returns on its last attempt.
    throw new Error('Unreachable npm retry state');
};
