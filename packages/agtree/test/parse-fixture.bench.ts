import * as AGTreeV4 from 'agtree-v4';
import { test } from 'vitest';

import { InterleavedBenchmark } from '../scripts/perf/interleave';
import {
    DEFAULT_ROUNDS,
    MINIMUM_WARMUP_NS,
    MINIMUM_WARMUP_PASSES,
    NODE_CHUNK_TARGET_NS,
} from '../scripts/perf/measurement';
import { PerformanceStatistic } from '../scripts/perf/method';

// Vite `?raw` import — inlines the fixture as a string so this benchmark runs
// unchanged in the Node runner and the browser (Chromium/Firefox) runners.
// eslint-disable-next-line import/no-unresolved
import fixture from './fixtures/ag-base.txt?raw';

// v5 is imported from the BUILT package (`@adguard/agtree` self-reference
// resolves to `dist/` via the package `exports` map), NOT from `src/`. This is
// essential for a fair comparison: v4 ships as an optimized bundle, so v5 must
// be measured as its optimized bundle too. Running v5 straight from TypeScript
// source makes Vite transform it unoptimized on the fly and inflates its
// timings ~10x. Build the package before running this benchmark (see
// `packages/benchmarks/DEVELOPMENT.md`): inject a temporary version, then run
// `pnpm build`. A missing build is reported by `vitest.bench.config.ts` before
// the dependency optimizer resolves this package.
const AGTREE = await import('@adguard/agtree').catch((error: unknown) => {
    throw new Error(
        'Failed to resolve the built `@adguard/agtree` bundle. '
        + 'Build it first (inject a temporary version, then `pnpm build`) — '
        + 'see packages/benchmarks/DEVELOPMENT.md.',
        { cause: error },
    );
});

declare module 'vitest' {
    interface TaskMeta {
        /**
         * Runtime and method metadata for benchmark reporters.
         */
        env?: Record<string, unknown>;
    }
}

const { RuleParserPipeline } = AGTREE;

// v4's `RuleParser.parse` replaces the defaults instead of merging with them,
// so spreading `defaultParserOptions` is required: passing only
// `{ includeRaws: false, isLocIncluded: false }` would silently turn
// `parseUboSpecificRules`/`parseAbpSpecificRules` off in the v4 leg (on
// ubo-filters that changes 2,581 ASTs and makes v4 throw on 2,477 lines).
// Raws and locations are disabled so the v4 full-parse leg does the same work
// as the v5 leg and the comparison stays apples-to-apples.
const V4_PARSE_OPTIONS = {
    ...AGTreeV4.defaultParserOptions,
    includeRaws: false,
    isLocIncluded: false,
};

// The fixture is a real AdGuard Base filter list with CRLF line endings. Split
// on `\r?\n` so no trailing `\r` is left in a rule (which would otherwise
// reject valid input); one line = one rule — the unit both v4 and v5 expose
// publicly.
const ALL_LINES = fixture.split(/\r?\n/);

// Only benchmark rules that both engines can parse without throwing, so the
// timed loops never hit the (expensive, unequal) error paths and the two
// engines are compared over an identical workload.
const LINES: string[] = [];
{
    const setupPipeline = new RuleParserPipeline();
    for (const line of ALL_LINES) {
        try {
            setupPipeline.parse(line);
            AGTreeV4.RuleParser.parse(line, V4_PARSE_OPTIONS);
            LINES.push(line);
        } catch {
            // Skip rules that either engine rejects.
        }
    }
    // Print once so a silently shrunken corpus is visible in the output.
    // eslint-disable-next-line no-console
    console.log(
        `ag-base fixture: ${ALL_LINES.length} input lines, ${LINES.length} accepted, `
        + `${ALL_LINES.length - LINES.length} rejected`,
    );
}

// Keep the timed work observable: each bench accumulates a cheap checksum here
// so the engine can't eliminate the closure, and we guard it after the run.
let resultSink = 0;

test('AGTree parse ag-base fixture: v5 vs v4', async ({ bench, task }) => {
    Object.assign(task.meta, {
        env: {
            runtime: typeof process === 'undefined' ? navigator.userAgent : `Node ${process.version}`,
            method: {
                statistic: PerformanceStatistic.ChunkMinimum,
                rounds: DEFAULT_ROUNDS,
                warmupPasses: MINIMUM_WARMUP_PASSES,
                warmupMs: MINIMUM_WARMUP_NS / 1e6,
                chunkTargetMs: NODE_CHUNK_TARGET_NS / 1e6,
            },
        },
    });
    const pipeline = new RuleParserPipeline();

    await InterleavedBenchmark.compare(bench, {
        // v5 full pipeline: tokenize + structural parse + AST builder.
        'v5 parse (parser + ast builder)': {
            size: LINES.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = pipeline.parse(LINES[index]) ? 1 : 0;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
        // v5 structural stage only: tokenize + structural parse, no AST built.
        'v5 parseStructural (parser only)': {
            size: LINES.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = pipeline.parseStructural(LINES[index]).kind;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
        // v4 full pipeline (its only public parse entry point), aligned with
        // v5 via `V4_PARSE_OPTIONS`.
        'v4 parse (parser + ast builder)': {
            size: LINES.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = AGTreeV4.RuleParser.parse(LINES[index], V4_PARSE_OPTIONS) ? 1 : 0;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
    });

    if (resultSink === 0) {
        throw new Error('benchmark produced no observable results');
    }
}, 120_000);
