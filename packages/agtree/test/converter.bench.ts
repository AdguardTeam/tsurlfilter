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

const { RuleConverter, RuleParserPipeline } = AGTREE;
const { RuleConverter: V4RuleConverter, RuleParser: V4RuleParser } = AGTreeV4;
const { RuleConverter: V5RuleConverter, RuleParser: V5RuleParser } = AGTreeV5;

// Keep the timed work observable: each bench accumulates a cheap checksum here
// so the engine can't eliminate the closure, and we guard it after the run.
let resultSink = 0;

test('AGTree convert: current vs v4 and v5', async ({ bench, task }) => {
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
    const currentNodes = RULES.map((rule) => parser.parse(rule, CURRENT_PARSE_OPTIONS));
    const v4Nodes = RULES.map((rule) => V4RuleParser.parse(rule, V4_PARSE_OPTIONS));
    const v5Nodes = RULES.map((rule) => V5RuleParser.parse(rule, V5_PARSE_OPTIONS));

    await InterleavedBenchmark.compare(bench, {
        'current convert': {
            size: currentNodes.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = RuleConverter.convertToAdg(currentNodes[index]).result.length;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
        'v4 convert': {
            size: v4Nodes.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = V4RuleConverter.convertToAdg(v4Nodes[index]).result.length;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
        'v5 convert': {
            size: v5Nodes.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = V5RuleConverter.convertToAdg(v5Nodes[index]).result.length;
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
