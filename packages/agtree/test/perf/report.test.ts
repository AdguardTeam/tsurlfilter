import { describe, expect, it } from 'vitest';

import {
    PERFORMANCE_RESULT_SCHEMA,
    type PerformanceCell,
    PerformanceCellStatus,
    PerformanceReport,
    type PerformanceResult,
} from '../../scripts/perf/report';
import { RuntimeKind } from '../../scripts/perf/statistics';
import type { ReportMetadata } from '../../scripts/shared/report-metadata';

const SHA256 = 'a'.repeat(64);

const makeMetadata = (): ReportMetadata => ({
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
): PerformanceCell => ({
    family: 'net.plain',
    list: 'ag-base',
    workload: 'parse',
    impl: 'head',
    linesTotal: 100,
    linesUsed: 90,
    nsPerLine: {
        min: Math.min(...procMin),
        median: procMin[0],
        procMin,
    },
    status,
    note: 'test fixture',
});

const makeReport = (
    procMin: number[],
    status: PerformanceCellStatus = PerformanceCellStatus.Ok,
): PerformanceResult => PerformanceReport.create(
    makeMetadata(),
    [makeCell(procMin, status)],
);

describe('performance report comparison', () => {
    it('compares paired process minima and renders Markdown', () => {
        const comparison = PerformanceReport.compare(
            makeReport([100, 110, 120, 130, 140]),
            makeReport([110, 115.5, 126, 136.5, 147]),
        );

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
        const unpaired = makeReport([1, 1]);

        expect(() => PerformanceReport.compare(supported, missing)).toThrow(/cell/i);
        expect(() => PerformanceReport.compare(supported, unpaired)).toThrow(/process samples/i);
    });

    it('preserves invalid and insufficient-process outcomes', () => {
        const valid = makeReport([1, 1, 1, 1, 1]);
        const invalid = makeReport([1, 1, 1, 1, 1], PerformanceCellStatus.Invalid);

        expect(PerformanceReport.compare(valid, invalid).rows[0].verdict).toBe('invalid');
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
