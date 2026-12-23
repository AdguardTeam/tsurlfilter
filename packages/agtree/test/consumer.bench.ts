/**
 * @file Consumer scenarios in browsers.
 *
 * The rows, inputs, loops, and API detection are those of `pnpm perf:consumer`.
 * The Node project excludes this file, because that command measures Node.
 */

import { loaders } from 'virtual:agtree-consumer-entries';
import { test } from 'vitest';

import { type ConsumerApi, ConsumerApis } from '../scripts/perf/consumer-api';
import { CONSUMER_LIST_LINES, ConsumerInputFactory } from '../scripts/perf/consumer-input';
import { ConsumerRows } from '../scripts/perf/consumer-rows';
import { CONSUMER_ROWS } from '../scripts/perf/consumer-scenarios';
import { InterleavedBenchmark } from '../scripts/perf/interleave';
import {
    DEFAULT_ROUNDS,
    MINIMUM_WARMUP_NS,
    MINIMUM_WARMUP_PASSES,
    NODE_CHUNK_TARGET_NS,
} from '../scripts/perf/measurement';
import { PerformanceCellStatus, PerformanceStatistic } from '../scripts/perf/method';
import { LineSplitter } from '../scripts/shared/lines';

// eslint-disable-next-line import/no-unresolved
import adguard from './fixtures/ag-base.txt?raw';
// eslint-disable-next-line import/no-unresolved
import ubo from './fixtures/ubo-filters.txt?raw';

declare module 'vitest' {
    interface TaskMeta {
        /**
         * Runtime and method metadata for benchmark reporters.
         */
        env?: Record<string, unknown>;
    }
}

/**
 * Lines per selection, equal to the default profile of `pnpm perf:consumer`.
 */
const MAX_LINES = 2000;

/**
 * Browsers have no heap counter that is exact and works in every engine.
 */
const MEMORY = 'not available';

const RUNTIME = navigator.userAgent;

const API = Object.fromEntries(await Promise.all(
    Object.entries(loaders).map(async ([entry, load]) => [entry, await load()]),
)) as ConsumerApi;

const INPUTS = ConsumerInputFactory.create(
    LineSplitter.split(adguard),
    LineSplitter.split(ubo),
    MAX_LINES,
    CONSUMER_LIST_LINES,
);

for (const row of CONSUMER_ROWS) {
    test(`${row.scenario} ${row.workload} (${row.input})`, async ({ bench, task, skip }) => {
        const missing = ConsumerApis.missing(API, row.requires);
        const env = {
            runtime: RUNTIME,
            scenario: row.scenario,
            workload: row.workload,
            input: row.input,
            lines: INPUTS.inputs[row.input].size,
            memory: MEMORY,
        };
        if (missing.length > 0) {
            const note = ConsumerRows.unavailableNote(missing);
            Object.assign(task.meta, { env: { ...env, status: PerformanceCellStatus.Unavailable, note } });
            skip(note);
        }
        const {
            loop, size, chunkSize, note,
        } = ConsumerRows.prepare(row, API, INPUTS);
        await InterleavedBenchmark.compare(bench, { [row.workload]: { size, run: loop.run } }, {
            chunkSize,
            onMeasured: ([{ nsPerLine }]) => Object.assign(task.meta, {
                env: {
                    ...env,
                    status: PerformanceCellStatus.Ok,
                    note,
                    nsPerLine,
                    method: {
                        statistic: PerformanceStatistic.ChunkMinimum,
                        rounds: DEFAULT_ROUNDS,
                        warmupPasses: MINIMUM_WARMUP_PASSES,
                        warmupMs: MINIMUM_WARMUP_NS / 1e6,
                        chunkTargetMs: NODE_CHUNK_TARGET_NS / 1e6,
                    },
                },
            }),
        });
    });
}
