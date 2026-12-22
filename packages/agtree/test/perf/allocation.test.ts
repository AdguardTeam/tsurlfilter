import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { AllocationMeasurement } from '../../scripts/perf/allocation';

const makeEnvironment = (heapValues: number[], gcValues: number[]) => {
    let gcIndex = 0;
    return {
        heapUsed: vi.fn(() => heapValues.shift() ?? 0),
        collectGarbage: vi.fn(),
        resetGcCount: vi.fn(),
        gcCount: vi.fn(() => {
            const value = gcValues[gcIndex] ?? 0;
            gcIndex += 1;
            return value;
        }),
        settle: vi.fn(async () => {}),
    };
};

describe('GC-free allocation measurement', () => {
    it('rejects every pass containing GC instead of using it as a fallback', async () => {
        const environment = makeEnvironment([100, 108, 200, 216, 300, 324], [1, 0, 0]);
        const run = vi.fn(() => 1);

        const result = await AllocationMeasurement.measure({
            run,
            lines: 2,
            passes: 2,
            maxAttempts: 3,
            ...environment,
        });

        expect(result.bytesPerLine).toEqual({
            min: 8,
            median: 10,
            max: 12,
            samples: [8, 12],
        });
        expect(result.acceptedPasses).toBe(2);
        expect(result.rejectedGcPasses).toBe(1);
        expect(run).toHaveBeenCalledTimes(11);
    });

    it('fails when too few GC-free passes remain', async () => {
        const environment = makeEnvironment([100, 108, 200, 216], [1, 2]);

        await expect(AllocationMeasurement.measure({
            run: () => 1,
            lines: 1,
            passes: 1,
            maxAttempts: 2,
            ...environment,
        })).rejects.toThrow(/GC-free|GC/i);
    });

    it('checks a known byte allocation within plus or minus seven bytes', () => {
        expect(AllocationMeasurement.withinTolerance(4095, 4096)).toBe(true);
        expect(AllocationMeasurement.withinTolerance(4103, 4096)).toBe(true);
        expect(AllocationMeasurement.withinTolerance(4088, 4096)).toBe(false);
        expect(AllocationMeasurement.withinTolerance(4104, 4096)).toBe(false);
        expect(() => AllocationMeasurement.withinTolerance(4096, 4096, -1)).toThrow(/tolerance/i);
    });

    it('measures retained bytes with results alive and after they are dropped', async () => {
        const environment = makeEnvironment([1500, 1000, 2500, 1000], []);
        const drop = vi.fn();
        const prepareRetention = vi.fn(() => true);

        const result = await AllocationMeasurement.measureRetained({
            prepareRetention,
            retain: () => 1,
            drop,
            lines: 10,
            passes: 2,
            ...environment,
        });

        expect(result.retainedBytesPerLine).toEqual({
            min: 50,
            median: 100,
            max: 150,
            samples: [50, 150],
        });
        expect(drop).toHaveBeenCalledTimes(2);
        expect(prepareRetention).toHaveBeenCalledTimes(1);
    });

    it('counts accepted and rejected passes for both probe controls', () => {
        const single = {
            bytesPerLine: {
                min: 4000, median: 4000, max: 4000, samples: [4000],
            },
            acceptedPasses: 3,
            rejectedGcPasses: 2,
            sink: 5,
        };
        const double = {
            bytesPerLine: {
                min: 8096, median: 8096, max: 8096, samples: [8096],
            },
            acceptedPasses: 4,
            rejectedGcPasses: 1,
            sink: 7,
        };

        const combined = AllocationMeasurement.combineProbeControls(single, double);

        expect(combined).toEqual({
            bytesPerLine: {
                min: 4096, median: 4096, max: 4096, samples: [4096],
            },
            acceptedPasses: 7,
            rejectedGcPasses: 3,
            sink: 12,
        });
    });

    it('rejects a zero observable sink', async () => {
        const environment = makeEnvironment([], []);

        await expect(AllocationMeasurement.measure({
            run: () => 0,
            lines: 1,
            passes: 1,
            ...environment,
        })).rejects.toThrow(/sink/i);
    });
});
