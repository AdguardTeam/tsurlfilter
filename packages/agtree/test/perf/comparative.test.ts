import { describe, expect, it } from 'vitest';

import {
    ComparativeBenchmark,
    ComparativeImplementation,
    ComparativeProcesses,
    type ComparativeProcessResult,
    type ComparativeTimingSample,
    ComparativeWorkload,
} from '../../scripts/perf/comparative';
import { ComparisonLevel } from '../../scripts/perf/external-report';
import { PerformanceCellStatus } from '../../scripts/perf/report';

const sample = (overrides: Partial<ComparativeTimingSample> = {}): ComparativeTimingSample => ({
    family: 'net.plain',
    list: 'ag-base',
    workload: ComparativeWorkload.ParserOnly,
    level: ComparisonLevel.ParserOnly,
    impl: ComparativeImplementation.AGTreeAst,
    linesTotal: 2,
    linesUsed: 2,
    nsPerLine: 10,
    warmupPasses: 8,
    status: PerformanceCellStatus.Ok,
    note: 'synthetic',
    ...overrides,
});

const result = (
    kind: ComparativeProcessResult['kind'],
    processIndex: number,
    cells: ComparativeTimingSample[],
): ComparativeProcessResult => ({ kind, processIndex, cells });

describe('comparative process scheduling', () => {
    it('alternates five JavaScript and native processes sequentially', async () => {
        const calls: Array<[string, number]> = [];
        let active = 0;
        let maximumActive = 0;
        const run = async (kind: ComparativeProcessResult['kind'], processIndex: number) => {
            calls.push([kind, processIndex]);
            active += 1;
            maximumActive = Math.max(maximumActive, active);
            await Promise.resolve();
            active -= 1;
            const impl = kind === 'native'
                ? ComparativeImplementation.CoreLibs
                : ComparativeImplementation.AGTreeAst;
            return result(kind, processIndex, [sample({ impl })]);
        };

        await ComparativeProcesses.run({
            processes: 5,
            javascript: { run: (index) => run('javascript', index) },
            native: { run: (index) => run('native', index) },
        });

        expect(calls).toEqual([
            ['javascript', 0], ['native', 0],
            ['javascript', 1], ['native', 1],
            ['javascript', 2], ['native', 2],
            ['javascript', 3], ['native', 3],
            ['javascript', 4], ['native', 4],
        ]);
        expect(maximumActive).toBe(1);
    });
});

describe('comparative aggregation', () => {
    it('refuses to create a ratio across comparison levels', () => {
        const javascript = result('javascript', 0, [sample()]);
        const ubo = sample({
            impl: ComparativeImplementation.Ubo,
            level: ComparisonLevel.Extraction,
            workload: ComparativeWorkload.Extraction,
            referenceImpl: ComparativeImplementation.AGTreeAst,
            referenceLevel: ComparisonLevel.ParserOnly,
        });

        expect(() => ComparativeBenchmark.aggregate([
            javascript,
            result('javascript', 0, [ubo]),
        ], 25)).toThrow(/level|mix|comparison/i);
    });

    it('keeps unavailable CoreLibs and infrastructure cells free of substitute zeroes', () => {
        const unavailable = ComparativeBenchmark.unavailable({
            family: 'all',
            list: 'ag-base',
            workload: ComparativeWorkload.ParserOnly,
            level: ComparisonLevel.ParserOnly,
            impl: ComparativeImplementation.CoreLibs,
            linesTotal: 100,
            status: PerformanceCellStatus.Unavailable,
            note: 'skipped: CoreLibs reference unavailable',
        });
        const infra = ComparativeBenchmark.unavailable({
            family: 'all',
            list: 'ag-base',
            workload: ComparativeWorkload.ParserOnly,
            level: ComparisonLevel.ParserOnly,
            impl: ComparativeImplementation.Ubo,
            linesTotal: 100,
            status: PerformanceCellStatus.Unavailable,
            note: 'infra-unavailable: cached uBO parser unavailable',
        });
        const reportCells = ComparativeBenchmark.aggregate([
            result('native', 0, [unavailable]),
            result('javascript', 0, [infra]),
        ], 25);

        expect(reportCells).toHaveLength(2);
        expect(reportCells.every((cell) => cell.nsPerLine === null)).toBe(true);
        expect(reportCells.every((cell) => cell.linesUsed === 0)).toBe(true);
        expect(reportCells[0].note).toContain('skipped:');
        expect(reportCells[1].note).toContain('infra-unavailable:');
    });

    it('pairs references only at the same level and process index', () => {
        const cells = ComparativeBenchmark.aggregate([
            result('javascript', 0, [sample({ nsPerLine: 10 })]),
            result('native', 0, [sample({
                impl: ComparativeImplementation.CoreLibs,
                nsPerLine: 20,
                referenceImpl: ComparativeImplementation.AGTreeAst,
                referenceLevel: ComparisonLevel.ParserOnly,
            })]),
        ], 25);
        const native = cells.find((cell) => cell.impl === ComparativeImplementation.CoreLibs);

        expect(native?.ratioTo).toMatchObject({ median: 2, min: 2, max: 2 });
        expect(native?.status).toBe(PerformanceCellStatus.Partial);
    });
});
