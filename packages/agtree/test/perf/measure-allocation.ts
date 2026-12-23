import { PerformanceObserver } from 'node:perf_hooks';
import { getHeapStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

setFlagsFromString('--expose-gc');
const collectGarbage = runInNewContext('gc') as () => void;

const WARM_UP_SAMPLES = 10;
const REQUIRED_IDENTICAL_SAMPLES = 10;

/**
 * Upper limit of measured samples. A quiet machine needs ten. A busy one can disturb many of them, so the limit leaves
 * room for more samples; the gate still needs ten identical ones.
 */
const MAX_MEASURED_SAMPLES = 60;

/**
 * One heap-delta sample and its GC status.
 */
export interface AllocationSample {
    /**
     * Used-heap growth during the operation.
     */
    bytes: number;

    /**
     * Number of GC events observed during the operation.
     */
    gcCount: number;
}

/**
 * Options for an allocation measurement.
 */
export interface AllocationOptions {
    /**
     * Number of initial samples excluded from the gate.
     */
    warmUpSamples?: number;
}

/**
 * Stable allocation measurement.
 */
export interface AllocationMeasurement {
    /**
     * Common value of ten identical samples.
     */
    bytes: number;

    /**
     * Ten identical GC-free samples used by the gate.
     */
    samples: AllocationSample[];

    /**
     * Number of samples needed to find ten identical values.
     */
    attempts: number;

    /**
     * Whether ten samples are identical and GC-free.
     */
    stable: boolean;
}

/**
 * Allows scheduled PerformanceObserver callbacks to run.
 */
async function flushObservers(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

/**
 * Measures GC-free heap growth after the configured warm-up samples.
 * The gate opens only when ten samples have the same byte count.
 *
 * @param run Synchronous operation to measure.
 * @param options Measurement options.
 *
 * @returns Ten identical samples and their common heap delta.
 */
export async function measureAllocation(
    run: () => void,
    options: AllocationOptions = {},
): Promise<AllocationMeasurement> {
    const warmUpSamples = options.warmUpSamples ?? WARM_UP_SAMPLES;
    let gcCount = 0;
    const observer = new PerformanceObserver((list) => {
        gcCount += list.getEntries().length;
    });
    observer.observe({ entryTypes: ['gc'] });

    const measured: AllocationSample[] = [];
    const cleanCounts = new Map<number, number>();
    let bytes = 0;
    let stable = false;
    try {
        for (let index = 0; index < warmUpSamples + MAX_MEASURED_SAMPLES; index += 1) {
            for (let round = 0; round < 4; round += 1) {
                collectGarbage();
            }
            // Each sample must finish its observer callbacks before the next one.
            // eslint-disable-next-line no-await-in-loop
            await flushObservers();
            gcCount = 0;
            const before = getHeapStatistics().used_heap_size;
            run();
            const after = getHeapStatistics().used_heap_size;
            // eslint-disable-next-line no-await-in-loop
            await flushObservers();
            const sample = { bytes: after - before, gcCount };
            if (index < warmUpSamples) {
                continue;
            }
            measured.push(sample);
            if (sample.gcCount !== 0) {
                continue;
            }
            const count = (cleanCounts.get(sample.bytes) ?? 0) + 1;
            cleanCounts.set(sample.bytes, count);
            if (!cleanCounts.has(bytes) || count > (cleanCounts.get(bytes) ?? 0)) {
                bytes = sample.bytes;
            }
            if (count >= REQUIRED_IDENTICAL_SAMPLES) {
                bytes = sample.bytes;
                stable = true;
                break;
            }
        }
    } finally {
        observer.disconnect();
    }

    const samples = measured.filter((sample) => sample.bytes === bytes && sample.gcCount === 0)
        .slice(0, REQUIRED_IDENTICAL_SAMPLES);
    return {
        bytes,
        samples,
        attempts: measured.length,
        stable,
    };
}
