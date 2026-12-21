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
import {
    PERFORMANCE_COMPARISON_SCHEMA,
    PERFORMANCE_RESULT_SCHEMA,
    type PerformanceCell,
    PerformanceCellStatus,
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

describe('performance report comparison', () => {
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
        comparison.rows[0].ratio.median = Number.POSITIVE_INFINITY;
        expect(() => PerformanceReport.markdown(comparison)).toThrow(/finite|positive/i);
    });

    it('refuses unsupported or different schemas', () => {
        const supported = makeReport([1, 1, 1, 1, 1]);
        const unsupported = structuredClone(supported);
        unsupported.schema = 'agtree-performance/0';

        expect(() => PerformanceReport.compare(supported, unsupported)).toThrow(/schema/i);
        expect(() => PerformanceReport.compare(unsupported, unsupported)).toThrow(/schema/i);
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

    it('refuses unavailable cells instead of comparing them as okay', () => {
        const report = makeReport([1, 1, 1, 1, 1], PerformanceCellStatus.Unavailable);

        expect(() => PerformanceReport.compare(report, report)).toThrow(/unavailable cell/i);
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
