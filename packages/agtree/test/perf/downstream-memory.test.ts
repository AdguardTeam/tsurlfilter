import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    DownstreamMemory,
    type DownstreamMemoryAdapter,
    type DownstreamMemoryHeap,
} from '../../scripts/perf/downstream-memory';

describe('downstream memory measurement', () => {
    it('forces GC before baseline and after dropping every engine reference', () => {
        const events: string[] = [];
        let engine: object | null = null;
        const adapter: DownstreamMemoryAdapter = {
            createEngine: vi.fn(() => {
                engine = {};
                events.push('create');
                return engine;
            }),
            materialize: vi.fn(() => {
                events.push('materialize');
                return 3;
            }),
            drop: vi.fn(() => {
                engine = null;
                events.push('drop');
            }),
        };
        const heap: DownstreamMemoryHeap = {
            collect: vi.fn(() => events.push('gc')),
            heapUsed: () => (engine === null ? 1_000 : 5_000),
        };

        const result = DownstreamMemory.measure(adapter, '||example.com^', heap);

        expect(events).toEqual(['gc', 'create', 'materialize', 'gc', 'drop', 'gc']);
        expect(result).toEqual({
            peakBytes: 4_000,
            retainedBytes: 4_000,
            heldAfterDropBytes: 0,
            allocatedBytes: null,
        });
        expect(adapter.materialize).toHaveBeenCalledTimes(1);
    });

    it('uses the runtime allocation counter when the heap adapter provides one', () => {
        let engine: object | null = null;
        let allocatedBytes = 500;
        const adapter: DownstreamMemoryAdapter = {
            createEngine: () => {
                engine = {};
                allocatedBytes = 1000;
                return engine;
            },
            materialize: () => 1,
            drop: () => {
                engine = null;
            },
        };
        const heap: DownstreamMemoryHeap = {
            collect: () => undefined,
            heapUsed: () => (engine === null ? 100 : 200),
            allocatedBytes: () => allocatedBytes,
        };

        expect(DownstreamMemory.measure(adapter, '||example.com^', heap).allocatedBytes).toBe(500);
    });

    it('keeps a real non-zero held-after-drop value', () => {
        let engine: object | null = null;
        let baseline = true;
        const adapter: DownstreamMemoryAdapter = {
            createEngine: () => {
                baseline = false;
                engine = {};
                return engine;
            },
            materialize: () => 1,
            drop: () => {
                engine = null;
            },
        };
        const heap: DownstreamMemoryHeap = {
            collect: () => undefined,
            heapUsed: () => {
                if (engine !== null) {
                    return 5_000;
                }
                return baseline ? 1_000 : 2_500;
            },
        };

        const result = DownstreamMemory.measure(adapter, '||example.com^', heap);

        expect(result.heldAfterDropBytes).toBe(1_500);
        expect(result.allocatedBytes).toBeNull();
    });
});
