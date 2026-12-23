import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { AllocCli } from '../../scripts/perf/alloc-cli';
import { AllocationMeasurement } from '../../scripts/perf/allocation';
import { BenchmarkFamily, BenchmarkList } from '../../scripts/perf/datasets';
import { PerformanceCellStatus } from '../../scripts/perf/report';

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

const reject = (): never => {
    throw new Error('Rejected');
};

/**
 * Parser of a built module that accepts no line.
 */
class RejectingParser {
    /**
     * Rejects the AST path.
     */
    public parse = reject;

    /**
     * Rejects the cursor path.
     */
    public parseStructural = reject;
}

describe('allocation command', () => {
    it.each([
        ['rejected', ['||example.com^', '||example.org^']],
        ['missing', []],
    ])('uses no line of a family when every line is %s', async (_name, lines) => {
        const cells = await AllocCli.measureFamily(
            { RuleParserPipeline: RejectingParser } as never,
            BenchmarkFamily.NetworkPlain,
            BenchmarkList.AdGuardBase,
            lines,
            1,
            makeEnvironment([], []),
        );

        expect(cells.map(({ workload }) => workload)).toEqual(['alloc-cursor', 'alloc-ast']);
        for (const cell of cells) {
            expect(cell).toMatchObject({
                linesTotal: lines.length,
                linesUsed: 0,
                status: PerformanceCellStatus.Unavailable,
            });
        }
    });
});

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

    it('keeps one-time sampling costs out of a single-pass measurement after the warm-up', async () => {
        const oneTimeSamples = 9;
        let reads = 0;
        let heap = 0;
        const environment = {
            ...makeEnvironment([], []),
            heapUsed: () => {
                reads += 1;
                const endsSample = reads % 2 === 0;
                heap += endsSample && reads <= oneTimeSamples * 2 ? 16_000 : 0;
                return heap;
            },
        };
        const allocate = (bytes: number) => () => {
            heap += bytes;
            return 1;
        };

        await AllocationMeasurement.warmUp(environment);
        const single = await AllocationMeasurement.measure({
            ...environment, run: allocate(4096), lines: 1, passes: 1,
        });
        const double = await AllocationMeasurement.measure({
            ...environment, run: allocate(8192), lines: 1, passes: 1,
        });

        expect(AllocationMeasurement.combineProbeControls(single, double).bytesPerLine.median).toBe(4096);
    });

    it('ignores a single outlier in the known-allocation probe when one pass is requested', async () => {
        const heapValues = [10_440, 4776, 4776, 4776, 4776, 8872, 8872, 8872, 8872, 8872]
            .flatMap((bytes) => [0, bytes]);

        const result = await AllocationMeasurement.measureProbe({
            single: () => 1,
            double: () => 1,
            passes: 1,
            ...makeEnvironment(heapValues, []),
        });

        expect(result.bytesPerLine.median).toBe(4096);
        expect(result.acceptedPasses).toBe(10);
    });

    it('explains a probe whose double-size control allocated less', async () => {
        const measure = (bytes: number) => AllocationMeasurement.measure({
            run: () => 1,
            lines: 1,
            passes: 1,
            ...makeEnvironment([0, bytes], []),
        });

        const single = await measure(9000);
        const double = await measure(5000);

        expect(() => AllocationMeasurement.combineProbeControls(single, double))
            .toThrow(/double-size control allocated 5000 B and the single-size control 9000 B/);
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
