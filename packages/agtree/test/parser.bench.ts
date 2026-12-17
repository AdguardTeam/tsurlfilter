import * as AGTreeV4 from 'agtree-v4';
import * as AGTreeV5 from 'agtree-v5';
import { test } from 'vitest';

import { InterleavedBenchmark } from '../scripts/perf/interleave';
import {
    DEFAULT_ROUNDS,
    MINIMUM_WARMUP_NS,
    MINIMUM_WARMUP_PASSES,
    NODE_CHUNK_TARGET_NS,
} from '../scripts/perf/measurement';
import { PerformanceStatistic } from '../scripts/perf/method';

declare module 'vitest' {
    interface TaskMeta {
        /**
         * Runtime and method metadata for benchmark reporters.
         */
        env?: Record<string, unknown>;
    }
}

// Import the current implementation from the built package through its
// `exports` map. Vite would otherwise serve `src/` module-by-module while the
// references run as published bundles. Build the package before running this
// benchmark (see `packages/benchmarks/DEVELOPMENT.md`). The dynamic import
// reports a missing build clearly.
const AGTREE = await import('@adguard/agtree').catch((error: unknown) => {
    throw new Error(
        'Failed to resolve the built `@adguard/agtree` bundle. '
        + 'Build it first (inject a temporary version, then `pnpm build`) — '
        + 'see packages/benchmarks/DEVELOPMENT.md.',
        { cause: error },
    );
});

const { RuleParserPipeline } = AGTREE;

const RULES = [
    '! Title: Example',
    '||example.org^$third-party',
    '@@||example.net^$document',
    'example.com##.banner',
    'example.com#?#div:has(> .ad)',
    'example.com#%#//scriptlet(\'set-constant\', \'a\', \'true\')',
    'example.com#$#.ad { display: none; }',
    '||example.org^$removeparam=utm_source',
];

// Keep the shared parser behavior explicit. The current pipeline does not
// generate the optional raw source fields exposed by the released parsers.
const CURRENT_PARSE_OPTIONS = {
    isLocIncluded: false,
    parseAbpSpecificRules: true,
    parseUboSpecificRules: true,
    parseHostRules: false,
    parseHtmlFilteringRuleBodies: false,
};

// Released parsers replace their defaults instead of merging them. Spread the
// defaults before applying the shared options, and disable their raw source
// fields and locations to match the current pipeline's work.
const V4_PARSE_OPTIONS = {
    ...AGTreeV4.defaultParserOptions,
    ...CURRENT_PARSE_OPTIONS,
    includeRaws: false,
};
const V5_PARSE_OPTIONS = {
    ...AGTreeV5.defaultParserOptions,
    ...CURRENT_PARSE_OPTIONS,
    includeRaws: false,
};

// Keep the timed work observable: each bench accumulates a cheap checksum here
// so the engine can't eliminate the closure, and we guard it after the run.
let resultSink = 0;

test('AGTree parse: current vs v4 and v5', async ({ bench, task }) => {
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
    const parser = new RuleParserPipeline();
    await InterleavedBenchmark.compare(bench, {
        'current parse': {
            size: RULES.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = parser.parse(RULES[index], CURRENT_PARSE_OPTIONS) ? 1 : 0;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
        'v4 parse': {
            size: RULES.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = AGTreeV4.RuleParser.parse(RULES[index], V4_PARSE_OPTIONS) ? 1 : 0;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
        'v5 parse': {
            size: RULES.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = AGTreeV5.RuleParser.parse(RULES[index], V5_PARSE_OPTIONS) ? 1 : 0;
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
});
