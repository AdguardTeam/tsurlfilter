import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    type BaselineBuildAdapter,
    BaselineBuilder,
    type BaselineGitAdapter,
    type BuiltRevision,
} from '../../scripts/perf/baseline-builder';
import { BaselineInputLoader } from '../../scripts/perf/baseline-input';
import { BaselineInputCli } from '../../scripts/perf/baseline-input-cli';
import { BaselineInputProducer } from '../../scripts/perf/baseline-input-producer';
import { BASELINE_RELEASE_WARNING, BaselineReleases } from '../../scripts/perf/baseline-release';
import {
    BaselineCellCategory,
    BaselineCellStatus,
    BaselineCommand,
    type BaselineEnvironmentMetadata,
    BaselineResults,
} from '../../scripts/perf/baseline-result';
import { type BaselineRuntimeReport, BaselineRuntimeResults } from '../../scripts/perf/baseline-runtime';
import { BaselineResultWriter } from '../../scripts/perf/baseline-writer';
import {
    InputPreparation,
    PERFORMANCE_RESULT_SCHEMA,
    PerformanceCellStatus,
    PerformanceStatistic,
    ProcessModel,
} from '../../scripts/perf/report';
import { RuntimeKind, STALE_SOURCE_WARNING } from '../../scripts/shared/report-metadata';

const COMMIT = 'a'.repeat(40);
const temporaryDirectories: string[] = [];

const makeGit = (): BaselineGitAdapter => ({
    resolveRevision: vi.fn(() => COMMIT),
    currentCommit: vi.fn(() => COMMIT),
    isDirty: vi.fn(() => false),
    describe: vi.fn(() => 'rewrite-start'),
    pruneWorktrees: vi.fn(),
    addWorktree: vi.fn((_packageRoot, worktreePath) => {
        const source = path.join(worktreePath, 'packages', 'agtree', 'src');
        mkdirSync(source, { recursive: true });
        writeFileSync(path.join(source, 'index.ts'), "export { RuleParserPipeline } from './filter-list/pipeline';\n");
    }),
    removeWorktree: vi.fn((_packageRoot, worktreePath) => {
        rmSync(worktreePath, { recursive: true, force: true });
    }),
    restoreGenerated: vi.fn(),
});

const builder: BaselineBuildAdapter = {
    build: (worktreePath: string): void => {
        const dist = path.join(worktreePath, 'packages', 'agtree', 'dist');
        mkdirSync(dist, { recursive: true });
        writeFileSync(path.join(dist, 'index.js'), 'export const value = 1;\n');
        writeFileSync(path.join(dist, 'other.js'), 'export const other = 2;\n');
    },
};

const makeBuilt = async (packageRoot: string): Promise<BuiltRevision> => (
    BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git: makeGit(), builder })
);

const environment = (): BaselineEnvironmentMetadata => ({
    runtime: {
        type: RuntimeKind.Node,
        version: 'v22.23.5',
        v8: 'test-v8',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'darwin', release: 'test-release', arch: 'arm64' },
    cpu: { model: 'Test CPU', cores: 8 },
    memGb: 16,
    load: { before: [1, 2, 3], after: [1, 2, 3] },
});

const makeReport = (built: Pick<BuiltRevision, 'distSha256'>): BaselineRuntimeReport => {
    const machine = environment();
    return {
        schema: PERFORMANCE_RESULT_SCHEMA,
        meta: {
            agtreeRev: 'HEAD',
            dirty: false,
            distSha256: built.distSha256,
            staleSrc: false,
            referenceDistSha256: built.distSha256,
            refs: { base: '4.2.1', head: 'HEAD' },
            corpus: [{ name: 'ag-base', sha256: 'b'.repeat(64), lines: 100 }],
            ...machine,
            method: {
                statistic: PerformanceStatistic.ChunkMinimum,
                runtime: RuntimeKind.Node,
                processes: 2,
                rounds: 25,
                warmupPasses: 8,
                warmupMs: 300,
                chunkTargetMs: 0.4,
                mode: 'parse',
                parserReuse: true,
                inputPreparation: InputPreparation.OutsideTiming,
                processModel: ProcessModel.Sequential,
            },
            commandLine: ['node', 'perf:ab'],
            recordedAt: '2026-12-15T01:02:03.000Z',
            warnings: [],
        },
        cells: [
            {
                family: 'net.plain',
                list: 'ag-base',
                workload: 'parse',
                impl: 'base',
                linesTotal: 100,
                linesUsed: 90,
                nsPerLine: { min: 10, median: 12, procMin: [10, 14] },
                status: PerformanceCellStatus.Ok,
                note: 'reference chunk-minimum',
            },
            {
                family: 'net.plain',
                list: 'ag-base',
                workload: 'parse',
                impl: 'head',
                linesTotal: 100,
                linesUsed: 90,
                nsPerLine: { min: 20, median: 20.5, procMin: [20, 21] },
                ratioTo: {
                    impl: 'base',
                    median: 1.75,
                    min: 1.5,
                    max: 2,
                    procRatios: [2, 1.5],
                },
                status: PerformanceCellStatus.Ok,
                note: 'synthetic measured row',
            },
        ],
    };
};

const makeConsumerReport = (built: BuiltRevision): BaselineRuntimeReport => {
    const report = makeReport(built);
    const cell = {
        ...report.cells[0], family: 'A-structural-access', impl: 'current', workload: 'scan-kind',
    };
    report.meta.refs = { current: COMMIT };
    report.cells = [
        {
            ...cell,
            nsPerLine: {
                min: 0, median: 0, max: 0, procMin: [0],
            },
            status: PerformanceCellStatus.Unavailable,
            note: 'missing public API: ./cursor FilterListScanner.open',
        },
        {
            ...cell,
            workload: 'scan-kind/callback-scan',
            allocation: {
                bytesPerLine: {
                    min: 100, median: 120, max: 140, samples: [100, 140],
                },
                retainedBytesPerLine: {
                    min: 0, median: 0, max: 0, samples: [0, 0],
                },
                acceptedPasses: 2,
                rejectedGcPasses: 0,
            },
        },
    ];
    return report;
};

const makePackageRoot = (): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-producer-'));
    temporaryDirectories.push(directory);
    return directory;
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('baseline runtime input production', () => {
    it('supports build, measured report, normalized input, and a real baseline row sequence', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit();
        const built = await makeBuilt(packageRoot);
        const reused = await BaselineBuilder.build(
            { packageRoot, revision: 'HEAD', reuseBuild: true },
            {
                git,
                builder: {
                    build: () => {
                        throw new Error('The measured sequence must reuse its build');
                    },
                },
            },
        );
        expect(reused.distSha256).toBe(built.distSha256);
        const reportPath = path.join(packageRoot, 'ab-report.json');
        const report = makeReport(built);
        report.meta.agtreeRev = 'different-caller-revision';
        writeFileSync(reportPath, JSON.stringify(report));

        git.resolveRevision = vi.fn((_root, revision) => {
            expect(revision).toBe('HEAD');
            return COMMIT;
        });
        const produced = await BaselineInputProducer.produce({
            packageRoot,
            command: BaselineCommand.Ab,
            reportPath,
        }, { git });
        const inputs = await BaselineInputLoader.load([produced.path]);
        const result = BaselineResults.create({
            build: reused,
            inputs,
            environment: environment(),
            label: 'rewrite-start',
            recordedAt: '2026-12-15T02:03:04.000Z',
        });
        const written = await BaselineResultWriter.write(packageRoot, result);
        const baseline = JSON.parse(readFileSync(written.path, 'utf8'));
        const runtimeCells = baseline.cells.filter((cell: { category: string }) => (
            cell.category === BaselineCellCategory.Runtime
        ));

        expect(produced.path).toBe(path.join(packageRoot, '.perf', 'inputs', `ab-${COMMIT}.json`));
        expect(runtimeCells).toHaveLength(2);
        const head = runtimeCells.find((cell: { impl: string }) => cell.impl === 'head');
        expect(head).toMatchObject({
            baselineImpl: 'base',
            ratio: {
                min: 1.5, median: 1.75, max: 2, samples: 2,
            },
            nsPerLine: {
                min: 20, median: 20.5, max: 21, samples: 2,
            },
            status: BaselineCellStatus.Ok,
        });
        expect(head).not.toHaveProperty('procMin');
        expect(baseline.meta.artifactHashes['ab:reference']).toBe(built.distSha256);
        expect(written.path).toBe(path.join(
            packageRoot,
            'test',
            'benchmarks',
            'baselines',
            'rewrite-start.json',
        ));
    });

    it('combines real A/B and cold report chains with bounded metadata', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const git = makeGit();
        const abReport = makeReport(built);
        abReport.meta.warnings = Array.from({ length: 15 }, (_, index) => `A/B warning ${index}`);
        const abReportPath = path.join(packageRoot, 'ab-report.json');
        writeFileSync(abReportPath, JSON.stringify(abReport));
        const coldReport = makeReport(built);
        coldReport.meta.refs = { current: 'HEAD' };
        coldReport.meta.recordedAt = '2026-12-15T01:03:03.000Z';
        coldReport.meta.method = {
            ...coldReport.meta.method,
            statistic: PerformanceStatistic.ColdFreshProcess,
            rounds: 1,
            warmupPasses: 0,
            warmupMs: 0,
            chunkTargetMs: null,
        };
        coldReport.meta.warnings = Array.from({ length: 15 }, (_, index) => `Cold warning ${index}`);
        Reflect.deleteProperty(coldReport.meta, 'referenceDistSha256');
        coldReport.cells = [{
            ...coldReport.cells[0],
            family: 'all',
            workload: 'first-1k',
            impl: 'current',
            note: 'cold fresh process',
        }];
        const coldReportPath = path.join(packageRoot, 'cold-report.json');
        writeFileSync(coldReportPath, JSON.stringify(coldReport));

        const ab = await BaselineInputProducer.produce({
            packageRoot,
            command: BaselineCommand.Ab,
            reportPath: abReportPath,
        }, { git });
        const cold = await BaselineInputProducer.produce({
            packageRoot,
            command: BaselineCommand.Cold,
            reportPath: coldReportPath,
        }, { git });
        const inputs = await BaselineInputLoader.load([ab.path, cold.path]);
        const result = BaselineResults.create({
            build: built,
            inputs,
            environment: environment(),
            label: 'multi-input',
            recordedAt: '2026-12-15T02:03:04.000Z',
        });
        const written = await BaselineResultWriter.write(packageRoot, result);
        const baseline = JSON.parse(readFileSync(written.path, 'utf8'));

        expect(baseline.cells.filter((cell: { category: string }) => (
            cell.category === BaselineCellCategory.Runtime
        ))).toHaveLength(2);
        expect(baseline.cells.filter((cell: { category: string }) => (
            cell.category === BaselineCellCategory.Cold
        ))).toHaveLength(1);
        expect(baseline.meta.warnings).toHaveLength(16);
        expect(baseline.meta.refs.current).toBe(COMMIT);
        expect(baseline.meta.sources).toEqual([
            { command: BaselineCommand.Ab, revision: 'HEAD', recordedAt: abReport.meta.recordedAt },
            { command: BaselineCommand.Cold, revision: 'HEAD', recordedAt: coldReport.meta.recordedAt },
        ]);
    });

    it('converts allocation and retained samples without fake zero timing cells', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const report = makeReport(built);
        report.meta.method = {
            ...report.meta.method,
            statistic: PerformanceStatistic.GcFreeHeapDelta,
            warmupMs: 0,
            chunkTargetMs: null,
        };
        report.cells = [{
            family: 'net.plain',
            list: 'ag-base',
            workload: 'alloc-ast',
            impl: 'current',
            linesTotal: 100,
            linesUsed: 90,
            nsPerLine: { min: 0, median: 0, procMin: [0, 0] },
            allocation: {
                bytesPerLine: {
                    min: 100, median: 120, max: 140, samples: [100, 120, 140],
                },
                retainedBytesPerLine: {
                    min: 200, median: 220, max: 240, samples: [200, 220, 240],
                },
                acceptedPasses: 3,
                rejectedGcPasses: 0,
            },
            status: PerformanceCellStatus.Ok,
            note: 'allocation only',
        }];

        const input = await BaselineRuntimeResults.fromReport(report, {
            packageRoot,
            command: BaselineCommand.Alloc,
            git: makeGit(),
        });

        expect(input.cells).toHaveLength(2);
        expect(input.cells.every((cell) => cell.nsPerLine === null)).toBe(true);
        expect(input.cells[0]).toMatchObject({
            category: BaselineCellCategory.Allocation,
            bytesPerLine: {
                min: 100, median: 120, max: 140, samples: 3,
            },
        });
        expect(input.cells[1]).toMatchObject({
            category: BaselineCellCategory.Retained,
            retainedBytesPerLine: {
                min: 200, median: 220, max: 240, samples: 3,
            },
        });
    });

    it('rejects unpaired ratios, artifact mismatches, and confidential report text', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const unpaired = makeReport(built);
        Reflect.deleteProperty(unpaired.cells[1].ratioTo!, 'procRatios');
        expect(() => BaselineRuntimeResults.fromReport(unpaired, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        })).toThrow(/ratio|process|sample/i);

        const inconsistentSamples = makeReport(built);
        inconsistentSamples.cells[0].nsPerLine = { min: 12, median: 12, procMin: [12] };
        expect(() => BaselineRuntimeResults.fromReport(inconsistentSamples, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        })).toThrow(/process|sample/i);

        const mismatch = makeReport(built);
        mismatch.meta.distSha256 = '0'.repeat(64);
        expect(() => BaselineRuntimeResults.fromReport(mismatch, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        })).toThrow(/artifact|sha256|dist/i);

        const confidential = makeReport(built);
        confidential.cells[0].note = 'CoreLibs internal output';
        expect(() => BaselineRuntimeResults.fromReport(confidential, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        })).toThrow(/corelibs|text/i);
    });

    it('rejects absolute and ratio ranges that disagree with their samples', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const badMedian = makeReport(built);
        badMedian.cells[0].nsPerLine.median = 13;
        expect(() => BaselineRuntimeResults.fromReport(badMedian, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        })).toThrow(/median|range|sample/i);

        const badMaximum = makeReport(built);
        badMaximum.cells[0].nsPerLine.max = 15;
        expect(() => BaselineRuntimeResults.fromReport(badMaximum, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        })).toThrow(/maximum|max|range|sample/i);

        const badRatio = makeReport(built);
        badRatio.cells[1].ratioTo!.min = 1.4;
        expect(() => BaselineRuntimeResults.fromReport(badRatio, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        })).toThrow(/ratio|range|sample/i);
    });

    it.each([BaselineCommand.Ab, BaselineCommand.Cold])(
        'does not emit a retained companion for %s reports',
        async (command) => {
            const packageRoot = makePackageRoot();
            const built = await makeBuilt(packageRoot);
            const report = makeReport(built);
            report.cells = [report.cells[0]];
            report.cells[0].allocation = {
                bytesPerLine: {
                    min: 100, median: 120, max: 140, samples: [100, 120, 140],
                },
                retainedBytesPerLine: {
                    min: 200, median: 220, max: 240, samples: [200, 220, 240],
                },
                acceptedPasses: 3,
                rejectedGcPasses: 0,
            };

            const input = BaselineRuntimeResults.fromReport(report, {
                packageRoot,
                command,
                git: makeGit(),
            });

            expect(input.cells).toHaveLength(1);
            expect(input.cells[0].retainedBytesPerLine).toBeNull();
        },
    );

    it('keeps consumer costs, retention, and unavailable rows without zeros', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const input = BaselineRuntimeResults.fromReport(makeConsumerReport(built), {
            packageRoot,
            command: BaselineCommand.Consumer,
            git: makeGit(),
        });
        const result = BaselineResults.create({
            build: built,
            inputs: [input],
            environment: environment(),
            label: 'rewrite-start',
            recordedAt: '2026-12-15T02:03:04.000Z',
        });
        const cells = result.cells.filter((cell) => cell.family === 'A-structural-access');

        expect(cells.map(({ category, workload, status }) => [category, workload, status])).toEqual([
            [BaselineCellCategory.Consumer, 'scan-kind', BaselineCellStatus.Unavailable],
            [BaselineCellCategory.Consumer, 'scan-kind/callback-scan', BaselineCellStatus.Ok],
            [BaselineCellCategory.Retained, 'scan-kind/callback-scan', BaselineCellStatus.Ok],
        ]);
        expect(cells[0]).toMatchObject({
            nsPerLine: null,
            bytesPerLine: null,
            retainedBytesPerLine: null,
            linesUsed: 90,
            note: 'missing public API: ./cursor FilterListScanner.open',
        });
        expect(cells[1]).toMatchObject({ nsPerLine: { min: 10, median: 12 }, bytesPerLine: { median: 120 } });
        // Retention below the heap noise is a measured zero, not a placeholder.
        expect(cells[2]).toMatchObject({ nsPerLine: null, retainedBytesPerLine: { min: 0, median: 0, samples: 2 } });
    });

    it('rejects a consumer row that failed to produce a cost', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const report = makeConsumerReport(built);
        report.cells[1] = {
            ...report.cells[1],
            allocation: undefined,
            nsPerLine: {
                min: 0, median: 0, max: 0, procMin: [0, 0],
            },
            status: PerformanceCellStatus.Invalid,
            note: 'failed in 1/2 processes: not implemented',
        };

        expect(() => BaselineRuntimeResults.fromReport(report, {
            packageRoot,
            command: BaselineCommand.Consumer,
            git: makeGit(),
        })).toThrow(/scan-kind\/callback-scan has no measured cost/);
    });

    it('accepts a report of an installed release and names its source', async () => {
        const packageRoot = fileURLToPath(new URL('../../', import.meta.url));
        const git = makeGit();
        const release = BaselineReleases.resolve('5.0.1', packageRoot, { git })!;
        const report = makeReport({ distSha256: release.distSha256 });
        report.meta.refs = { base: '4.2.1', head: '5.0.1' };
        report.meta.warnings = [STALE_SOURCE_WARNING];
        const options = { packageRoot, command: BaselineCommand.Ab, git };

        const input = BaselineRuntimeResults.fromReport(report, options);

        expect(input).toMatchObject({ ...release, warnings: [BASELINE_RELEASE_WARNING] });

        report.meta.distSha256 = '0'.repeat(64);
        expect(() => BaselineRuntimeResults.fromReport(report, options)).toThrow(/installed release/);
    });

    it('reports a missing verified build without leaking filesystem errors', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const report = makeReport(built);
        rmSync(path.join(packageRoot, '.perf'), { recursive: true, force: true });
        let failure: unknown;

        try {
            BaselineRuntimeResults.fromReport(report, {
                packageRoot,
                command: BaselineCommand.Ab,
                git: makeGit(),
            });
        } catch (error) {
            failure = error;
        }

        expect(failure).toBeInstanceOf(Error);
        const { message } = failure as Error;
        expect(message).toMatch(/no verified.*perf:baseline HEAD/i);
        expect(message).not.toContain('ENOENT');
        expect(message).not.toContain(packageRoot);
    });

    it('sanitizes and bounds legitimate report notes and warnings', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const report = makeReport(built);
        report.meta.warnings = Array.from({ length: 20 }, (_, index) => (
            index === 0 ? `Long warning ${'x'.repeat(300)}` : `Warning ${index}\n||example.com^`
        ));
        report.cells[0].note = 'First line\n- ||example.com^##banner';

        const input = BaselineRuntimeResults.fromReport(report, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        });

        expect(input.warnings).toHaveLength(16);
        expect(input.warnings.some((warning) => /omitted 5/i.test(warning))).toBe(true);
        for (const warning of input.warnings) {
            expect(warning.length).toBeLessThanOrEqual(240);
            expect(warning).not.toMatch(/\r|\n|\|\||##/);
        }
        expect(input.cells[0].note).not.toMatch(/\r|\n|\|\||##/);
    });

    it('rejects a measured cell without used lines', async () => {
        const packageRoot = makePackageRoot();
        const report = makeReport(await makeBuilt(packageRoot));
        report.cells[0].linesUsed = 0;

        expect(() => BaselineRuntimeResults.fromReport(report, {
            packageRoot,
            command: BaselineCommand.Ab,
            git: makeGit(),
        })).toThrow(/linesUsed must be positive/);
    });

    it('names the stale input lock and recovery command', async () => {
        const packageRoot = makePackageRoot();
        const built = await makeBuilt(packageRoot);
        const reportPath = path.join(packageRoot, 'ab-report.json');
        writeFileSync(reportPath, JSON.stringify(makeReport(built)));
        const inputDirectory = path.join(packageRoot, '.perf', 'inputs');
        mkdirSync(inputDirectory, { recursive: true });
        const lockPath = path.join(inputDirectory, `.ab-${COMMIT}.lock`);
        writeFileSync(lockPath, 'stale\n');

        await expect(BaselineInputProducer.produce({
            packageRoot,
            command: BaselineCommand.Ab,
            reportPath,
        }, { git: makeGit() })).rejects.toThrow(lockPath);
        await expect(BaselineInputProducer.produce({
            packageRoot,
            command: BaselineCommand.Ab,
            reportPath,
        }, { git: makeGit() })).rejects.toThrow(/--cleanup/);
    });

    it('parses command selection, force, and help', () => {
        expect(BaselineInputCli.parseArgs(['report.json', '--command', 'ab', '--force'])).toEqual({
            reportPath: 'report.json',
            command: BaselineCommand.Ab,
            force: true,
            help: false,
        });
        expect(BaselineInputCli.parseArgs(['--help'])).toMatchObject({ help: true });
        expect(() => BaselineInputCli.parseArgs(['report.json', '--command', 'unknown']))
            .toThrow(/command/i);
        expect(() => BaselineInputCli.parseArgs(['report.json', '--command', BaselineCommand.Downstream]))
            .toThrow(/Allowed choices are/);
        expect(() => BaselineInputCli.parseArgs(['report.json'])).toThrow(/--command are required/);
        expect(() => BaselineInputCli.parseArgs(['--command', 'ab'])).toThrow(/One report path/);
    });
});
