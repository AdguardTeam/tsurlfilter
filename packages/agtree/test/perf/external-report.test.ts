import { describe, expect, it } from 'vitest';

import {
    ComparisonLevel,
    ExternalObservationKind,
    ExternalPerformanceReport,
    ExternalUnit,
} from '../../scripts/perf/external-report';
import { PerformanceCellStatus } from '../../scripts/perf/report';
import type { ReportMetadata } from '../../scripts/shared/report-metadata';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';

const SHA256 = 'a'.repeat(64);

const metadata = (): ReportMetadata => ({
    agtreeRev: 'b'.repeat(40),
    dirty: false,
    distSha256: SHA256,
    staleSrc: false,
    refs: { head: 'test' },
    corpus: [{ name: 'ag-base', sha256: SHA256, lines: 2 }],
    runtime: {
        type: RuntimeKind.Node,
        version: 'v22.23.5',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'darwin', release: 'test', arch: 'arm64' },
    cpu: { model: 'Test CPU', cores: 8 },
    memGb: 16,
    load: { before: [1, 1, 1], after: [1, 1, 1] },
    method: {
        statistic: 'chunk-minimum',
        runtime: RuntimeKind.Node,
        processes: 5,
        rounds: 25,
        warmupPasses: 8,
        warmupMs: 300,
        chunkTargetMs: 0.4,
        mode: 'external',
        parserReuse: true,
        inputPreparation: 'outside-timing',
        processModel: 'sequential',
    },
    commandLine: ['node', 'external'],
    recordedAt: '2026-12-15T00:00:00.000Z',
    warnings: [],
});

describe('external performance report', () => {
    it('requires explicit null metrics and notes for unavailable cells', () => {
        const report = ExternalPerformanceReport.create(metadata(), [{
            family: 'all',
            list: 'ag-base',
            workload: 'engine-create-text',
            impl: 'head',
            linesTotal: 2,
            linesUsed: 0,
            nsPerLine: null,
            status: PerformanceCellStatus.Unavailable,
            note: 'The selected AGTree artifact does not expose CosmeticRuleParser',
        }]);

        expect(report.cells[0].nsPerLine).toBeNull();
        expect(ExternalPerformanceReport.markdown(report)).toContain('| unavailable |');
        expect(ExternalPerformanceReport.markdown(report)).not.toContain('| 0.000 | unavailable |');
        expect(() => ExternalPerformanceReport.parse({
            ...report,
            cells: [{ ...report.cells[0], nsPerLine: { min: 0, median: 0, procMin: [0] } }],
        })).toThrow();
    });

    it('validates absolute observation ranges and renders their units', () => {
        const report = ExternalPerformanceReport.create(metadata(), [{
            family: 'all',
            list: 'ag-base',
            workload: 'memory-held-after-drop',
            impl: 'head',
            linesTotal: 2,
            linesUsed: 2,
            nsPerLine: null,
            observation: {
                kind: ExternalObservationKind.HeldAfterDropBytes,
                unit: ExternalUnit.Bytes,
                min: 100,
                median: 120,
                max: 140,
                procMin: [100, 120, 140],
            },
            status: PerformanceCellStatus.Ok,
            note: 'heapUsed after dropping the engine and forcing GC',
        }]);

        expect(report.cells[0].observation?.unit).toBe(ExternalUnit.Bytes);
        expect(ExternalPerformanceReport.markdown(report)).toContain('120 bytes [100, 140]');
        expect(() => ExternalPerformanceReport.parse({
            ...report,
            cells: [{
                ...report.cells[0],
                observation: { ...report.cells[0].observation!, min: 200 },
            }],
        })).toThrow(/range|min|max/i);
    });

    it('keeps comparison level in cell identity and Markdown', () => {
        const report = ExternalPerformanceReport.create(metadata(), [{
            family: 'net.plain',
            list: 'ag-base',
            workload: 'parser-only',
            level: ComparisonLevel.ParserOnly,
            impl: 'agtree-ast',
            linesTotal: 2,
            linesUsed: 2,
            nsPerLine: { min: 10, median: 12, procMin: [10, 12, 14] },
            status: PerformanceCellStatus.Ok,
            note: 'measured',
        }]);

        expect(ExternalPerformanceReport.cellKey(report.cells[0])).toContain('L0');
        expect(ExternalPerformanceReport.markdown(report)).toContain('| L0 |');
    });
});
