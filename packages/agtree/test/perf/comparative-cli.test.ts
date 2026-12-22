import { describe, expect, it } from 'vitest';

import {
    ComparativeImplementation,
    type ComparativeProcessResult,
    type ComparativeTimingSample,
    ComparativeWorkload,
} from '../../scripts/perf/comparative';
import { ComparativeCli } from '../../scripts/perf/comparative-cli';
import { BenchmarkFamily, BenchmarkList } from '../../scripts/perf/datasets';
import { ComparisonLevel } from '../../scripts/perf/external-report';
import { PerformanceCellStatus } from '../../scripts/perf/report';
import { OperationStatus } from '../../scripts/shared/status';

const measured = (
    impl: ComparativeImplementation,
    level: ComparisonLevel,
): ComparativeTimingSample => ({
    family: BenchmarkFamily.NetworkPlain,
    list: BenchmarkList.AdGuardBase,
    workload: level === ComparisonLevel.ParserOnly
        ? ComparativeWorkload.ParserOnly
        : ComparativeWorkload.Extraction,
    level,
    impl,
    linesTotal: 2,
    linesUsed: 2,
    nsPerLine: 1,
    warmupPasses: 8,
    status: PerformanceCellStatus.Ok,
    note: 'synthetic measurement',
});

const javascriptResult = (uboAvailable: boolean, note = 'synthetic unavailable'): ComparativeProcessResult => ({
    kind: 'javascript',
    processIndex: 0,
    cells: [
        measured(ComparativeImplementation.AGTreeAst, ComparisonLevel.ParserOnly),
        measured(ComparativeImplementation.AGTreeAst, ComparisonLevel.Extraction),
        ...[ComparisonLevel.ParserOnly, ComparisonLevel.Extraction].map((level) => ({
            ...measured(ComparativeImplementation.Ubo, level),
            ...(uboAvailable ? {} : {
                linesUsed: 0,
                nsPerLine: null,
                warmupPasses: 0,
                status: PerformanceCellStatus.Unavailable,
                note,
            }),
        })),
    ],
});

describe('bench:comparative arguments', () => {
    it('uses frozen ag-base inputs and five alternating processes by default', () => {
        expect(ComparativeCli.parseArgs([])).toEqual({
            head: 'dist',
            list: BenchmarkList.AdGuardBase,
            families: [BenchmarkFamily.All, BenchmarkFamily.Comment, BenchmarkFamily.NetworkPlain],
            processes: 5,
            rounds: 25,
        });
    });

    it('accepts smoke limits and one frozen family', () => {
        expect(ComparativeCli.parseArgs([
            '--processes', '1',
            '--rounds', '1',
            '--families', 'net.plain',
            '--max-lines', '4',
        ])).toEqual({
            head: 'dist',
            list: BenchmarkList.AdGuardBase,
            families: [BenchmarkFamily.NetworkPlain],
            processes: 1,
            rounds: 1,
            maxLines: 4,
        });
    });

    it('defaults release runs to nine processes and warns about limited methods', () => {
        expect(ComparativeCli.parseArgs(['--release'])).toMatchObject({ release: true, processes: 9 });
        const warnings = ComparativeCli.measurementWarnings({
            head: 'dist',
            list: BenchmarkList.AdGuardBase,
            families: [BenchmarkFamily.NetworkPlain],
            processes: 6,
            rounds: 24,
            maxLines: 4,
            release: true,
        });

        expect(warnings.join('\n')).toMatch(/9 processes/);
        expect(warnings.join('\n')).toMatch(/25 rounds/);
        expect(warnings.join('\n')).toMatch(/max-lines|maxLines/);
    });

    it('derives uBO status from measured worker cells instead of preparation', () => {
        expect(ComparativeCli.referenceStatuses([javascriptResult(true)], false)).toMatchObject({
            ubo: OperationStatus.Passed,
            corelibs: OperationStatus.Skipped,
        });
        expect(ComparativeCli.referenceStatuses([javascriptResult(false)], false)).toMatchObject({
            ubo: OperationStatus.Failed,
        });
        expect(ComparativeCli.referenceStatuses([
            javascriptResult(false, 'infra-unavailable: sandbox unavailable'),
        ], false)).toMatchObject({
            ubo: OperationStatus.InfraUnavailable,
        });
        expect(ComparativeCli.referenceStatuses([javascriptResult(false)], false).warnings.join('\n')).toMatch(
            /uBO.*synthetic unavailable/i,
        );
    });

    it('warns when CoreLibs is configured without a network family', () => {
        const result = javascriptResult(true);
        for (const cell of result.cells) {
            cell.family = BenchmarkFamily.Comment;
        }

        const references = ComparativeCli.referenceStatuses([result], true);

        expect(references.corelibs).toBe(OperationStatus.Skipped);
        expect(references.warnings.join('\n')).toMatch(/CoreLibs.*network|CoreLibs.*net\.plain/i);
    });

    it.each([
        ['--families', 'unknown'],
        ['--families', 'all,all'],
        ['--processes', '4x'],
        ['--rounds', '0'],
    ])('refuses invalid arguments %s %s', (...args) => {
        expect(() => ComparativeCli.parseArgs(args)).toThrow();
    });
});
