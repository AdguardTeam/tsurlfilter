import { describe, expect, it } from 'vitest';

import { AllocationMeasurement } from '../../scripts/perf/allocation';
import { AllocationLoopFactory } from '../../scripts/perf/allocation-loop';

describe('allocation and retention lifecycle', () => {
    it.each([1, 2])('drops the allocation output before %i retained sample(s)', async (passes) => {
        const parser = {
            parse: (line: string): { line: string } => ({ line }),
        };
        const loop = AllocationLoopFactory.create(parser as never, ['a', 'b'], true, {});
        loop.run();
        expect(loop.liveResultCount()).toBe(1);

        const result = await AllocationMeasurement.measureRetained({
            prepareRetention: loop.prepareRetention,
            retain: loop.retain!,
            drop: loop.drop,
            lines: 2,
            passes,
            heapUsed: () => loop.liveResultCount() * 100,
            collectGarbage: () => {},
            resetGcCount: () => {},
            gcCount: () => 0,
            settle: async () => {},
        });

        expect(result.retainedBytesPerLine).toEqual({
            min: 100,
            median: 100,
            max: 100,
            samples: Array.from({ length: passes }, () => 100),
        });
        expect(loop.liveResultCount()).toBe(0);
    });
});
