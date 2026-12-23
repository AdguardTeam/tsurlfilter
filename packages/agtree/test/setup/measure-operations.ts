/* eslint-disable no-underscore-dangle */
import './step-counter-plugin';

/**
 * Counts source function entries and loop iterations in one synchronous call.
 *
 * @param run Operation to measure.
 * @param tolerateErrors Whether invalid workload errors should be ignored.
 *
 * @returns Number of counted operations.
 */
export function measureOperations(run: () => void, tolerateErrors = true): number {
    globalThis.__agtreeOps ??= { n: 0 };
    globalThis.__agtreeOps.n = 0;
    try {
        run();
    } catch (error) {
        if (!tolerateErrors) {
            throw error;
        }
        // Invalid inputs are valid complexity workloads.
    }
    return globalThis.__agtreeOps.n;
}

/**
 * Calculates the two growth exponents for three operation counts.
 *
 * @param counts Counts at n, 2n, and 4n.
 *
 * @returns Log2 exponents for the consecutive count ratios.
 */
export function growthExponents(counts: readonly [number, number, number]): [number, number] {
    return [
        Math.log2(counts[1] / counts[0]),
        Math.log2(counts[2] / counts[1]),
    ];
}
