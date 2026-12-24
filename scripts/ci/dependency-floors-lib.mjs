/**
 * @file Shared helpers for dependency-floor release checks.
 */

import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { fail } from './std-errors.mjs';

/**
 * Scope of the packages whose floors are checked.
 */
export const SCOPE = '@adguard/';

/**
 * Fields of a manifest with the packages that are installed together with the package.
 */
export const INSTALLED_GROUPS = ['dependencies', 'peerDependencies'];

/**
 * Error code of npm for a package or a version that does not exist.
 */
export const NPM_NOT_FOUND = 'E404';

/**
 * A dependency range that is a plain floor, e.g. `^5.0.0-alpha.0` or `~6.0.3`.
 */
const FLOOR_RANGE = /^[\^~]?(\d+\.\d+\.\d+(?:-[a-z]+\.[0-9]+)?)$/;

/**
 * Maximum number of attempts for a registry operation.
 */
const NPM_MAX_ATTEMPTS = 3;

/**
 * Default total timeout for one registry operation, including retries.
 */
const DEFAULT_NPM_TIMEOUT_MS = 60_000;

/**
 * Default delay before the second attempt. It is multiplied by the number of the
 * failed attempt, so the script waits 10 and 20 seconds. This gives a throttled
 * registry some time, and fits in {@link DEFAULT_NPM_TIMEOUT_MS}.
 */
const DEFAULT_NPM_RETRY_DELAY_MS = 10_000;

/**
 * Error codes of npm that another attempt cannot change: a package or a version
 * does not exist, or the dependencies conflict. Every other failure is retried,
 * because a list of the temporary ones would never be complete.
 */
const PERMANENT_NPM_ERROR_CODES = new Set([NPM_NOT_FOUND, 'ETARGET', 'ERESOLVE']);

/**
 * Shared array used to sleep between retries without spawning another process.
 */
const RETRY_WAIT_ARRAY = new Int32Array(new SharedArrayBuffer(4));

/**
 * Reads a number from an environment variable. Only the tests set these variables.
 *
 * @param {string} name Environment variable name.
 * @param {number} fallback Value used when the variable is absent, negative or not a number.
 *
 * @returns {number} Value of the variable or the fallback.
 */
export const getEnvironmentNumber = (name, fallback) => {
    const value = Number(process.env[name]);
    return value >= 0 ? value : fallback;
};

/**
 * Reads the `@adguard/*` dependencies of a packed manifest with the floor of each range.
 * Exits with an error when a range is not a plain floor.
 *
 * @param {Record<string, any>} manifest Packed `package.json`.
 * @param {string[]} groups Fields of the manifest to read, e.g. `dependencies`.
 *
 * @returns {Array<[string, string]>} Different pairs of dependency name and floor version.
 */
export const getFloors = (manifest, groups) => {
    const floors = new Map();

    for (const [name, range] of groups.flatMap((group) => Object.entries(manifest[group] ?? {}))) {
        if (!name.startsWith(SCOPE) || name === manifest.name) {
            continue;
        }

        const match = String(range).match(FLOOR_RANGE);
        if (!match) {
            fail(`Unexpected dependency range ${name}@${range} in the packed package.json`);
        }

        // A peer dependency is often a devDependency, too
        floors.set(`${name}@${match[1]}`, [name, match[1]]);
    }

    return [...floors.values()];
};

/**
 * Finds the error code that npm failed with.
 *
 * @param {import('node:child_process').SpawnSyncReturns<string>} result Completed npm process.
 *
 * @returns {string | undefined} Error code of the process or of the npm output, e.g. `E404`.
 */
export const getNpmErrorCode = ({ error, stderr }) => (
    // Older versions of npm print `npm ERR!`, newer ones print `npm error`
    error?.code ?? stderr.match(/npm (?:ERR!|error) code (\S+)/)?.[1]
);

/**
 * Describes why npm failed: the error of the process, e.g. a timeout, and what npm printed.
 *
 * @param {import('node:child_process').SpawnSyncReturns<string>} result Completed npm process.
 *
 * @returns {string} Text for the log.
 */
export const getNpmFailure = ({ error, stderr }) => [error?.message, stderr].join('\n').trim();

/**
 * Runs an npm command with a total time budget and bounded retries. There is no
 * retry for a permanent failure, or when its delay would use up the budget.
 *
 * @param {string[]} args npm command arguments.
 * @param {{ cwd?: string, timeoutMs?: number }} options Process options, including the total timeout across attempts.
 *
 * @returns {import('node:child_process').SpawnSyncReturns<string>} Final npm result.
 */
export const runNpmWithRetry = (args, { cwd = process.cwd(), timeoutMs } = {}) => {
    const timeout = timeoutMs ?? getEnvironmentNumber('DEPENDENCY_FLOORS_NPM_TIMEOUT_MS', DEFAULT_NPM_TIMEOUT_MS);
    const retryDelay = getEnvironmentNumber('DEPENDENCY_FLOORS_NPM_RETRY_DELAY_MS', DEFAULT_NPM_RETRY_DELAY_MS);
    const deadline = Date.now() + timeout;

    for (let attempt = 1; ; attempt += 1) {
        const result = spawnSync(process.env.DEPENDENCY_FLOORS_NPM ?? 'npm', args, {
            cwd,
            encoding: 'utf8',
            // Zero would mean no timeout
            timeout: Math.max(1, deadline - Date.now()),
        });

        if (result.status === 0 || attempt === NPM_MAX_ATTEMPTS) {
            return result;
        }

        const code = getNpmErrorCode(result);
        const delay = retryDelay * attempt;
        if (PERMANENT_NPM_ERROR_CODES.has(code) || Date.now() + delay >= deadline) {
            return result;
        }

        const reason = code ?? 'an unknown error';
        console.error(
            `npm ${args[0]} attempt ${attempt}/${NPM_MAX_ATTEMPTS} failed with ${reason}; retrying in ${delay / 1000} s`,
        );
        Atomics.wait(RETRY_WAIT_ARRAY, 0, 0, delay);
    }
};
