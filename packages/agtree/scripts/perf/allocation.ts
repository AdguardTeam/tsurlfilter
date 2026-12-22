import { RuntimeMetrics, type RuntimeMetricSummary } from './runtime-metrics';

/**
 * Warm-up passes before heap allocation measurement.
 */
export const ALLOCATION_WARMUP_PASSES = 8;

/**
 * Maximum accepted difference for the known-allocation probe.
 */
export const ALLOCATION_PROBE_TOLERANCE_BYTES = 7;

/**
 * Unrecorded sampling passes that warm up the measurement code itself.
 *
 * In a new process the first samples contain several kilobytes that the sampling calls allocate once. In
 * practice this ends after about nine samples.
 */
const ALLOCATION_SAMPLING_WARMUP_PASSES = 16;

/**
 * Minimum samples per known-allocation control.
 *
 * A single sample can still contain an unrelated runtime allocation. The median of five samples ignores it.
 */
const ALLOCATION_PROBE_MINIMUM_PASSES = 5;

/**
 * Injectable heap, GC, and scheduling operations.
 */
export interface AllocationEnvironment {
    /**
     * Returns V8 heap bytes currently in use.
     */
    heapUsed: () => number;

    /**
     * Requests a full garbage collection.
     */
    collectGarbage: () => void;

    /**
     * Clears the observed GC count immediately before a measured pass.
     */
    resetGcCount: () => void;

    /**
     * Returns GC events observed for the current measured pass.
     */
    gcCount: () => number;

    /**
     * Flushes pending GC observer callbacks.
     */
    settle: () => Promise<void>;
}

/**
 * Allocation measurement inputs.
 */
export interface AllocationMeasurementOptions extends AllocationEnvironment {
    /**
     * Runs one prepared workload and returns an observable checksum.
     */
    run: () => number;

    /**
     * Number of input rules in one pass.
     */
    lines: number;

    /**
     * Required number of GC-free samples.
     */
    passes: number;

    /**
     * Maximum attempts before the measurement fails.
     */
    maxAttempts?: number;
}

/**
 * GC-free heap allocation result.
 */
export interface AllocationMeasurementResult {
    /**
     * Allocated V8 heap bytes per input rule.
     */
    bytesPerLine: RuntimeMetricSummary;

    /**
     * Number of accepted GC-free passes.
     */
    acceptedPasses: number;

    /**
     * Number of rejected passes containing GC.
     */
    rejectedGcPasses: number;

    /**
     * Observable checksum accumulated during warm-up and measurement.
     */
    sink: number;
}

/**
 * Retained-memory measurement inputs.
 */
export interface RetainedMeasurementOptions extends AllocationEnvironment {
    /**
     * Clears prior allocation output and verifies an empty retention starting state.
     */
    prepareRetention: () => boolean;

    /**
     * Runs one workload and keeps every produced result alive.
     */
    retain: () => number;

    /**
     * Drops all results kept by the current pass.
     */
    drop: () => void;

    /**
     * Number of input rules in one pass.
     */
    lines: number;

    /**
     * Number of independent retain-and-drop samples.
     */
    passes: number;
}

/**
 * Retained-memory measurement result.
 */
export interface RetainedMeasurementResult {
    /**
     * Heap bytes retained per input rule.
     */
    retainedBytesPerLine: RuntimeMetricSummary;

    /**
     * Observable checksum accumulated during all passes.
     */
    sink: number;
}

/**
 * Known-allocation probe inputs.
 */
export interface AllocationProbeOptions extends AllocationEnvironment {
    /**
     * Allocates the expected payload once and returns an observable checksum.
     */
    single: () => number;

    /**
     * Allocates twice the expected payload once and returns an observable checksum.
     */
    double: () => number;

    /**
     * Requested number of GC-free samples per control. A smaller value is raised to five.
     */
    passes: number;
}

/**
 * Measures allocation without accepting passes that contain GC.
 */
export class AllocationMeasurement {
    /**
     * Warms up the sampling calls of the current process. Call it once before the first measurement, so that
     * one-time costs are not counted as an allocation of the measured workload.
     *
     * @param environment Heap, GC, and scheduling operations that the measurements use.
     */
    public static async warmUp(environment: AllocationEnvironment): Promise<void> {
        await AllocationMeasurement.measure({
            ...environment,
            run: () => 1,
            lines: 1,
            passes: ALLOCATION_SAMPLING_WARMUP_PASSES,
        });
    }

    /**
     * Measures heap growth for warmed passes over prepared inputs.
     *
     * @param options Workload and injectable runtime operations.
     *
     * @returns GC-free allocation samples and rejection counts.
     */
    public static async measure(options: AllocationMeasurementOptions): Promise<AllocationMeasurementResult> {
        if (!Number.isInteger(options.lines) || options.lines < 1) {
            throw new Error('Allocation measurement requires at least one input rule');
        }
        if (!Number.isInteger(options.passes) || options.passes < 1) {
            throw new Error('Allocation measurement requires at least one sample');
        }
        const maxAttempts = options.maxAttempts ?? Math.max(12, options.passes * 3);
        if (!Number.isInteger(maxAttempts) || maxAttempts < options.passes) {
            throw new Error('Allocation attempts must cover the requested samples');
        }
        let sink = 0;
        for (let index = 0; index < ALLOCATION_WARMUP_PASSES; index += 1) {
            sink += options.run();
        }
        if (sink === 0) {
            throw new Error('Allocation workload produced a zero sink');
        }
        const samples: number[] = [];
        let rejectedGcPasses = 0;
        let attempts = 0;
        while (samples.length < options.passes && attempts < maxAttempts) {
            attempts += 1;
            for (let index = 0; index < 4; index += 1) {
                options.collectGarbage();
            }
            // GC observer delivery and heap sampling require asynchronous boundaries.
            // eslint-disable-next-line no-await-in-loop
            await options.settle();
            options.resetGcCount();
            const before = options.heapUsed();
            const passSink = options.run();
            const after = options.heapUsed();
            // eslint-disable-next-line no-await-in-loop
            await options.settle();
            const gcCount = options.gcCount();
            if (passSink === 0) {
                throw new Error('Allocation workload produced a zero sink');
            }
            sink += passSink;
            if (gcCount !== 0) {
                rejectedGcPasses += 1;
                continue;
            }
            const bytes = after - before;
            if (!Number.isFinite(bytes) || bytes < 0) {
                throw new Error('Allocation measurement produced an invalid heap delta');
            }
            samples.push(bytes / options.lines);
        }
        if (samples.length < options.passes) {
            throw new Error(`Insufficient GC-free allocation passes: ${samples.length}/${options.passes}`);
        }
        return {
            bytesPerLine: RuntimeMetrics.summarize(samples),
            acceptedPasses: samples.length,
            rejectedGcPasses,
            sink,
        };
    }

    /**
     * Measures retained heap after results are kept and after they are dropped.
     *
     * @param options Retaining workload and injectable runtime operations.
     *
     * @returns Retained heap samples per input rule.
     */
    public static async measureRetained(options: RetainedMeasurementOptions): Promise<RetainedMeasurementResult> {
        if (!Number.isInteger(options.lines) || options.lines < 1
            || !Number.isInteger(options.passes) || options.passes < 1) {
            throw new Error('Retained measurement requires input rules and at least one sample');
        }
        if (!options.prepareRetention()) {
            throw new Error('Retention requires no prior allocation or retained results');
        }
        const samples: number[] = [];
        let sink = 0;
        for (let index = 0; index < options.passes; index += 1) {
            const passSink = options.retain();
            if (passSink === 0) {
                throw new Error('Retained workload produced a zero sink');
            }
            sink += passSink;
            for (let gc = 0; gc < 4; gc += 1) {
                options.collectGarbage();
            }
            // Retained measurement permits GC and samples only after observers flush.
            // eslint-disable-next-line no-await-in-loop
            await options.settle();
            const alive = options.heapUsed();
            options.drop();
            for (let gc = 0; gc < 4; gc += 1) {
                options.collectGarbage();
            }
            // eslint-disable-next-line no-await-in-loop
            await options.settle();
            const dropped = options.heapUsed();
            const retained = alive - dropped;
            if (!Number.isFinite(retained) || retained < 0) {
                throw new Error('Retained measurement produced an invalid heap delta');
            }
            samples.push(retained / options.lines);
        }
        return {
            retainedBytesPerLine: RuntimeMetrics.summarize(samples),
            sink,
        };
    }

    /**
     * Measures a known allocation as the difference between a double-size and a single-size control.
     *
     * @param options Control workloads and injectable runtime operations.
     *
     * @returns Measured payload bytes and accounting for both controls.
     */
    public static async measureProbe(options: AllocationProbeOptions): Promise<AllocationMeasurementResult> {
        const { single, double, ...environment } = options;
        const passes = Math.max(options.passes, ALLOCATION_PROBE_MINIMUM_PASSES);
        const singleResult = await AllocationMeasurement.measure({
            ...environment, run: single, lines: 1, passes,
        });
        const doubleResult = await AllocationMeasurement.measure({
            ...environment, run: double, lines: 1, passes,
        });
        return AllocationMeasurement.combineProbeControls(singleResult, doubleResult);
    }

    /**
     * Combines single-size and double-size known-allocation controls.
     *
     * @param single Single-size control result.
     * @param double Double-size control result.
     *
     * @returns Differential bytes and accounting for both controls.
     *
     * @throws If the double-size control allocated less than the single-size control.
     */
    public static combineProbeControls(
        single: AllocationMeasurementResult,
        double: AllocationMeasurementResult,
    ): AllocationMeasurementResult {
        const bytes = double.bytesPerLine.median - single.bytesPerLine.median;
        if (bytes < 0) {
            throw new Error(
                // eslint-disable-next-line max-len
                `Known-allocation probe is not usable: the double-size control allocated ${double.bytesPerLine.median} B and the single-size control ${single.bytesPerLine.median} B`,
            );
        }
        return {
            bytesPerLine: RuntimeMetrics.summarize([bytes]),
            acceptedPasses: single.acceptedPasses + double.acceptedPasses,
            rejectedGcPasses: single.rejectedGcPasses + double.rejectedGcPasses,
            sink: single.sink + double.sink,
        };
    }

    /**
     * Checks a measured known allocation against its expected byte count.
     *
     * @param measuredBytes Measured allocation size.
     * @param expectedBytes Expected allocation size.
     * @param toleranceBytes Maximum absolute difference.
     *
     * @returns Whether the absolute difference is within tolerance.
     */
    public static withinTolerance(
        measuredBytes: number,
        expectedBytes: number,
        toleranceBytes = ALLOCATION_PROBE_TOLERANCE_BYTES,
    ): boolean {
        if (!Number.isFinite(measuredBytes) || !Number.isFinite(expectedBytes)
            || !Number.isFinite(toleranceBytes) || toleranceBytes < 0) {
            throw new Error('Known-allocation values and tolerance must be finite');
        }
        return Math.abs(measuredBytes - expectedBytes) <= toleranceBytes;
    }
}
