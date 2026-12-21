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

import * as BENCH_SUPPORT from './bench-support';

declare module 'vitest' {
    interface TaskMeta {
        /**
         * Runtime and method metadata for benchmark reporters.
         */
        env?: Record<string, unknown>;
    }
}

// Copy the shared setup into module-local bindings first: every read of another
// module's export goes through a module-runner getter, and reading the rules or
// options through one inside the timed loops adds overhead that Vitest flags as
// unreliable measurement.
const {
    AGTREE,
    CURRENT_PARSE_OPTIONS,
    RULES,
    V4_PARSE_OPTIONS,
    V5_PARSE_OPTIONS,
} = BENCH_SUPPORT;

const { RuleParserPipeline } = AGTREE;
const { RuleParser: V4RuleParser } = AGTreeV4;
const { RuleParser: V5RuleParser } = AGTreeV5;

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
                    const value = V4RuleParser.parse(RULES[index], V4_PARSE_OPTIONS) ? 1 : 0;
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
                    const value = V5RuleParser.parse(RULES[index], V5_PARSE_OPTIONS) ? 1 : 0;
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
