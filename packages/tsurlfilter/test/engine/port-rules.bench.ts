import { readFileSync } from 'node:fs';

import { test } from 'vitest';

import { Engine } from '../../src/engine/engine';
import { Request } from '../../src/request';

import { ENGINE_BENCH_OPTIONS, MATCH_BENCH_OPTIONS } from './engine-bench-options';
import { parseRequests } from './requests';

/**
 * Number of generated rules with a port. Real lists hold only a few of them, so
 * this is a stress value that makes their cost visible.
 */
const PORT_RULES_COUNT = 4000;

/**
 * Port used in the generated rules.
 */
const RULE_PORT = 8080;

/**
 * Port that no generated rule uses.
 */
const OTHER_PORT = 9090;

const baseFilter = readFileSync('test/resources/adguard_base_filter.txt', 'utf-8');

// Keep the timed work observable: each bench accumulates a cheap checksum here
// so the engine can't eliminate the closure, and we guard it after the run.
let resultSink = 0;

/**
 * Generates rules with a port. Hosts come from the request corpus first, so the
 * rules are close to the matched requests and are not skipped by the lookup.
 *
 * @param requests Requests to take hosts from.
 *
 * @returns Filter list text.
 */
const createPortRules = (requests: Request[]): string => {
    const hosts = [...new Set(requests.map((request) => request.hostname))].filter((host) => host.includes('.'));

    return Array.from({ length: PORT_RULES_COUNT }, (_, i) => {
        const anchor = `||${hosts[i] ?? `host${i}.port-rules.example`}:${RULE_PORT}`;
        return [
            `${anchor}^`,
            `${anchor}/assets/`,
            `${anchor}^$script,third-party`,
            `@@${anchor}/allowed^$image`,
        ][i % 4];
    }).join('\n');
};

/**
 * Copies requests with another port in the URL.
 *
 * @param requests Requests to copy.
 * @param port Port to set.
 *
 * @returns Copied requests.
 */
const setPort = (requests: Request[], port: number): Request[] => requests.map((request) => new Request(
    request.url.replace(/^((?:https?|wss?):\/\/[^/?#:]+)(?::\d+)?/i, `$1:${port}`),
    request.sourceUrl,
    request.requestType,
));

test('engine with host-with-port rules', async ({ bench }) => {
    const requests = await parseRequests();
    const content = `${baseFilter}\n${createPortRules(requests)}`;

    await bench('build engine', () => {
        resultSink += Engine.createSync({ filters: [{ id: 1, content }] }).getRulesCount();
    }).run(ENGINE_BENCH_OPTIONS);

    const engine = Engine.createSync({ filters: [{ id: 1, content }] });

    /**
     * Matches every request once.
     *
     * @param requestsToMatch Requests to match.
     */
    const matchAll = (requestsToMatch: Request[]): void => {
        for (const request of requestsToMatch) {
            resultSink += engine.matchRequest(request)?.getBasicResult() ? 1 : 0;
        }
    };

    await bench('match requests without a port', () => matchAll(requests)).run(MATCH_BENCH_OPTIONS);

    const samePortRequests = setPort(requests, RULE_PORT);
    await bench('match requests with the port from the rules', () => matchAll(samePortRequests))
        .run(MATCH_BENCH_OPTIONS);

    const otherPortRequests = setPort(requests, OTHER_PORT);
    await bench('match requests with another port', () => matchAll(otherPortRequests)).run(MATCH_BENCH_OPTIONS);

    if (resultSink === 0) {
        throw new Error('benchmark produced no observable results');
    }
});
