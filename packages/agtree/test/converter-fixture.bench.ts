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

// v5 is imported from the BUILT package (`@adguard/agtree` self-reference
// resolves to `dist/` via the package `exports` map), NOT from `src/`. This is
// essential for a fair comparison: v4 ships as an optimized bundle, so v5 must
// be measured as its optimized bundle too. Running v5 straight from TypeScript
// source makes Vite transform it unoptimized on the fly and inflates its
// timings ~10x. Build the package before running this benchmark: `pnpm build`.
import { RawFilterListConverter, RawRuleConverter } from '@adguard/agtree';

// Vite `?raw` import — inlines the fixture as a string so the benchmark needs
// no `node:fs` read.
// eslint-disable-next-line import/no-unresolved
import fixture from './fixtures/ubo-filters.txt?raw';

declare module 'vitest' {
    interface TaskMeta {
        /**
         * Runtime and method metadata for benchmark reporters.
         */
        env?: Record<string, unknown>;
    }
}

// The fixture is a real uBlock Origin filter list: ~10.9k lines (~6.1k
// filtering rules, the rest being blank lines and comments). A uBO list
// exercises the converter far harder than an already-AdGuard list, where the
// vast majority of rules would be copied verbatim.
const ALL_LINES = fixture.split('\n');

/**
 * Selects the rules both engines convert without throwing.
 *
 * Only such rules are benchmarked per rule, so the timed loops never hit the
 * (expensive, unequal) error paths and both engines run an identical workload.
 * UBO scriptlet calls whose final argument ends with a backslash-escaped
 * character (e.g. `##+js(aeld, , '\')`, `##+js(acs, Math, ='\x)`) are rejected
 * by v5 as unclosed (8 rules of this fixture); v4 does not report them. The
 * list-level benches below still cover them, because there they are tolerated
 * (kept verbatim) instead of throwing.
 *
 * @param lines Candidate rules.
 *
 * @returns Rules that both engines convert.
 */
function selectCommonLines(lines: string[]): string[] {
    const selected: string[] = [];
    for (const line of lines) {
        try {
            RawRuleConverter.convertToAdg(line);
            AGTreeV4.RawRuleConverter.convertToAdg(line);
            selected.push(line);
        } catch {
            // Skip rules that either engine rejects.
        }
    }
    return selected;
}

const LINES = selectCommonLines(ALL_LINES);

// Sanity checks, run once before timing.
//
// The converted TEXT is deliberately not compared: v5 re-serializes cosmetic
// CSS declarations (`margin-top:0` -> `margin-top: 0`, no trailing `;`) while
// v4 keeps the source formatting, so the outputs legitimately differ. What must
// match is the structure of the converted list — same number of lines — and the
// workload must actually convert rules, not merely copy them.
const V5_LIST_RESULT = RawFilterListConverter.convertToAdg(fixture);
const V4_LIST_RESULT = AGTreeV4.RawFilterListConverter.convertToAdg(fixture);
{
    const v5Lines = V5_LIST_RESULT.converted.split('\n').length;
    const v4Lines = V4_LIST_RESULT.result.split('\n').length;
    if (v5Lines !== v4Lines) {
        throw new Error(`converted line count mismatch: v5 ${v5Lines}, v4 ${v4Lines}`);
    }
    if (V5_LIST_RESULT.sourceMap.originals.length === 0) {
        throw new Error('fixture produced no conversions, the benchmark would measure copying only');
    }
}

// Keep the timed work observable: each bench accumulates a cheap checksum here
// so the engine can't eliminate the closure, and we guard it after the run.
let resultSink = 0;

test('AGTree convert ubo-filters fixture: v5 vs v4', async ({ bench, task }) => {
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

    // A comparison needs one shared input size, so the whole-list variants (one
    // list) and the per-rule variants (one item per rule) are compared apart.
    await InterleavedBenchmark.compare(bench, {
        // Whole-list conversion, v5: one call walks the list, parses each line
        // structurally, builds an AST only for conversion candidates, and also
        // produces the reverse source map and the non-fatal error list.
        'v5 list convertToAdg': {
            size: 1,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = RawFilterListConverter.convertToAdg(fixture).converted.length;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
        // Whole-list conversion, v4: the same workload, but v4 produces neither
        // a source map nor an error list, so treat its timing as a lower bound
        // for the old design rather than a like-for-like feature comparison.
        'v4 list convertToAdg': {
            size: 1,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = AGTreeV4.RawFilterListConverter.convertToAdg(fixture).result.length;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
    });

    await InterleavedBenchmark.compare(bench, {
        // Per-rule conversion of the same lines, one rule at a time — the
        // granularity the old tsurlfilter `FilterList` conversion loop used.
        'v5 rule convertToAdg': {
            size: LINES.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = RawRuleConverter.convertToAdg(LINES[index]).result.length;
                    resultSink += value;
                    sink += value;
                }
                return sink;
            },
        },
        'v4 rule convertToAdg': {
            size: LINES.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const value = AGTreeV4.RawRuleConverter.convertToAdg(LINES[index]).result.length;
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
