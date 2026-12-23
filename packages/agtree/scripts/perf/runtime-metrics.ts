import { PerformanceStatistics } from './statistics';

/**
 * Absolute samples with a median and inclusive range.
 */
export interface RuntimeMetricSummary {
    /**
     * Minimum sample.
     */
    min: number;

    /**
     * Median sample.
     */
    median: number;

    /**
     * Maximum sample.
     */
    max: number;

    /**
     * Samples in collection order.
     */
    samples: number[];
}

/**
 * Summarizes absolute runtime measurements.
 */
export class RuntimeMetrics {
    /**
     * Summarizes finite, non-negative samples without changing their order.
     *
     * @param values Absolute samples.
     *
     * @returns Median, range, and ordered samples.
     */
    public static summarize(values: readonly number[]): RuntimeMetricSummary {
        return {
            min: Math.min(...values),
            median: PerformanceStatistics.median(values),
            max: Math.max(...values),
            samples: [...values],
        };
    }
}
