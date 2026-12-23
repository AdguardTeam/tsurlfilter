import {
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { ExternalPerformanceOutput } from '../../scripts/perf/external-output';
import {
    ExternalObservationKind,
    ExternalPerformanceReport,
    type ExternalPerformanceResult,
    ExternalUnit,
} from '../../scripts/perf/external-report';
import { PerformanceCellStatus } from '../../scripts/perf/report';
import type { ReportMetadata } from '../../scripts/shared/report-metadata';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';

const directories: string[] = [];
const sha256 = 'a'.repeat(64);

const metadata = (): ReportMetadata => ({
    agtreeRev: 'b'.repeat(40),
    dirty: false,
    distSha256: sha256,
    staleSrc: false,
    refs: {},
    corpus: [{ name: 'ag-base', sha256, lines: 1 }],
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
        processes: 1,
        rounds: 1,
        warmupPasses: 8,
        warmupMs: 300,
        chunkTargetMs: 0.4,
        mode: 'test',
        parserReuse: false,
        inputPreparation: 'outside-timing',
        processModel: 'sequential',
    },
    commandLine: ['node', 'test'],
    recordedAt: '2026-12-15T00:00:00.000Z',
    warnings: [],
});

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('atomic external report output', () => {
    const result = (): ExternalPerformanceResult => ExternalPerformanceReport.create(metadata(), [{
        family: 'all',
        list: 'ag-base',
        workload: 'memory-held-after-drop',
        impl: 'head',
        linesTotal: 1,
        linesUsed: 1,
        nsPerLine: null,
        observation: {
            kind: ExternalObservationKind.HeldAfterDropBytes,
            unit: ExternalUnit.Bytes,
            min: 1,
            median: 1,
            max: 1,
            procMin: [1],
        },
        status: PerformanceCellStatus.Ok,
        note: 'test',
    }]);

    it('publishes JSON and Markdown together in one per-run directory', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-external-output-'));
        directories.push(directory);

        const output = await ExternalPerformanceOutput.write(directory, 'downstream', result());

        expect(path.dirname(output.json)).toBe(path.dirname(output.markdown));
        expect(readdirSync(path.dirname(output.json)).sort()).toEqual(['report.json', 'report.md']);
        expect(JSON.parse(readFileSync(output.json, 'utf8')).schema).toBe('agtree-external-performance/1');
        expect(readFileSync(output.markdown, 'utf8')).toContain('Claims require');
        const runNames = readdirSync(path.join(directory, '.perf', 'results'));
        expect(runNames.some((name) => name.includes('partial'))).toBe(false);
        await expect(ExternalPerformanceOutput.write(directory, 'downstream', result())).rejects.toThrow(/exists/i);
    });

    it('does not collide with a stale partial directory', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-external-output-'));
        directories.push(directory);
        const report = result();
        const timestamp = report.meta.recordedAt.replaceAll(/[:.]/g, '-');
        const basename = `downstream-${timestamp}-${report.meta.distSha256.slice(0, 12)}`;
        const stale = path.join(directory, '.perf', 'results', `${basename}.partial`);
        mkdirSync(stale, { recursive: true });

        const output = await ExternalPerformanceOutput.write(directory, 'downstream', report);

        expect(readdirSync(path.dirname(output.json)).sort()).toEqual(['report.json', 'report.md']);
        expect(JSON.parse(readFileSync(output.json, 'utf8')).schema).toBe('agtree-external-performance/1');
    });
});
