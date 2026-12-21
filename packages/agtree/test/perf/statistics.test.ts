import { describe, expect, it } from 'vitest';

import { PerformanceStatistics, PerformanceVerdict, RuntimeKind } from '../../scripts/perf/statistics';

describe('performance statistics', () => {
    it('keeps the fastest round for each chunk', () => {
        const rounds = [
            [8, 3, 9],
            [7, 5, 6],
            [10, 4, 8],
        ];

        expect(PerformanceStatistics.chunkMinima(rounds)).toEqual([7, 3, 6]);
        expect(PerformanceStatistics.sumChunkMinima(rounds)).toBe(16);
        expect(Math.min(...rounds.map((round) => round.reduce((sum, value) => sum + value, 0)))).toBe(18);
    });

    it('rejects ragged and non-finite chunk samples', () => {
        expect(() => PerformanceStatistics.chunkMinima([[1, 2], [3]])).toThrow(/same chunk count/i);
        expect(() => PerformanceStatistics.chunkMinima([[1, Number.POSITIVE_INFINITY]])).toThrow(/finite/i);
        expect(() => PerformanceStatistics.chunkMinima([])).toThrow(/at least one round/i);
    });

    it('computes medians and ratio ranges without using means', () => {
        expect(PerformanceStatistics.median([3, 1, 2])).toBe(2);
        expect(PerformanceStatistics.median([4, 1, 3, 2])).toBe(2.5);
        expect(PerformanceStatistics.summarize([1.02, 0.98, 1, 0.96, 1.01])).toEqual({
            median: 1,
            min: 0.96,
            max: 1.02,
        });
    });

    it('accepts the Node validity boundary and rejects a wider range', () => {
        const valid = PerformanceStatistics.ratioVerdict([0.95, 1], {
            processes: 5,
            rounds: 25,
            runtime: RuntimeKind.Node,
        });
        const invalid = PerformanceStatistics.ratioVerdict([0.94, 1], {
            processes: 5,
            rounds: 25,
            runtime: RuntimeKind.Node,
        });

        expect(valid.valid).toBe(true);
        expect(valid.range).toBeCloseTo(0.05);
        expect(invalid).toMatchObject({ valid: false, verdict: PerformanceVerdict.Invalid });
    });

    it('claims a difference only beyond noise and outside 1.00', () => {
        const options = { processes: 5, rounds: 25, runtime: RuntimeKind.Node };
        const slower = PerformanceStatistics.ratioVerdict([1.04, 1.06, 1.08], options);
        const faster = PerformanceStatistics.ratioVerdict([0.9, 0.92, 0.94], options);
        const crossing = PerformanceStatistics.ratioVerdict([0.99, 1.02, 1.04], options);
        const small = PerformanceStatistics.ratioVerdict([1.01, 1.02, 1.03], options);

        expect(slower).toMatchObject({ verdict: PerformanceVerdict.Slower, reported: true });
        expect(faster).toMatchObject({ verdict: PerformanceVerdict.Faster, reported: false });
        expect(crossing.verdict).toBe(PerformanceVerdict.NoDifference);
        expect(small.verdict).toBe(PerformanceVerdict.NoDifference);
    });

    it('requires enough processes and flags only claimed merge-base regressions', () => {
        const insufficient = PerformanceStatistics.ratioVerdict([1.08, 1.1], {
            processes: 2,
            rounds: 25,
            runtime: RuntimeKind.Node,
            againstMergeBase: true,
        });
        const flagged = PerformanceStatistics.ratioVerdict([1.1, 1.11, 1.12], {
            processes: 5,
            rounds: 25,
            runtime: RuntimeKind.Node,
            againstMergeBase: true,
        });
        const unflagged = PerformanceStatistics.ratioVerdict([1.1, 1.11, 1.12], {
            processes: 5,
            rounds: 25,
            runtime: RuntimeKind.Node,
        });

        expect(insufficient).toMatchObject({ verdict: PerformanceVerdict.Inconclusive, flagged: false });
        expect(flagged).toMatchObject({ verdict: PerformanceVerdict.Slower, flagged: true, reported: true });
        expect(unflagged).toMatchObject({ verdict: PerformanceVerdict.Slower, flagged: false });
    });

    it.each([1, 24])('rejects claims and merge-base flags with five processes and %i rounds', (rounds) => {
        const result = PerformanceStatistics.ratioVerdict([0.7, 1.11, 1.43], {
            processes: 5,
            rounds,
            runtime: RuntimeKind.Node,
            againstMergeBase: true,
        });

        expect(result).toMatchObject({
            verdict: PerformanceVerdict.Inconclusive,
            valid: false,
            flagged: false,
        });
    });

    it('uses the wider browser validity range', () => {
        const result = PerformanceStatistics.ratioVerdict([0.94, 1], {
            processes: 5,
            rounds: 25,
            runtime: RuntimeKind.Browser,
        });

        expect(result.valid).toBe(true);
    });
});
