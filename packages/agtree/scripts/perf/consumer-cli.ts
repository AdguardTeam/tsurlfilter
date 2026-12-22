import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command, Option } from 'commander';

import { CliOptions } from '../shared/cli-options';
import { ReportMetadata } from '../shared/report-metadata';

import { PerformanceArtifacts, PerformanceUnavailableError } from './artifacts';
import type { ConsumerRunnerConfiguration, ConsumerRunResult } from './consumer-runner';
import { ConsumerScenario, ConsumerWorkload } from './consumer-scenarios';
import {
    DEFAULT_ROUNDS,
    MINIMUM_WARMUP_NS,
    MINIMUM_WARMUP_PASSES,
    NODE_CHUNK_TARGET_NS,
} from './measurement';
import { NodeProcessExecutor } from './node-process-transport';
import { ALLOCATION_NODE_FLAGS } from './node-runtime';
import { PipelineProcesses, type PipelineProcessTransport } from './pipeline-process';
import {
    InputPreparation,
    type PerformanceCell,
    PerformanceCellStatus,
    type PerformanceMethod,
    PerformanceReport,
    PerformanceStatistic,
    ProcessModel,
} from './report';
import { PerformanceResultWriter } from './result-io';
import { RuntimeKind } from './statistics';
import { PerformanceCommandStatus } from './status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WORKER_PATH = fileURLToPath(new URL('./consumer-worker.ts', import.meta.url));
const WORKER_TIMEOUT_MS = 900_000;

/**
 * Named measurement sizes.
 */
export enum ConsumerProfile {
    Small = 'small',
    Full = 'full',
}

/**
 * Sample sizes of one run.
 */
export interface ConsumerSampleOptions {
    /**
     * Maximum lines per input selection.
     */
    maxLines: number;

    /**
     * Fresh processes.
     */
    processes: number;

    /**
     * Timing rounds per process.
     */
    rounds: number;

    /**
     * Allocation and retention samples per process.
     */
    passes: number;
}

/**
 * Parsed consumer command options.
 */
export interface ConsumerCommandOptions extends ConsumerSampleOptions {
    /**
     * Artifact specifier.
     */
    head: string;

    /**
     * Profile that supplied the default sample sizes.
     */
    profile: ConsumerProfile;

    /**
     * Requested scenarios.
     */
    scenarios: ConsumerScenario[];
}

/**
 * Default sample sizes. Both profiles meet the minimum for a development claim.
 */
const PROFILES: Record<ConsumerProfile, ConsumerSampleOptions> = {
    [ConsumerProfile.Small]: {
        maxLines: 2000, processes: 5, rounds: DEFAULT_ROUNDS, passes: 3,
    },
    [ConsumerProfile.Full]: {
        maxLines: 20_000, processes: 9, rounds: DEFAULT_ROUNDS, passes: 5,
    },
};

/**
 * Consumer-scenario measurement command.
 */
export class ConsumerCli {
    /**
     * Parses command arguments without starting measurement.
     *
     * @param argv Arguments after perf:consumer.
     *
     * @returns Validated command options.
     */
    public static parseArgs(argv: string[]): ConsumerCommandOptions {
        const count = CliOptions.positiveInteger();
        const command = new Command()
            .option('--head <artifact>', 'Artifact specifier', 'dist')
            .addOption(new Option('--profile <profile>', 'Default sample sizes')
                .choices(Object.values(ConsumerProfile))
                .default(ConsumerProfile.Small))
            .option('--scenarios <names>', 'Scenarios', ConsumerCli.parseScenarios, Object.values(ConsumerScenario))
            .option('--max-lines <count>', 'Lines per input selection', count)
            .option('--processes <count>', 'Fresh processes', count)
            .option('--rounds <count>', 'Timing rounds per process', count)
            .option('--passes <count>', 'Memory samples per process', count);
        CliOptions.parse(command, argv);
        const options = command.opts<Omit<ConsumerCommandOptions, keyof ConsumerSampleOptions>
        & Partial<ConsumerSampleOptions>>();
        return { ...PROFILES[options.profile], ...options };
    }

    /**
     * Measures the scenarios and writes the shared report.
     *
     * @param argv Arguments after perf:consumer.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const options = ConsumerCli.parseArgs(argv);
            const artifact = PerformanceArtifacts.resolve(options.head, PACKAGE_ROOT);
            const before = loadavg();
            const measured = await ConsumerCli.aggregate(options, {
                run: (processIndex) => ConsumerCli.runWorker({
                    packageRoot: PACKAGE_ROOT,
                    distPath: artifact.entryPath,
                    scenarios: options.scenarios,
                    maxLines: options.maxLines,
                    rounds: options.rounds,
                    passes: options.passes,
                }, processIndex),
            });
            const after = loadavg();
            const method: PerformanceMethod = {
                statistic: PerformanceStatistic.ChunkMinimum,
                runtime: RuntimeKind.Node,
                processes: options.processes,
                rounds: options.rounds,
                warmupPasses: MINIMUM_WARMUP_PASSES,
                warmupMs: MINIMUM_WARMUP_NS / 1e6,
                chunkTargetMs: NODE_CHUNK_TARGET_NS / 1e6,
                mode: `consumer; max-lines=${options.maxLines}; allocation-passes=${options.passes}; `
                    + 'semi-space=1024MiB',
                parserReuse: true,
                inputPreparation: InputPreparation.OutsideTiming,
                processModel: ProcessModel.Sequential,
            };
            const metadata = ReportMetadata.collectNode({
                packageRoot: PACKAGE_ROOT,
                distPath: artifact.entryPath,
                refs: { current: artifact.revision },
                corpus: measured.corpus,
                method,
                commandLine: ['perf:consumer', ...argv],
                load: { before, after },
            });
            const result = PerformanceReport.create(metadata, measured.cells);
            const output = await PerformanceResultWriter.write(PACKAGE_ROOT, 'consumer', result);
            const failed = measured.cells.some((cell) => cell.status === PerformanceCellStatus.Invalid);
            process.stdout.write(`${JSON.stringify(result)}\n`);
            process.stderr.write(`${JSON.stringify({
                status: failed ? PerformanceCommandStatus.Failed : PerformanceCommandStatus.Ok,
                cells: ConsumerCli.countStatuses(measured.cells),
                ...output,
            })}\n`);
            return failed ? 1 : 0;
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
     * Combines fresh processes and keeps the row notes of the processes.
     *
     * A row that fails in any process is invalid. Its other samples are dropped,
     * because the shared aggregation would mix them with the zero placeholder.
     *
     * @param options Process and round counts.
     * @param transport Fresh-process execution adapter.
     *
     * @returns Aggregated cells and corpus metadata.
     */
    public static async aggregate(
        options: Pick<ConsumerCommandOptions, 'processes' | 'rounds'>,
        transport: PipelineProcessTransport,
    ): Promise<ConsumerRunResult> {
        const notes = new Map<string, string>();
        const failures = new Map<string, string[]>();
        const measured = await PipelineProcesses.aggregate({
            processes: options.processes,
            rounds: options.rounds,
            transport: {
                run: async (processIndex) => {
                    const result = await transport.run(processIndex);
                    for (const cell of result.cells) {
                        const key = ConsumerCli.key(cell);
                        if (cell.status === PerformanceCellStatus.Invalid) {
                            failures.set(key, [...failures.get(key) ?? [], cell.note]);
                        } else if (!notes.has(key)) {
                            notes.set(key, cell.note);
                        }
                    }
                    return result;
                },
            },
        });
        const cells = measured.cells.map((cell) => {
            const failed = failures.get(ConsumerCli.key(cell));
            return failed ? ConsumerCli.invalidCell(cell, failed, options.processes) : cell;
        });
        const share = ConsumerCli.selectorShare(cells);
        return {
            corpus: measured.corpus,
            cells: cells.map((cell) => {
                if (cell.status !== PerformanceCellStatus.Ok && cell.status !== PerformanceCellStatus.Partial) {
                    return cell;
                }
                const parts = [notes.get(ConsumerCli.key(cell))!, cell.note];
                if (share !== undefined && cell.workload === ConsumerWorkload.SelectorFacts) {
                    parts.splice(1, 0, share);
                }
                return { ...cell, note: parts.join('; ') };
            }),
        };
    }

    /**
     * Replaces a row that failed in at least one process.
     *
     * @param cell Aggregated cell.
     * @param reasons Failure of each failed process.
     * @param processes Number of processes.
     *
     * @returns Invalid cell without measured values.
     */
    private static invalidCell(cell: PerformanceCell, reasons: string[], processes: number): PerformanceCell {
        const {
            family, list, workload, impl, linesTotal, linesUsed,
        } = cell;
        return {
            family,
            list,
            workload,
            impl,
            linesTotal,
            linesUsed,
            nsPerLine: {
                min: 0, median: 0, max: 0, procMin: Array.from({ length: processes }, () => 0),
            },
            status: PerformanceCellStatus.Invalid,
            note: `failed in ${reasons.length}/${processes} processes: ${[...new Set(reasons)].join('; ')}`,
        };
    }

    /**
     * Calculates the selector-reader share of the record compile.
     *
     * @param cells Aggregated cells.
     *
     * @returns Share text, or undefined when a needed row was not measured.
     */
    private static selectorShare(cells: readonly PerformanceCell[]): string | undefined {
        const cost = (workload: ConsumerWorkload): number | undefined => {
            const cell = cells.find((item) => item.family === ConsumerScenario.Selectors
                && item.workload === workload);
            const isMeasured = cell?.status === PerformanceCellStatus.Ok
                || cell?.status === PerformanceCellStatus.Partial;
            return isMeasured ? cell.nsPerLine.median : undefined;
        };
        const facts = cost(ConsumerWorkload.SelectorFacts);
        const control = cost(ConsumerWorkload.CosmeticScan);
        const compile = cost(ConsumerWorkload.CosmeticCompile);
        if (facts === undefined || control === undefined || !compile) {
            return undefined;
        }
        return `${(((facts - control) / compile) * 100).toFixed(1)} % of Scenario D on the same rules`;
    }

    /**
     * Runs one measurement process with the allocation heap flags.
     *
     * @param configuration Runner configuration.
     * @param processIndex Zero-based process index.
     *
     * @returns Process cells and corpus metadata.
     */
    private static async runWorker(
        configuration: ConsumerRunnerConfiguration,
        processIndex: number,
    ): Promise<ConsumerRunResult> {
        const { stdout } = await NodeProcessExecutor.execute({
            cwd: configuration.packageRoot,
            args: [...ALLOCATION_NODE_FLAGS, '--import', 'tsx', WORKER_PATH, JSON.stringify(configuration)],
            timeoutMs: WORKER_TIMEOUT_MS,
            maxStdoutBytes: NodeProcessExecutor.maxStdoutBytes,
            maxStderrBytes: NodeProcessExecutor.maxStderrBytes,
            processIndex,
        });
        return JSON.parse(stdout) as ConsumerRunResult;
    }

    /**
     * Counts cells by status for the command summary.
     *
     * @param cells Aggregated cells.
     *
     * @returns Cell count per status.
     */
    private static countStatuses(cells: readonly PerformanceCell[]): Record<string, number> {
        const counts: Record<string, number> = {};
        for (const { status } of cells) {
            counts[status] = (counts[status] ?? 0) + 1;
        }
        return counts;
    }

    /**
     * Builds the identity of a row across processes.
     *
     * @param cell Result cell.
     *
     * @returns Row identity.
     */
    private static key(cell: PerformanceCell): string {
        return JSON.stringify([cell.family, cell.list, cell.workload]);
    }

    /**
     * Parses scenario letters or complete scenario names.
     *
     * @param value Comma-separated scenarios.
     *
     * @returns Unique scenarios.
     */
    private static parseScenarios(value: string): ConsumerScenario[] {
        const scenarios = value.split(',').map((item) => {
            const scenario = Object.values(ConsumerScenario).find((name) => name === item || name[0] === item);
            if (!scenario) {
                throw new Error(`Unsupported scenarios: ${value}`);
            }
            return scenario;
        });
        if (new Set(scenarios).size !== scenarios.length) {
            throw new Error(`Duplicate scenarios: ${value}`);
        }
        return scenarios;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await ConsumerCli.main(process.argv.slice(2));
}
