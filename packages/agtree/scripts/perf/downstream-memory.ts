/**
 * Engine operations needed by the isolated memory measurement.
 */
export interface DownstreamMemoryAdapter {
    /**
     * Creates an engine from prepared source text.
     */
    createEngine: (text: string) => unknown;

    /**
     * Materializes all rules and returns an observable checksum.
     */
    materialize: (engine: unknown) => number;

    /**
     * Releases references held by the adapter itself.
     */
    drop: (engine: unknown) => void;
}

/**
 * Injectable heap and garbage-collection interface.
 */
export interface DownstreamMemoryHeap {
    /**
     * Forces a full garbage collection.
     */
    collect: () => void;

    /**
     * Returns current V8 heap use in bytes.
     */
    heapUsed: () => number;

    /**
     * Returns cumulative allocated bytes when the active runtime exposes them.
     */
    allocatedBytes?: () => number;
}

/**
 * Baseline-adjusted memory observations from one fresh process.
 */
export interface DownstreamMemorySample {
    /**
     * Maximum sampled heap growth before retention collections.
     */
    peakBytes: number;

    /**
     * Reachable heap growth after engine creation and materialization.
     */
    retainedBytes: number;

    /**
     * Heap growth that remains after all engine references are dropped.
     */
    heldAfterDropBytes: number;

    /**
     * Cumulative allocation, or null when Node 22 exposes no such counter.
     */
    allocatedBytes: number | null;
}

/**
 * Measures retained engine memory in a fresh process.
 */
export class DownstreamMemory {
    /**
     * Measures heap growth and releases the engine before the final collection.
     *
     * @param adapter Engine lifecycle adapter.
     * @param text Prepared filter list text.
     * @param heap Injectable heap interface.
     *
     * @returns Baseline-adjusted memory sample.
     */
    public static measure(
        adapter: DownstreamMemoryAdapter,
        text: string,
        heap: DownstreamMemoryHeap,
    ): DownstreamMemorySample {
        heap.collect();
        const baseline = heap.heapUsed();
        const allocationBaseline = heap.allocatedBytes?.();
        let engine: unknown | null = adapter.createEngine(text);
        const afterCreate = heap.heapUsed();
        const sink = adapter.materialize(engine);
        if (!Number.isFinite(sink)) {
            throw new Error('Materialization returned a non-finite memory checksum');
        }
        const peakBytes = Math.max(0, afterCreate - baseline, heap.heapUsed() - baseline);
        heap.collect();
        const retainedBytes = Math.max(0, heap.heapUsed() - baseline);
        adapter.drop(engine);
        engine = null;
        heap.collect();
        const heldAfterDropBytes = Math.max(0, heap.heapUsed() - baseline);
        const allocationTotal = heap.allocatedBytes?.();
        const allocatedBytes = allocationBaseline !== undefined && allocationTotal !== undefined
            ? Math.max(0, allocationTotal - allocationBaseline)
            : null;
        return {
            peakBytes,
            retainedBytes,
            heldAfterDropBytes,
            allocatedBytes,
        };
    }
}
