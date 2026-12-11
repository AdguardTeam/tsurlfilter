#!/usr/bin/env node
/**
 * @file Check whether a GitHub pull request is open, gating every AK-facing
 * step of the DevEx bridge. The actual consumers are the devex-bridge jobs
 * publish / comment — so the fetch flags and the state
 * classification live in one place and cannot drift. Only an explicit "open"
 * proceeds; only "closed"/"merged" skips; anything else (e.g. an empty string
 * from a garbled response) is an error, so a broken API response can never
 * turn into a silent green run.
 *
 * Invoked from GitHub Actions `run:` steps as
 * `node scripts/ci/check-pr-open.mjs <pr-url>` (setup-node provides the
 * runtime; the self-hosted runners also ship node for the inline `node -`
 * steps). The token is read from the ${GH_TOKEN} environment variable (set on
 * the step), never passed as an argument, so it cannot show up in the shared
 * runner's process table while the call is in flight.
 *
 * Usage: check-pr-open.mjs <pr-url> [<gh-token>] [<output-file>]
 *   <pr-url>       Full API URL of the pull request
 *                  (github.event.pull_request.url).
 *   <gh-token>     GitHub token with read access to the PR (optional; defaults
 *                  to ${GH_TOKEN} env). Avoid passing it as a CLI argument in
 *                  workflows — set GH_TOKEN on the step instead.
 *   <output-file>  File to append one gate line to (optional). Defaults to
 *                  ${GITHUB_OUTPUT}, so callers can key subsequent steps off
 *                  `steps.<id>.outputs.open` without passing an argument.
 *
 * Gate output (appended to the output file):
 *   open=true   the PR is open
 *   open=false  the PR is closed or merged
 *
 * Exit codes:
 *   0   the PR is open; the caller should proceed.
 *   10  the PR is closed or merged; the caller should skip gracefully.
 *   1   the PR state could not be determined (network/auth/API error, or an
 *       unrecognized state); the caller should fail loudly.
 *   2   usage error (missing argument); the caller's YAML is misconfigured.
 *
 * Callers must read the exit code immediately — `$?` directly after an `if`
 * compound is the status of the completed `if`, not of this script — then
 * branch on 0 / 10 / 1. The wrappers in devex-bridge.yml are centralised in
 * the .github/actions/check-pr-open composite action so this contract is
 * consumed in exactly one place.
 *
 * Annotation policy: the ::warning:: below is written to STDOUT, where GitHub
 * renders step annotations from (workflow commands are parsed from stdout).
 * ::error:: is written to stderr by std-errors.mjs; the runner scans both
 * streams for annotations.
 *
 * The API fetch is bounded per attempt with AbortSignal.timeout(8s): without
 * it a hung connection would ride undici's ~300s default, burning half a
 * publish leg's budget (this gate runs ~14 times per push). Transient failures
 * (network errors, HTTP 5xx and 429) get up to three attempts with 2s/4s
 * exponential backoff, so the whole gate stays under ~30s; a rate-limited 403
 * retries too (GitHub signals rate limits with 403), while other 4xx responses
 * fail fast because retrying a genuine 401/404 cannot succeed.
 */

import fs from 'node:fs';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

import { fail, usageError } from './std-errors.mjs';

const USAGE = 'Usage: check-pr-open.mjs <pr-url> [<gh-token>] [<output-file>]';

const MAX_ATTEMPTS = 3;
// Overridable for tests: the regression suite shrinks the backoff to keep the
// retry cases fast; production keeps the defaults.
const RETRY_BASE_DELAY_MS = Number(process.env.CHECK_PR_OPEN_RETRY_BASE_DELAY_MS) || 2_000;
const REQUEST_TIMEOUT_MS = Number(process.env.CHECK_PR_OPEN_REQUEST_TIMEOUT_MS) || 8_000;

/** HTTP status that starts the transient server-error range. */
const HTTP_SERVER_ERROR_MIN = 500;
/** HTTP status GitHub uses for rate limiting alongside a 403. */
const HTTP_TOO_MANY_REQUESTS = 429;
/** HTTP status GitHub also uses for primary and secondary rate limits. */
const HTTP_FORBIDDEN = 403;

/**
 * Computes the exponential backoff delay for an attempt.
 *
 * @param {number} attempt 1-based attempt number that just failed.
 * @returns {number} Delay in milliseconds before the next attempt.
 */
const backoffDelay = (attempt) => RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);

const [prUrl, ghTokenArg, outputFile = process.env.GITHUB_OUTPUT || ''] = process.argv.slice(2);
const ghToken = ghTokenArg || process.env.GH_TOKEN;
if (!prUrl || !ghToken) {
    usageError(USAGE);
}

/**
 * Tells whether an HTTP status describes a transient failure worth retrying.
 *
 * 5xx and 429 are transient by definition. GitHub also signals primary and
 * secondary rate limits with HTTP 403 (with `x-ratelimit-remaining: 0` or a
 * `retry-after` header), and the gate runs on every publish and comment job,
 * so a rate-limited 403 must retry too. Any other 4xx fails fast: retrying a
 * genuine 401/404 cannot succeed.
 *
 * @param {number} status Response status code.
 * @param {Headers} headers Response headers, read for rate-limit markers.
 * @returns {boolean} `true` when the request is safe to retry.
 */
const isRetryableStatus = (status, headers) => status >= HTTP_SERVER_ERROR_MIN
    || status === HTTP_TOO_MANY_REQUESTS
    || (status === HTTP_FORBIDDEN && (headers?.get('x-ratelimit-remaining') === '0' || headers?.has('retry-after')));

/**
 * Network-level error codes that describe a transient connectivity failure.
 *
 * Covers both system errors and the undici-internal codes a dropped or
 * timed-out connection surfaces as (`TypeError: fetch failed` with a `cause`).
 *
 * @type {Set<string>}
 */
const RETRYABLE_ERROR_CODES = new Set([
    'ECONNRESET',
    'ECONNREFUSED',
    'ECONNABORTED',
    'ENOTFOUND',
    'EAI_AGAIN',
    'ETIMEDOUT',
    'EPIPE',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'UND_ERR_SOCKET',
    'UND_ERR_CLOSED',
    'UND_ERR_HEADERS_TIMEOUT',
    'UND_ERR_BODY_TIMEOUT',
    'UND_ERR_CONNECT_TIMEOUT',
]);

/**
 * Tells whether a thrown error is a transient network failure.
 *
 * A rejected `fetch` carries either the timeout name (`AbortSignal.timeout`
 * rejects with `TimeoutError`) or an undici cause with a system error code;
 * anything else (a malformed URL, a usage bug) can never succeed on retry.
 *
 * @param {unknown} error The thrown error.
 * @returns {boolean} `true` when the request is safe to retry.
 */
const isTransientError = (error) => {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return true;
    const code = error?.cause?.code ?? error?.code;
    return typeof code === 'string' && RETRYABLE_ERROR_CODES.has(code);
};

let state;
for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let response;
    try {
        response = await fetch(prUrl, {
            headers: {
                Authorization: `Bearer ${ghToken}`,
                Accept: 'application/vnd.github+json',
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
    } catch (error) {
        const message = `Could not query PR state at ${prUrl}: ${error?.message || error}`;
        if (!isTransientError(error) || attempt === MAX_ATTEMPTS) {
            fail(`${message}, attempt ${attempt}/${MAX_ATTEMPTS}`);
        }
        console.log(`::warning::${message}, attempt ${attempt}/${MAX_ATTEMPTS}; retrying in ${backoffDelay(attempt)}ms`);
        await sleep(backoffDelay(attempt));
        continue;
    }

    if (!response.ok) {
        const { status } = response;
        if (isRetryableStatus(status, response.headers) && attempt < MAX_ATTEMPTS) {
            const delayMs = backoffDelay(attempt);
            console.log(`::warning::Could not query PR state at ${prUrl} (HTTP ${status}), attempt ${attempt}/${MAX_ATTEMPTS}; retrying in ${delayMs}ms`);
            // Consume the body, or undici keeps the connection out of the
            // pool until GC and every retry opens a fresh socket.
            await response.body?.cancel();
            await sleep(delayMs);
            continue;
        }
        const exhaustion = attempt > 1 ? `, attempt ${attempt}/${MAX_ATTEMPTS}` : '';
        fail(`Could not query PR state at ${prUrl} (HTTP ${status})${exhaustion}`);
    }

    // The body read stays inside the retry loop: a connection that drops or
    // stalls after the headers rejects response.json() the same way a failed
    // fetch does (the 8s timeout signal aborts the body read too), so the
    // first attempt must not be fatal for that. A complete but malformed JSON
    // body is not transient — a SyntaxError fails fast.
    try {
        state = (await response.json()).state;
        break;
    } catch (error) {
        const message = `Could not query PR state at ${prUrl}: ${error?.message || error}`;
        if (!isTransientError(error) || attempt === MAX_ATTEMPTS) {
            fail(`${message}, attempt ${attempt}/${MAX_ATTEMPTS}`);
        }
        console.log(`::warning::${message}, attempt ${attempt}/${MAX_ATTEMPTS}; retrying in ${backoffDelay(attempt)}ms`);
        // Consume the abandoned body, or undici keeps the connection out of
        // the pool until GC and every retry opens a fresh socket. The stream
        // may already be errored — that is the failure just caught — so a
        // cancel rejection is swallowed.
        await response.body?.cancel().catch(() => {});
        await sleep(backoffDelay(attempt));
        continue;
    }
}

/**
 * Append the gate line to the output file (no-op when no output file is set).
 *
 * It is invoked BEFORE branching on the exit code, so a caller that reads the
 * step's outputs (and otherwise exits with the script's code) still sees it.
 *
 * @param {boolean} open `true` writes `open=true`, `false` writes `open=false`.
 */
const emitGate = (open) => {
    if (outputFile) {
        fs.appendFileSync(outputFile, `open=${open}\n`);
    }
};

switch (state) {
    case 'open':
        emitGate(true);
        process.exit(0);
        break;
    case 'closed':
    case 'merged':
        emitGate(false);
        console.log(`::warning::PR at ${prUrl} is '${state}'; skipping AK step`);
        process.exit(10);
        break;
    default:
        fail(`Unexpected PR state '${state}' for ${prUrl} (expected open/closed/merged)`);
        break;
}
