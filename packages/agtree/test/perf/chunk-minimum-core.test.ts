/* eslint-disable import/extensions -- This probe imports the exact module loaded by the sandbox child. */

import { describe, expect, it } from 'vitest';

import { chunkSizeFor, sumChunkMinima } from '../../scripts/perf/chunk-minimum-core.mjs';
import { PerformanceStatistics } from '../../scripts/perf/statistics';

describe('shared chunk-minimum core', () => {
    it('has deterministic parity with the TypeScript performance statistic', () => {
        const samples = [
            [9, 3, 8],
            [4, 7, 6],
            [5, 2, 10],
        ];

        expect(sumChunkMinima(samples)).toBe(PerformanceStatistics.sumChunkMinima(samples));
        expect(sumChunkMinima(samples)).toBe(12);
    });

    it('uses the same chunk sizing inputs as the Node measurement core', () => {
        expect(chunkSizeFor(800_000, 100, 400_000)).toBe(50);
        expect(chunkSizeFor(1, 2, 400_000)).toBe(2);
        expect(chunkSizeFor(1, 100, 400_000)).toBe(100);
    });
});
