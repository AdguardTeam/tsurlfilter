import { randomUUID } from 'node:crypto';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command, Option } from 'commander';

import { CorpusAcquisition } from '../shared/acquisition';
import { CliOptions } from '../shared/cli-options';
import { ReportMetadata } from '../shared/report-metadata';
import { OperationStatus } from '../shared/status';

import { PerformanceArtifacts, PerformanceUnavailableError } from './artifacts';
import {
    ComparativeBenchmark,
    ComparativeImplementation,
    ComparativeProcesses,
    type ComparativeProcessResult,
    type ComparativeTimingSample,
    ComparativeWorkload,
} from './comparative';
import { ComparativePreparation } from './comparative-preparation';
import { NodeComparativeProcessTransport } from './comparative-transport';
import type { ComparativeInputDescriptor } from './comparative-worker';
import { BenchmarkFamily, BenchmarkList } from './datasets';
import { ExternalPerformanceOutput } from './external-output';
import { ComparisonLevel, type ExternalPerformanceCell, ExternalPerformanceReport } from './external-report';
import {
    DEFAULT_ROUNDS,
    MINIMUM_WARMUP_NS,
    MINIMUM_WARMUP_PASSES,
    NODE_CHUNK_TARGET_NS,
} from './measurement';
import {
    InputPreparation,
    PerformanceCellStatus,
    type PerformanceMethod,
    PerformanceStatistic,
    ProcessModel,
} from './report';
import { RuntimeKind } from './statistics';
import { PerformanceCommandStatus } from './status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_LOCK_PATH = path.join(PACKAGE_ROOT, 'test', 'differential', 'ubo-differential.lock.json');
const DEFAULT_PROCESSES = 5;
const RELEASE_PROCESSES = 9;
const LEVEL_WORKLOADS = [
    [ComparisonLevel.ParserOnly, ComparativeWorkload.ParserOnly],
    [ComparisonLevel.Extraction, ComparativeWorkload.Extraction],
    [ComparisonLevel.Validation, ComparativeWorkload.Validation],
    [ComparisonLevel.EndToEnd, ComparativeWorkload.EndToEnd],
] as const;

/**
 * Parsed bench:comparative options.
 */
export interface ComparativeCommandOptions {
    /**
     * Selected built AGTree dist directory or entry point.
     */
    head: string;

    /**
     * Frozen fixture list.
     */
    list: BenchmarkList.AdGuardBase;

    /**
     * Frozen rule families.
     */
    families: BenchmarkFamily[];

    /**
     * Processes per runtime.
     */
    processes: number;

    /**
     * Rotating rounds per process.
     */
    rounds: number;

    /**
     * Optional positive smoke input limit per family.
     */
    maxLines?: number;

    /**
     * Whether release-strength process defaults and warnings apply.
     */
    release?: boolean;
}

/**
 * Reference states derived from actual worker measurements.
 */
export interface ComparativeReferenceStatuses {
    /**
     * Sandboxed uBO outcome.
     */
    ubo: OperationStatus;

    /**
     * Optional native CoreLibs outcome.
     */
    corelibs: OperationStatus;

    /**
     * Preparation and measurement warnings from unavailable cells.
     */
    warnings: string[];
}

/**
 * Explicit AGTree, sandboxed uBO, and optional CoreLibs command.
 */
export class ComparativeCli {
    /**
     * Parses arguments without acquisition, sandbox execution, or timing.
     *
     * @param argv Arguments after bench:comparative.
     *
     * @returns Validated options.
     */
    public static parseArgs(argv: string[]): ComparativeCommandOptions {
        const command = new Command()
            .option('--head <artifact>', 'Built artifact', 'dist')
            .addOption(new Option('--list <name>', 'Fixture list')
                .choices([BenchmarkList.AdGuardBase])
                .default(BenchmarkList.AdGuardBase))
            .option('--families <names>', 'Rule families', ComparativeCli.parseFamilies, [
                BenchmarkFamily.All,
                BenchmarkFamily.Comment,
                BenchmarkFamily.NetworkPlain,
            ])
            .option('--processes <count>', 'Processes per runtime', CliOptions.positiveInteger())
            .option('--rounds <count>', 'Rounds per process', CliOptions.positiveInteger(), DEFAULT_ROUNDS)
            .option('--max-lines <count>', 'Smoke input limit per family', CliOptions.positiveInteger())
            .option('--release', 'Use release-strength defaults');
        CliOptions.parse(command, argv);
        const options = command.opts<Omit<ComparativeCommandOptions, 'processes'> & { processes?: number }>();
        return {
            ...options,
            processes: options.processes ?? (options.release ? RELEASE_PROCESSES : DEFAULT_PROCESSES),
        };
    }

    /**
     * Reports every method limit that prevents performance claims.
     *
     * @param options Parsed command options.
     *
     * @returns Human-readable report warnings.
     */
    public static measurementWarnings(options: ComparativeCommandOptions): string[] {
        const warnings: string[] = [];
        if (options.processes < DEFAULT_PROCESSES) {
            warnings.push(`Claims require at least ${DEFAULT_PROCESSES} processes; got ${options.processes}`);
        }
        if (options.release && options.processes < RELEASE_PROCESSES) {
            warnings.push(`Release claims require at least ${RELEASE_PROCESSES} processes; got ${options.processes}`);
        }
        if (options.rounds < DEFAULT_ROUNDS) {
            warnings.push(`Claims require at least ${DEFAULT_ROUNDS} rounds; got ${options.rounds}`);
        }
        if (options.maxLines !== undefined) {
            warnings.push(`Input limited by --max-lines=${options.maxLines}; results are smoke data only`);
        }
        return warnings;
    }

    /**
     * Derives reference states from measured cells in every required process.
     *
     * @param results Actual JavaScript and native process results.
     * @param corelibsConfigured Whether native processes were requested.
     *
     * @returns Reference statuses and measurement warnings.
     */
    public static referenceStatuses(
        results: readonly ComparativeProcessResult[],
        corelibsConfigured: boolean,
    ): ComparativeReferenceStatuses {
        const warnings: string[] = [];
        const javascript = results.filter((result) => result.kind === 'javascript');
        const uboFailures: string[] = [];
        let expectedUboCells = 0;
        for (const result of javascript) {
            const expected = ComparativeCli.expectedReferences(result.cells, ComparativeImplementation.AGTreeAst);
            expectedUboCells += expected.length;
            for (const target of expected) {
                const actual = ComparativeCli.findReference(result.cells, target, ComparativeImplementation.Ubo);
                if (actual?.nsPerLine === null || actual === undefined) {
                    const note = actual?.note ?? 'missing worker cell';
                    uboFailures.push(`uBO ${target.family}/${target.level} unavailable: ${note}`);
                }
            }
        }
        if (expectedUboCells === 0) {
            uboFailures.push('uBO reference unavailable: no measured AGTree L0/L1 reference cells');
        }
        let ubo = OperationStatus.Passed;
        if (uboFailures.length > 0) {
            ubo = uboFailures.some((warning) => warning.includes(OperationStatus.InfraUnavailable))
                ? OperationStatus.InfraUnavailable
                : OperationStatus.Failed;
            warnings.push(...uboFailures);
        }

        let corelibs = OperationStatus.Skipped;
        if (!corelibsConfigured) {
            warnings.push('CoreLibs reference skipped: CoreLibs reference unavailable');
        } else {
            const native = results.filter((result) => result.kind === 'native');
            const corelibsFailures: string[] = [];
            let expectedCoreLibsCells = 0;
            for (const result of native) {
                const paired = javascript.find((candidate) => candidate.processIndex === result.processIndex);
                const expected = ComparativeCli.expectedReferences(
                    paired?.cells ?? [],
                    ComparativeImplementation.AGTreeAst,
                ).filter((cell) => cell.family === BenchmarkFamily.NetworkPlain);
                expectedCoreLibsCells += expected.length;
                for (const target of expected) {
                    const actual = ComparativeCli.findReference(
                        result.cells,
                        target,
                        ComparativeImplementation.CoreLibs,
                    );
                    if (actual?.nsPerLine === null || actual === undefined) {
                        const note = actual?.note ?? 'missing worker cell';
                        corelibsFailures.push(`CoreLibs ${target.family}/${target.level} unavailable: ${note}`);
                    }
                }
            }
            if (expectedCoreLibsCells > 0) {
                corelibs = corelibsFailures.length > 0 ? OperationStatus.Failed : OperationStatus.Passed;
                warnings.push(...corelibsFailures);
            } else {
                warnings.push('CoreLibs reference skipped: configured without a net.plain family');
            }
        }
        return { ubo, corelibs, warnings };
    }

    /**
     * Runs comparative measurement and writes ignored reports.
     *
     * @param argv Arguments after bench:comparative.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const options = ComparativeCli.parseArgs(argv);
            const head = PerformanceArtifacts.resolve(options.head, PACKAGE_ROOT);
            const before = loadavg();
            const prepared = await ComparativePreparation.prepare({
                packageRoot: PACKAGE_ROOT,
                headEntryPath: head.entryPath,
                families: options.families,
                maxLines: options.maxLines,
                lockPath: DEFAULT_LOCK_PATH,
                cacheRoot: CorpusAcquisition.defaultCacheRoot(process.env),
                environment: process.env,
            });
            const transport = new NodeComparativeProcessTransport({
                packageRoot: PACKAGE_ROOT,
                headEntryPath: head.entryPath,
                inputs: prepared.inputs,
                lockPath: DEFAULT_LOCK_PATH,
                cacheRoot: CorpusAcquisition.defaultCacheRoot(process.env),
                rounds: options.rounds,
            });
            const results = await ComparativeProcesses.run({
                processes: options.processes,
                javascript: { run: (index) => transport.run('javascript', index) },
                native: prepared.corelibsConfigured
                    ? { run: (index) => transport.run('native', index) }
                    : undefined,
            });
            const cells = ComparativeBenchmark.aggregate(results, options.rounds);
            if (!prepared.corelibsConfigured) {
                cells.push(...prepared.inputs.flatMap(ComparativeCli.skippedCoreLibs));
            }
            const referenceStatuses = ComparativeCli.referenceStatuses(results, prepared.corelibsConfigured);
            const after = loadavg();
            const method: PerformanceMethod = {
                statistic: PerformanceStatistic.ChunkMinimum,
                runtime: RuntimeKind.Node,
                processes: options.processes,
                rounds: options.rounds,
                warmupPasses: MINIMUM_WARMUP_PASSES,
                warmupMs: MINIMUM_WARMUP_NS / 1e6,
                chunkTargetMs: NODE_CHUNK_TARGET_NS / 1e6,
                mode: 'comparative',
                parserReuse: true,
                inputPreparation: InputPreparation.OutsideTiming,
                processModel: ProcessModel.Sequential,
            };
            const metadata = ReportMetadata.collectNode({
                packageRoot: PACKAGE_ROOT,
                distPath: head.entryPath,
                refs: prepared.refs,
                corpus: prepared.corpus,
                method,
                commandLine: process.argv,
                load: { before, after },
            });
            metadata.measurementId = randomUUID();
            metadata.warnings.push(
                ...ComparativeCli.measurementWarnings(options),
                ...referenceStatuses.warnings,
            );
            const result = ExternalPerformanceReport.create(metadata, cells);
            const output = await ExternalPerformanceOutput.write(PACKAGE_ROOT, 'comparative', result);
            let status: OperationStatus | PerformanceCommandStatus = PerformanceCommandStatus.Ok;
            if (referenceStatuses.ubo === OperationStatus.InfraUnavailable) {
                status = OperationStatus.InfraUnavailable;
            } else if (referenceStatuses.ubo === OperationStatus.Failed
                || referenceStatuses.corelibs === OperationStatus.Failed) {
                status = OperationStatus.Failed;
            }
            process.stdout.write(`${JSON.stringify(result)}\n`);
            process.stderr.write(`${JSON.stringify({
                status,
                references: {
                    ubo: referenceStatuses.ubo,
                    corelibs: referenceStatuses.corelibs,
                },
                warnings: metadata.warnings,
                ...output,
            })}\n`);
            if (status === OperationStatus.InfraUnavailable) {
                return 2;
            }
            return status === OperationStatus.Failed ? 1 : 0;
        } catch (error) {
            const status = error instanceof PerformanceUnavailableError
                ? PerformanceCommandStatus.Unavailable
                : PerformanceCommandStatus.Failed;
            process.stderr.write(`${JSON.stringify({
                status,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return status === PerformanceCommandStatus.Unavailable ? 2 : 1;
        }
    }

    /**
     * Selects measured L0/L1 cells that require a same-level external reference.
     *
     * @param cells Cells from one process.
     * @param impl Reference-owning implementation.
     *
     * @returns Required comparison identities.
     */
    private static expectedReferences(
        cells: readonly ComparativeTimingSample[],
        impl: ComparativeImplementation,
    ): ComparativeTimingSample[] {
        return cells.filter((cell) => (
            cell.impl === impl
            && cell.nsPerLine !== null
            && (cell.level === ComparisonLevel.ParserOnly || cell.level === ComparisonLevel.Extraction)
        ));
    }

    /**
     * Finds the actual reference cell for one measured AGTree identity.
     *
     * @param cells Cells from one process.
     * @param target Measured AGTree identity.
     * @param impl Required external implementation.
     *
     * @returns Matching reference cell, if present.
     */
    private static findReference(
        cells: readonly ComparativeTimingSample[],
        target: ComparativeTimingSample,
        impl: ComparativeImplementation,
    ): ComparativeTimingSample | undefined {
        return cells.find((cell) => (
            cell.impl === impl
            && cell.family === target.family
            && cell.list === target.list
            && cell.workload === target.workload
            && cell.level === target.level
        ));
    }

    /**
     * Creates skipped or not-comparable CoreLibs cells without native processes.
     *
     * @param input Prepared family input.
     *
     * @returns Four explicit CoreLibs cells.
     */
    private static skippedCoreLibs(input: ComparativeInputDescriptor): ExternalPerformanceCell[] {
        const network = input.family === BenchmarkFamily.NetworkPlain;
        return LEVEL_WORKLOADS.map(([level, workload]) => ({
            family: input.family,
            list: input.list,
            workload,
            level,
            impl: ComparativeImplementation.CoreLibs,
            linesTotal: input.linesTotal,
            linesUsed: 0,
            nsPerLine: null,
            status: network ? PerformanceCellStatus.Unavailable : PerformanceCellStatus.NotComparable,
            note: network
                ? 'skipped: CoreLibs reference unavailable'
                : 'not-comparable: CoreLibs exposes only a separate network parse stage',
        }));
    }

    /**
     * Parses rule family names.
     *
     * @param value Comma-separated names.
     *
     * @returns Supported unique families.
     */
    private static parseFamilies(value: string): BenchmarkFamily[] {
        const families = value.split(',') as BenchmarkFamily[];
        const supported = [BenchmarkFamily.All, BenchmarkFamily.Comment, BenchmarkFamily.NetworkPlain];
        const unsupported = families.some((family) => !supported.includes(family));
        if (unsupported || new Set(families).size !== families.length) {
            throw new Error(`Unsupported or duplicate families: ${value}`);
        }
        return families;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await ComparativeCli.main(process.argv.slice(2));
}
