import { PerformanceObserver } from 'node:perf_hooks';
import v8 from 'node:v8';

import type { AllocationEnvironment } from './allocation';

/**
 * Required V8 heap flags for allocation measurement.
 */
export const ALLOCATION_NODE_FLAGS = [
    '--expose-gc',
    '--max-semi-space-size=1024',
    '--min-semi-space-size=1024',
] as const;

/**
 * GC categories used in reports.
 */
export enum NodeGcKind {
    Scavenge = 'scavenge',
    MinorMarkSweep = 'minor-mark-sweep',
    MarkCompact = 'mark-compact',
    Incremental = 'incremental',
    Weak = 'weak',
    Unknown = 'unknown',
}

/**
 * Numeric V8 GC kind flags supplied by performance entries.
 */
enum V8GcKindFlag {
    Scavenge = 1,
    MinorMarkSweep = 2,
    MarkCompact = 4,
    Incremental = 8,
    Weak = 16,
}

/**
 * Observes GC events and supplies the allocation runtime environment.
 */
export class NodeGcMonitor {
    /**
     * Performance observer retained until measurement completes.
     */
    private readonly observer: PerformanceObserver;

    /**
     * GC kinds observed since the last reset.
     */
    private events: NodeGcKind[] = [];

    /**
     * Starts observing Node GC performance entries.
     */
    constructor() {
        this.observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
                this.events.push(NodeGcMonitor.kind(entry));
            }
        });
        this.observer.observe({ entryTypes: ['gc'] });
    }

    /**
     * Clears all observed events.
     */
    public reset(): void {
        this.events = [];
    }

    /**
     * Returns the observed event count.
     *
     * @returns Number of GC events since the last reset.
     */
    public count(): number {
        return this.events.length;
    }

    /**
     * Returns one observed kind for each GC event.
     *
     * @returns GC kinds in observer delivery order.
     */
    public kinds(): NodeGcKind[] {
        return [...this.events];
    }

    /**
     * Stops the performance observer.
     */
    public disconnect(): void {
        this.observer.disconnect();
    }

    /**
     * Creates heap and GC operations backed by the current Node process.
     *
     * @returns Injectable allocation environment.
     */
    public allocationEnvironment(): AllocationEnvironment {
        const collectGarbage = (globalThis as { gc?: () => void }).gc;
        if (!collectGarbage) {
            throw new Error('Allocation measurement requires --expose-gc');
        }
        return {
            heapUsed: () => v8.getHeapStatistics().used_heap_size,
            collectGarbage,
            resetGcCount: () => this.reset(),
            gcCount: () => this.count(),
            settle: NodeGcMonitor.settle,
        };
    }

    /**
     * Checks that the command runs with the required V8 heap configuration.
     */
    public static assertAllocationFlags(): void {
        const missing = ALLOCATION_NODE_FLAGS.filter((flag) => !process.execArgv.includes(flag));
        if (missing.length > 0) {
            throw new Error(`Missing allocation Node flags: ${missing.join(', ')}`);
        }
    }

    /**
     * Flushes pending performance observer callbacks.
     *
     * @returns A promise resolved after the observer delivery interval.
     */
    public static async settle(): Promise<void> {
        await new Promise<void>((resolve) => {
            setTimeout(resolve, 10);
        });
    }

    /**
     * Maps a performance entry to a stable GC category.
     *
     * @param entry Node GC performance entry.
     *
     * @returns Stable GC category.
     */
    private static kind(entry: PerformanceEntry): NodeGcKind {
        const value = entry as PerformanceEntry & {
            detail?: { kind?: number };
            kind?: number;
        };
        const kind = value.detail?.kind ?? value.kind;
        switch (kind) {
            case V8GcKindFlag.Scavenge:
                return NodeGcKind.Scavenge;
            case V8GcKindFlag.MinorMarkSweep:
                return NodeGcKind.MinorMarkSweep;
            case V8GcKindFlag.MarkCompact:
                return NodeGcKind.MarkCompact;
            case V8GcKindFlag.Incremental:
                return NodeGcKind.Incremental;
            case V8GcKindFlag.Weak:
                return NodeGcKind.Weak;
            default:
                return NodeGcKind.Unknown;
        }
    }
}
