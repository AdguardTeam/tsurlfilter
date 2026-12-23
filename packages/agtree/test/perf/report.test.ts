import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { ZodError } from 'zod';

import { CompareCli } from '../../scripts/perf/compare-cli';
import { EXTERNAL_PERFORMANCE_RESULT_SCHEMA } from '../../scripts/perf/external-report';
import {
    PERFORMANCE_COMPARISON_SCHEMA,
    PERFORMANCE_RESULT_SCHEMA,
    type PerformanceCell,
    PerformanceCellStatus,
    type PerformanceComparison,
    PerformanceReport,
    type PerformanceResult,
    performanceResultSchema,
} from '../../scripts/perf/report';
import { PerformanceStatistics, RuntimeKind } from '../../scripts/perf/statistics';
import type { ReportMetadata } from '../../scripts/shared/report-metadata';

const SHA256 = 'a'.repeat(64);

const makeMetadata = (): ReportMetadata => ({
    measurementId: 'measurement-1',
    agtreeRev: 'b'.repeat(40),
    dirty: false,
    distSha256: SHA256,
    staleSrc: false,
    referenceDistSha256: SHA256,
    refs: { base: '5.0.1' },
    corpus: [{ name: 'ag-base', sha256: SHA256, lines: 100 }],
    runtime: {
        type: RuntimeKind.Node,
        version: 'v22.23.5',
        v8: '12.4.254.21',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'darwin', release: 'test', arch: 'arm64' },
    cpu: { model: 'Test CPU', cores: 8 },
    memGb: 16,
    load: { before: [1, 1, 1], after: [2, 2, 2] },
    method: {
        statistic: 'chunk-minimum',
        runtime: RuntimeKind.Node,
        processes: 5,
        rounds: 25,
        warmupPasses: 8,
        warmupMs: 300,
        chunkTargetMs: 0.4,
        mode: 'parse',
        parserReuse: true,
        inputPreparation: 'outside-timing',
        processModel: 'sequential',
    },
    commandLine: ['node', 'perf:ab'],
    recordedAt: '2026-12-15T00:00:00.000Z',
    warnings: [],
});

const makeCell = (
    procMin: number[],
    status: PerformanceCellStatus = PerformanceCellStatus.Ok,
    pairedRatios?: number[],
    impl = 'head',
): PerformanceCell => {
    const cell: PerformanceCell = {
        family: 'net.plain',
        list: 'ag-base',
        workload: 'parse',
        impl,
        linesTotal: 100,
        linesUsed: 90,
        nsPerLine: {
            min: Math.min(...procMin),
            median: PerformanceStatistics.median(procMin),
            procMin,
        },
        status,
        note: 'test fixture',
    };
    if (pairedRatios) {
        cell.ratioTo = {
            impl: 'base',
            ...PerformanceStatistics.summarize(pairedRatios),
            procRatios: pairedRatios,
        };
    }
    return cell;
};

const makeReport = (
    procMin: number[],
    status: PerformanceCellStatus = PerformanceCellStatus.Ok,
    pairedRatios?: number[],
): PerformanceResult => PerformanceReport.create(
    makeMetadata(),
    [makeCell(procMin, status, pairedRatios)],
);

const makePairedReport = (
    baseCosts: number[],
    headCosts: number[],
    ratios: number[],
): PerformanceResult => PerformanceReport.create(makeMetadata(), [
    makeCell(baseCosts, PerformanceCellStatus.Ok, undefined, 'base'),
    makeCell(headCosts, PerformanceCellStatus.Ok, ratios),
]);

const makeBaseOnlyReference = (report: PerformanceResult): PerformanceResult => PerformanceReport.create(
    report.meta,
    report.cells.filter((cell) => cell.impl === 'base'),
);

const makeAllocationReport = (): PerformanceResult => {
    const metadata = makeMetadata();
    metadata.method = {
        statistic: 'gc-free-heap-delta',
        runtime: RuntimeKind.Node,
        processes: 1,
        rounds: 5,
        warmupPasses: 8,
        warmupMs: 0,
        chunkTargetMs: null,
        mode: 'allocation',
        parserReuse: true,
        inputPreparation: 'outside-timing',
        processModel: 'sequential',
    };
    const cell = makeCell([0]);
    cell.workload = 'alloc-ast';
    cell.allocation = {
        bytesPerLine: {
            min: 100, median: 100, max: 100, samples: [100],
        },
        acceptedPasses: 5,
        rejectedGcPasses: 0,
    };
    return PerformanceReport.create(metadata, [cell]);
};

describe('performance result cells', () => {
    it.each([
        'parse',
        'family-matrix',
        'comparative',
        'downstream',
        'allocation',
        'cold',
        'pipeline',
    ])('accepts the known workload mode %s', (mode) => {
        const metadata = makeMetadata();
        metadata.method.mode = mode;

        expect(() => PerformanceReport.create(metadata, [makeCell([1, 1, 1, 1, 1])])).not.toThrow();
    });

    it('allows empty unavailable cells but requires measured lines otherwise', () => {
        const unavailable = makeCell([0], PerformanceCellStatus.Unavailable);
        unavailable.linesTotal = 0;
        unavailable.linesUsed = 0;
        expect(() => PerformanceReport.create(makeMetadata(), [unavailable])).not.toThrow();

        const measured = makeCell([0]);
        measured.linesUsed = 0;
        expect(() => PerformanceReport.create(makeMetadata(), [measured])).toThrow(/linesUsed/i);
    });
});

describe('performance report comparison', () => {
    it('compares family structural cells without ratios for unavailable references', () => {
        const unavailable = makeCell([0, 0, 0, 0, 0], PerformanceCellStatus.Unavailable, undefined, 'v4');
        unavailable.workload = 'structural';
        unavailable.linesUsed = 0;
        const current = makeCell([1, 1, 1, 1, 1], PerformanceCellStatus.Ok, undefined, 'current');
        current.workload = 'structural';
        const report = PerformanceReport.create(makeMetadata(), [unavailable, current]);

        const comparison = PerformanceReport.compare(report, report);
        const unavailableRow = comparison.rows.find((row) => row.impl === 'v4')!;

        expect(unavailableRow.verdict).toBe('unavailable');
        expect(unavailableRow.ratio).toBeNull();
        expect(unavailableRow.ratioSource).toBeNull();
        const serialized = JSON.parse(JSON.stringify(comparison)) as PerformanceComparison;
        expect(serialized.rows.find((row) => row.impl === 'v4')?.ratio).toBeNull();
        expect(serialized.rows.find((row) => row.impl === 'v4')?.ratioSource).toBeNull();
        expect(PerformanceReport.markdown(comparison)).toContain('unavailable');
        expect(PerformanceReport.markdownResult(report)).toContain('unavailable');
        expect(PerformanceReport.markdown(comparison)).not.toMatch(/v4[^\n]*0\.000/);
        expect(PerformanceReport.markdownResult(report)).not.toMatch(/v4[^\n]*0\.000/);
    });

    it.each([
        [PerformanceCellStatus.Invalid, 'invalid', 'invalid'],
        [PerformanceCellStatus.Partial, 'inconclusive', 'partial'],
    ])('omits ratio evidence and numeric zero costs for %s cells', (status, verdict, resultStatus) => {
        const report = makeReport([0, 0, 0, 0, 0], status);

        const comparison = PerformanceReport.compare(report, report);

        expect(comparison.rows[0].verdict).toBe(verdict);
        for (const [markdown, expectedStatus] of [
            [PerformanceReport.markdown(comparison), verdict],
            [PerformanceReport.markdownResult(report), resultStatus],
        ]) {
            const row = markdown.split('\n').find((line) => line.startsWith('| net.plain |'));
            expect(row).toContain(`| ${expectedStatus} |`);
            expect(row).not.toContain('0.000');
        }
        expect(comparison.rows[0].ratio).toBeNull();
        expect(comparison.rows[0].ratioSource).toBeNull();
    });

    it('compares paired process minima and renders Markdown', () => {
        const head = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        const comparison = PerformanceReport.compare(makeBaseOnlyReference(head), head);

        expect(comparison.schema).toBe(PERFORMANCE_COMPARISON_SCHEMA);
        expect(comparison.rows).toHaveLength(1);
        expect(comparison.rows[0]).toMatchObject({
            family: 'net.plain',
            impl: 'head',
            ratio: { median: 1.05, min: 1.05, max: 1.1 },
            verdict: 'slower',
            valid: true,
        });
        expect(PerformanceReport.markdown(comparison)).toContain('| net.plain | ag-base | parse | head |');
        expect(PerformanceReport.markdown(comparison)).toContain('1.050 [1.050, 1.100]');
    });

    it('falls back when absolute samples are reordered without their paired ratios', () => {
        const ratios = [1.1, 1.05, 1.05, 1.05, 1.05];
        const head = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            ratios,
        );
        const reference = makeBaseOnlyReference(head);
        head.cells[1].nsPerLine.procMin = [147, 136.5, 126, 115.5, 110];

        const comparison = PerformanceReport.compare(reference, head);

        expect(comparison.rows[0].ratioSource).toBe('absolute-unpaired');
        expect(comparison.rows[0].verdict).toBe('inconclusive');
    });

    it('binds self-comparison to the recorded base instead of comparing head with itself', () => {
        const report = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );

        const comparison = PerformanceReport.compare(report, report);

        expect(comparison.rows).toHaveLength(1);
        expect(comparison.rows[0]).toMatchObject({
            impl: 'head',
            referenceNsPerLine: 120,
            headNsPerLine: 126,
            ratioSource: 'same-process',
            verdict: 'slower',
        });
    });

    it('falls back for a forged measurement ID and modified reference evidence', () => {
        const head = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        const reference = makeBaseOnlyReference(head);
        reference.meta.measurementId = head.meta.measurementId;
        reference.cells[0].nsPerLine.procMin[0] = 200;
        reference.cells[0].nsPerLine = PerformanceStatistics.absolute(reference.cells[0].nsPerLine.procMin);

        const comparison = PerformanceReport.compare(reference, head);

        expect(comparison.rows[0].ratioSource).toBe('absolute-unpaired');
        expect(comparison.rows[0].verdict).toBe('inconclusive');
    });

    it('falls back when the reference artifact identity differs', () => {
        const head = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        const reference = makeBaseOnlyReference(head);
        reference.meta.referenceDistSha256 = 'c'.repeat(64);

        const comparison = PerformanceReport.compare(reference, head);

        expect(comparison.rows[0].ratioSource).toBe('absolute-unpaired');
    });

    it('falls back when a ratio targets another implementation', () => {
        const head = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        const reference = structuredClone(head);
        head.cells[1].ratioTo!.impl = 'another-impl';

        const comparison = PerformanceReport.compare(reference, head);

        expect(comparison.rows[0].ratioSource).toBe('absolute-unpaired');
    });

    it('refuses a base-only reference from another family', () => {
        const head = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        const reference = makeBaseOnlyReference(head);
        reference.cells[0].family = 'comment';

        expect(() => PerformanceReport.compare(reference, head)).toThrow(/missing cell/i);
    });

    it('falls back when a recorded head cost is modified', () => {
        const head = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        const reference = makeBaseOnlyReference(head);
        head.cells[1].nsPerLine.procMin[0] += 1;
        head.cells[1].nsPerLine = PerformanceStatistics.absolute(head.cells[1].nsPerLine.procMin);

        const comparison = PerformanceReport.compare(reference, head);

        expect(comparison.rows[0].ratioSource).toBe('absolute-unpaired');
    });

    it('uses absolute values without a claim for independent report processes', () => {
        const head = makeReport([110, 110, 110, 110, 110], PerformanceCellStatus.Ok, [1.1, 1.1, 1.1, 1.1, 1.1]);
        head.meta.measurementId = 'independent-measurement';
        const comparison = PerformanceReport.compare(
            makeReport([100, 100, 100, 100, 100]),
            head,
        );

        expect(comparison.rows[0]).toMatchObject({
            referenceNsPerLine: 100,
            headNsPerLine: 110,
            ratio: { median: 1.1, min: 1.1, max: 1.1 },
            verdict: 'inconclusive',
            valid: false,
            reported: false,
            flagged: false,
            ratioSource: 'absolute-unpaired',
        });
    });

    it('preserves and renders complete comparison reproducibility metadata', () => {
        const reference = makeReport([100, 100, 100, 100, 100]);
        const head = makeReport([110, 110, 110, 110, 110], PerformanceCellStatus.Ok, [1.1, 1.1, 1.1, 1.1, 1.1]);
        const headHash = 'd'.repeat(64);
        head.meta.distSha256 = headHash;
        head.meta.staleSrc = true;
        head.meta.warnings = ['stale fixture warning'];
        const commandLine = ['node', 'perf:compare', 'a.json', 'b.json'];
        const comparison = PerformanceReport.compare(reference, head, {
            commandLine,
            now: () => new Date('2026-12-15T02:00:00.000Z'),
        });

        expect(comparison.meta).toEqual({
            reference: reference.meta,
            head: head.meta,
            commandLine,
            recordedAt: '2026-12-15T02:00:00.000Z',
        });
        const markdown = PerformanceReport.markdown(comparison);
        const resultMarkdown = PerformanceReport.markdownResult(head);
        const commonMetadata = [
            SHA256,
            headHash,
            'ag-base',
            'chunk-minimum',
            'node perf:ab',
            'v22.23.5',
            'Test CPU',
            'darwin',
            '1, 1, 1',
            '2, 2, 2',
            '2026-12-15T00:00:00.000Z',
            'stale fixture warning',
            'Lines total',
            'Lines rejected',
            'Lines used',
        ];
        for (const expected of commonMetadata) {
            expect(markdown).toContain(expected);
            expect(resultMarkdown).toContain(expected);
        }
        expect(markdown).toContain('node perf:compare a.json b.json');
        expect(markdown).toContain('2026-12-15T02:00:00.000Z');
        expect(comparison.rows[0]).toMatchObject({ linesTotal: 100, linesRejected: 10, linesUsed: 90 });
    });

    it('refuses zero reference costs and non-finite Markdown ratios', () => {
        const zero = makeReport([0, 0, 0, 0, 0]);
        const positive = makeReport([1, 1, 1, 1, 1]);

        expect(zero.cells[0].nsPerLine.median).toBe(0);
        expect(() => PerformanceReport.compare(zero, positive)).toThrow(/positive reference cost/i);

        const comparison = PerformanceReport.compare(positive, makeReport([2, 2, 2, 2, 2]));
        comparison.rows[0].referenceNsPerLine = 0;
        comparison.rows[0].ratio!.median = Number.POSITIVE_INFINITY;
        expect(() => PerformanceReport.markdown(comparison)).toThrow(/finite|positive/i);
    });

    it('emits unavailable pipeline rows without calculating a zero-cost ratio', () => {
        const report = makeReport([0], PerformanceCellStatus.Unavailable);
        report.cells[0].workload = 'structural-from-stored-record';

        const comparison = PerformanceReport.compare(report, report);

        expect(comparison.rows[0]).toMatchObject({
            workload: 'structural-from-stored-record',
            referenceNsPerLine: null,
            headNsPerLine: null,
            ratio: null,
            ratioSource: null,
            verdict: 'unavailable',
            valid: false,
            reported: false,
            flagged: false,
        });
        expect(PerformanceReport.markdown(comparison)).toContain('unavailable');
    });

    it('marks allocation-only reports not comparable without timing ratios', () => {
        const report = makeAllocationReport();

        const comparison = PerformanceReport.compare(report, report);

        expect(comparison.rows[0]).toMatchObject({
            workload: 'alloc-ast',
            referenceNsPerLine: null,
            headNsPerLine: null,
            ratio: null,
            ratioSource: null,
            verdict: 'not-comparable',
            valid: false,
            reported: false,
            flagged: false,
        });
        expect(comparison.rows[0].note).toMatch(/allocation-only|no timing/i);
        expect(PerformanceReport.markdown(comparison)).toContain('not-comparable');
    });

    it('handles a forged zero-cost ratio on an unavailable cell before verification', () => {
        const report = makePairedReport([0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [1, 1, 1, 1, 1]);
        report.cells[1].status = PerformanceCellStatus.Unavailable;
        report.cells[0].workload = 'structural-from-stored-record';
        report.cells[1].workload = 'structural-from-stored-record';

        const comparison = PerformanceReport.compare(report, report);

        expect(comparison.rows).toHaveLength(1);
        expect(comparison.rows[0]).toMatchObject({
            verdict: 'unavailable',
            ratio: null,
            ratioSource: null,
        });
    });

    it('handles a forged zero-cost ratio on an allocation-only cell before verification', () => {
        const source = makeAllocationReport();
        const head = source.cells[0];
        const base = { ...head, impl: 'base' };
        head.ratioTo = {
            impl: 'base',
            median: 1,
            min: 1,
            max: 1,
            procRatios: [1],
        };
        const report = PerformanceReport.create(source.meta, [base, head]);

        const comparison = PerformanceReport.compare(report, report);

        expect(comparison.rows).toHaveLength(1);
        expect(comparison.rows[0]).toMatchObject({
            verdict: 'not-comparable',
            ratio: null,
            ratioSource: null,
        });
    });

    it('handles an unavailable zero-cost paired base before ratio verification', () => {
        const report = makePairedReport([0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [1, 1, 1, 1, 1]);
        report.cells[0].status = PerformanceCellStatus.Unavailable;

        const comparison = PerformanceReport.compare(report, report);

        expect(comparison.rows).toHaveLength(1);
        expect(comparison.rows[0]).toMatchObject({
            impl: 'head',
            verdict: 'unavailable',
            ratio: null,
            ratioSource: null,
        });
    });

    it('refuses unsupported or different schemas', () => {
        const supported = makeReport([1, 1, 1, 1, 1]);
        const unsupported = structuredClone(supported);
        unsupported.schema = 'agtree-performance/0';

        expect(() => PerformanceReport.compare(supported, unsupported)).toThrow(/schema/i);
        expect(() => PerformanceReport.compare(unsupported, unsupported)).toThrow(/schema/i);
        expect(() => PerformanceReport.compare(supported, {
            schema: EXTERNAL_PERFORMANCE_RESULT_SCHEMA,
            cells: [{ nsPerLine: null }],
        })).toThrow('Performance comparison refused: schema must be');
    });

    it('refuses different methods and corpus hashes', () => {
        const supported = makeReport([1, 1, 1, 1, 1]);
        const otherMethod = structuredClone(supported);
        otherMethod.meta.method.rounds = 10;
        const otherCorpus = structuredClone(supported);
        otherCorpus.meta.corpus[0].sha256 = 'c'.repeat(64);

        expect(() => PerformanceReport.compare(supported, otherMethod)).toThrow(/method/i);
        expect(() => PerformanceReport.compare(supported, otherCorpus)).toThrow(/corpus sha256/i);
    });

    it('refuses missing cells and unpaired process arrays', () => {
        const supported = makeReport([1, 1, 1, 1, 1]);
        const missing = structuredClone(supported);
        missing.cells[0].family = 'comment';
        const referenceOnly = structuredClone(supported);
        const extra = makeCell([2, 2, 2, 2, 2]);
        extra.family = 'comment';
        referenceOnly.cells.push(extra);
        const unpaired = makeReport([1, 1]);

        expect(() => PerformanceReport.compare(supported, missing)).toThrow(/cell/i);
        expect(() => PerformanceReport.compare(referenceOnly, supported)).toThrow(/missing cell/i);
        expect(() => PerformanceReport.compare(supported, unpaired)).toThrow(/process samples/i);
    });

    it('refuses cells whose reference and head line counts differ', () => {
        const reference = makeReport([1, 1, 1, 1, 1]);
        const head = structuredClone(reference);
        head.cells[0].linesUsed = 89;

        expect(() => PerformanceReport.compare(reference, head)).toThrow(/line counts differ/i);
    });

    it.each(['reference', 'head'])('keeps the other rows when a family is unavailable in the %s report', (side) => {
        const measured = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        for (const cell of structuredClone(measured.cells)) {
            cell.family = 'config-comment';
            measured.cells.push(cell);
        }
        const partial = structuredClone(measured);
        for (const cell of partial.cells.filter(({ family }) => family === 'config-comment')) {
            cell.linesUsed = 0;
            cell.nsPerLine = PerformanceStatistics.absolute([0]);
            cell.status = PerformanceCellStatus.Unavailable;
            cell.note = 'nothing was measured';
            delete cell.ratioTo;
        }

        const { rows } = side === 'reference'
            ? PerformanceReport.compare(partial, measured)
            : PerformanceReport.compare(measured, partial);

        expect(rows.find(({ family }) => family === 'net.plain')).toMatchObject({
            impl: 'head',
            verdict: 'slower',
            ratio: { median: 1.05 },
        });
        const unavailable = rows.filter(({ family }) => family === 'config-comment');
        expect(unavailable.map(({ impl }) => impl)).toContain('head');
        for (const row of unavailable) {
            expect(row).toMatchObject({ verdict: 'unavailable', ratio: null, note: 'nothing was measured' });
        }
    });

    it('refuses absolute fallback when base evidence covers different lines', () => {
        const headCell = makeCell(
            [110, 115.5, 126, 136.5, 147],
            PerformanceCellStatus.Ok,
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        const baseCell = makeCell([100, 110, 120, 130, 140], PerformanceCellStatus.Ok, undefined, 'base');
        baseCell.linesUsed = 10;
        const reference = PerformanceReport.create(makeMetadata(), [baseCell]);
        const head = PerformanceReport.create(makeMetadata(), [headCell]);

        expect(() => PerformanceReport.compare(reference, head)).toThrow(/line counts differ/i);
    });

    it('preserves unavailable cells instead of comparing them as okay', () => {
        const report = makeReport([1, 1, 1, 1, 1], PerformanceCellStatus.Unavailable);

        const comparison = PerformanceReport.compare(report, report);

        expect(comparison.rows[0]).toMatchObject({
            verdict: 'unavailable',
            ratio: null,
            ratioSource: null,
            valid: false,
        });
    });

    it('does not verify paired ratios when the recorded base status differs', () => {
        const head = makePairedReport(
            [100, 110, 120, 130, 140],
            [110, 115.5, 126, 136.5, 147],
            [1.1, 1.05, 1.05, 1.05, 1.05],
        );
        const reference = makeBaseOnlyReference(head);
        head.cells[0].status = PerformanceCellStatus.Invalid;

        const comparison = PerformanceReport.compare(reference, head);

        expect(comparison.rows[0]).toMatchObject({
            ratioSource: 'absolute-unpaired',
            verdict: 'inconclusive',
            valid: false,
        });
    });

    it('refuses cells whose nsPerLine summary differs from procMin', () => {
        const report = makeReport([110, 121, 132, 143, 154]);
        report.cells[0].nsPerLine.median = 1;

        expect(() => PerformanceReport.compare(report, report)).toThrow(/procMin/i);
    });

    it.each([
        ['empty', []],
        ['negative', [-1]],
        ['non-finite', [Infinity]],
    ])('reports invalid procMin samples (%s) as ZodError', (_label, procMin) => {
        const report = makeReport([1, 1, 1, 1, 1]);
        report.cells[0].nsPerLine.procMin = procMin;

        expect(() => performanceResultSchema.parse(report)).toThrow(ZodError);
        expect(() => performanceResultSchema.parse(report)).toThrow(/procMin/);
        expect(() => PerformanceReport.compare(report, report)).toThrow(ZodError);
        expect(() => PerformanceReport.compare(report, report)).toThrow(/procMin/);
        expect(() => PerformanceReport.compare(report, report))
            .not.toThrow(/Expected at least one sample|Expected finite, non-negative samples/);
    });

    it.each([
        ['empty', '[]'],
        ['negative', '[-1]'],
        ['non-finite', '[1e999]'],
    ])('refuses invalid procMin samples (%s) through perf:compare', async (_label, rawProcMin) => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-perf-compare-'));
        const referencePath = path.join(directory, 'reference.json');
        const headPath = path.join(directory, 'head.json');
        const validBody = JSON.stringify(makeReport([1, 1, 1, 1, 1]));
        const invalidBody = validBody.replace('"procMin":[1,1,1,1,1]', `"procMin":${rawProcMin}`);
        writeFileSync(referencePath, validBody);
        writeFileSync(headPath, invalidBody);
        const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        try {
            const exitCode = await CompareCli.main([referencePath, headPath]);
            const output = stderr.mock.calls.map(([chunk]) => String(chunk)).join('');
            const result = JSON.parse(output) as { status: string; error: string };

            expect(invalidBody).not.toBe(validBody);
            expect(exitCode).toBe(1);
            expect(result.status).toBe('refused');
            expect(result.error).toMatch(/procMin/);
            expect(result.error).not.toMatch(/Expected at least one sample|Expected finite, non-negative samples/);
        } finally {
            stderr.mockRestore();
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('preserves invalid and partial cell outcomes', () => {
        const valid = makeReport([1, 1, 1, 1, 1]);
        const invalid = makeReport([1, 1, 1, 1, 1], PerformanceCellStatus.Invalid);
        const partial = makeReport([1, 1, 1, 1, 1], PerformanceCellStatus.Partial);

        expect(PerformanceReport.compare(valid, invalid).rows[0].verdict).toBe('invalid');
        expect(PerformanceReport.compare(valid, partial).rows[0]).toMatchObject({
            verdict: 'inconclusive',
            flagged: false,
        });
    });

    it('compares a partial cell with fewer samples than processes without a ratio', () => {
        const valid = makeReport([1, 1, 1, 1, 1]);
        const partial = makeReport([1, 1, 1], PerformanceCellStatus.Partial);

        for (const comparison of [
            PerformanceReport.compare(valid, partial),
            PerformanceReport.compare(partial, valid),
        ]) {
            expect(comparison.rows[0]).toMatchObject({ verdict: 'inconclusive', ratio: null });
        }
        expect(() => PerformanceReport.compare(valid, makeReport([1, 1, 1]))).toThrow(/invalid process samples/i);
    });

    it('preserves allocation, GC, tokenized-character, and cold-process fields', () => {
        const metadata = makeMetadata();
        metadata.method = {
            statistic: 'cold-fresh-process',
            runtime: RuntimeKind.Node,
            processes: 2,
            rounds: 1,
            warmupPasses: 0,
            warmupMs: 0,
            chunkTargetMs: null,
            mode: 'cold',
            parserReuse: true,
            inputPreparation: 'outside-timing',
            processModel: 'sequential',
        };
        const cell = makeCell([100, 300]);
        cell.nsPerLine.max = 300;
        cell.allocation = {
            bytesPerLine: {
                min: 10, median: 12, max: 14, samples: [10, 12, 14],
            },
            retainedBytesPerLine: {
                min: 100, median: 120, max: 140, samples: [100, 120, 140],
            },
            acceptedPasses: 3,
            rejectedGcPasses: 1,
            expectedBytesPerLine: 4096,
            toleranceBytes: 7,
        };
        cell.gcCounts = {
            scavenge: {
                min: 0, median: 1, max: 2, samples: [0, 1, 2],
            },
        };
        cell.charactersTokenizedPerLine = 42;

        const report = PerformanceReport.create(metadata, [cell]);

        expect(report.cells[0]).toMatchObject({
            allocation: { acceptedPasses: 3, rejectedGcPasses: 1, toleranceBytes: 7 },
            gcCounts: { scavenge: { median: 1 } },
            charactersTokenizedPerLine: 42,
            nsPerLine: { max: 300 },
        });
        const markdown = PerformanceReport.markdownResult(report);
        expect(markdown).toContain('Tokenized chars/line');
        expect(markdown).toContain('ns/line max');
        expect(markdown).toContain('| 100.000 | 200.000 | 300.000 |');
        const withoutMaximum = PerformanceReport.create(metadata, [makeCell([100, 300])]);
        expect(PerformanceReport.markdownResult(withoutMaximum)).toContain('| 100.000 | 200.000 | unavailable |');
    });

    it('accepts the GC-free allocation method without timing fields', () => {
        const metadata = makeMetadata();
        metadata.method = {
            statistic: 'gc-free-heap-delta',
            runtime: RuntimeKind.Node,
            processes: 1,
            rounds: 5,
            warmupPasses: 8,
            warmupMs: 0,
            chunkTargetMs: null,
            mode: 'allocation',
            parserReuse: true,
            inputPreparation: 'outside-timing',
            processModel: 'sequential',
        };

        expect(() => PerformanceReport.create(metadata, [makeCell([0])])).not.toThrow();
    });

    it('redacts CoreLibs reference values when creating a report', () => {
        const metadata = makeMetadata();
        metadata.refs.corelibsRevision = 'private-revision';
        metadata.commandLine = ['node', '--corelibs-revision', 'private-revision'];

        const report = PerformanceReport.create(metadata, [makeCell([1, 1, 1, 1, 1])]);
        const serialized = JSON.stringify(report);

        expect(serialized).not.toContain('private-revision');
        expect(report.meta.refs.base).toBe('5.0.1');
        expect(report.schema).toBe(PERFORMANCE_RESULT_SCHEMA);
    });
});
