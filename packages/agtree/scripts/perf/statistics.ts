import { RuntimeKind } from '../shared/runtime-kind';

export { RuntimeKind } from '../shared/runtime-kind';

/**
 * Minimum process count for a development claim.
 */
export const MINIMUM_CLAIM_PROCESSES = 5;

/**
 * Minimum rotating rounds for a development claim.
 */
export const MINIMUM_CLAIM_ROUNDS = 25;

/**
 * Median, minimum, and maximum of per-process ratios.
 */
export interface RatioSummary {
    /**
     * Median ratio.
     */
    median: number;

    /**
     * Minimum ratio.
     */
    min: number;

    /**
     * Maximum ratio.
     */
    max: number;
}

/**
 * Inputs for a ratio validity and verdict decision.
 */
export interface RatioVerdictOptions {
    /**
     * Number of independent processes.
     */
    processes: number;

    /**
     * Number of rotating rounds in each process.
     */
    rounds: number;

    /**
     * Runtime whose validity limit applies.
     */
    runtime: RuntimeKind;

    /**
     * Whether the reference is the merge base.
     */
    againstMergeBase?: boolean;
}

/**
 * Validity and claim decision for a ratio distribution.
 */
export interface RatioVerdict extends RatioSummary {
    /**
     * Width of the ratio range.
     */
    range: number;

    /**
     * Whether the range is within the runtime limit.
     */
    valid: boolean;

    /**
     * Claim outcome after validity and noise rules.
     */
    verdict: PerformanceVerdict;

    /**
     * Whether the median exceeds the reporting threshold.
     */
    reported: boolean;

    /**
     * Whether a merge-base regression must be flagged.
     */
    flagged: boolean;
}

/**
 * Absolute per-process chunk-minimum costs.
 */
export interface AbsoluteSummary {
    /**
     * Minimum per-process cost.
     */
    min: number;

    /**
     * Median per-process cost.
     */
    median: number;

    /**
     * Per-process chunk-minimum costs.
     */
    procMin: number[];
}

/**
 * Claim outcomes for performance comparisons.
 */
export enum PerformanceVerdict {
    Faster = 'faster',
    Slower = 'slower',
    NoDifference = 'no-difference',
    Inconclusive = 'inconclusive',
    Invalid = 'invalid',
}

/**
 * Deterministic chunk-minimum and ratio statistics.
 */
export class PerformanceStatistics {
    /**
     * Computes a median without changing the input.
     *
     * @param values Finite numeric samples.
     *
     * @returns Median sample.
     */
    public static median(values: readonly number[]): number {
        PerformanceStatistics.assertSamples(values, 'at least one sample');
        const sorted = [...values].sort((a, b) => a - b);
        return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
    }

    /**
     * Summarizes per-process ratios.
     *
     * @param values Per-process ratios.
     *
     * @returns Median and range endpoints.
     */
    public static summarize(values: readonly number[]): RatioSummary {
        return {
            median: PerformanceStatistics.median(values),
            min: Math.min(...values),
            max: Math.max(...values),
        };
    }

    /**
     * Summarizes absolute per-process costs.
     *
     * @param values Per-process chunk-minimum costs.
     *
     * @returns Absolute minimum, median, and process samples.
     */
    public static absolute(values: readonly number[]): AbsoluteSummary {
        return {
            min: Math.min(...values),
            median: PerformanceStatistics.median(values),
            procMin: [...values],
        };
    }

    /**
     * Keeps the fastest round independently for every chunk.
     *
     * @param rounds Duration samples indexed by round and chunk.
     *
     * @returns One minimum duration per chunk.
     */
    public static chunkMinima(rounds: readonly (readonly number[])[]): number[] {
        if (rounds.length === 0) {
            throw new Error('Chunk minima require at least one round');
        }
        const chunkCount = rounds[0].length;
        if (chunkCount === 0) {
            throw new Error('Chunk minima require at least one chunk');
        }
        const minima = Array.from({ length: chunkCount }, () => Number.POSITIVE_INFINITY);
        for (const round of rounds) {
            if (round.length !== chunkCount) {
                throw new Error('Every round must have the same chunk count');
            }
            PerformanceStatistics.assertSamples(round, 'finite chunk samples');
            for (let index = 0; index < chunkCount; index += 1) {
                minima[index] = Math.min(minima[index], round[index]);
            }
        }
        return minima;
    }

    /**
     * Sums the fastest round for every chunk.
     *
     * @param rounds Duration samples indexed by round and chunk.
     *
     * @returns Composite chunk-minimum duration.
     */
    public static sumChunkMinima(rounds: readonly (readonly number[])[]): number {
        return PerformanceStatistics.chunkMinima(rounds).reduce((sum, value) => sum + value, 0);
    }

    /**
     * Applies validity, claim, reporting, and merge-base rules.
     *
     * @param ratios Per-process head-to-reference ratios.
     * @param options Runtime and comparison context.
     *
     * @returns Complete ratio decision.
     */
    public static ratioVerdict(
        ratios: readonly number[],
        options: RatioVerdictOptions,
    ): RatioVerdict {
        const summary = PerformanceStatistics.summarize(ratios);
        const range = summary.max - summary.min;
        const limit = options.runtime === RuntimeKind.Node ? 0.05 : 0.10;
        const valid = range <= limit + 1e-12;
        let verdict = PerformanceVerdict.NoDifference;
        if (options.processes < MINIMUM_CLAIM_PROCESSES || options.rounds < MINIMUM_CLAIM_ROUNDS) {
            verdict = PerformanceVerdict.Inconclusive;
        } else if (!valid) {
            verdict = PerformanceVerdict.Invalid;
        } else if ((summary.min > 1 || summary.max < 1) && Math.abs(summary.median - 1) > 0.03) {
            verdict = summary.median > 1 ? PerformanceVerdict.Slower : PerformanceVerdict.Faster;
        }
        return {
            ...summary,
            range,
            valid,
            verdict,
            reported: summary.median > 1.05,
            flagged: options.againstMergeBase === true
                && verdict === PerformanceVerdict.Slower
                && summary.median > 1.10,
        };
    }

    /**
     * Validates finite, non-negative samples.
     *
     * @param values Samples to validate.
     * @param message Required-sample description.
     */
    private static assertSamples(values: readonly number[], message: string): void {
        if (values.length === 0) {
            throw new Error(`Expected ${message}`);
        }
        if (values.some((value) => !Number.isFinite(value) || value < 0)) {
            throw new Error('Expected finite, non-negative samples');
        }
    }
}
