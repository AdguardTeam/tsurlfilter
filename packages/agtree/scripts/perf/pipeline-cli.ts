import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';

import { CliOptions } from '../shared/cli-options';
import { ReportMetadata } from '../shared/report-metadata';

import { PerformanceArtifacts } from './artifacts';
import { PerformanceCommandFailure } from './command-failure';
import {
    DEFAULT_ROUNDS,
    MINIMUM_WARMUP_NS,
    MINIMUM_WARMUP_PASSES,
    NODE_CHUNK_TARGET_NS,
} from './measurement';
import { PipelineProcesses } from './pipeline-process';
import { NodePipelineProcessTransport } from './pipeline-process-transport';
import {
    InputPreparation,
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
const DEFAULT_MAX_LINES = 10_000;
const DEFAULT_PROCESSES = 5;
const DEFAULT_CHUNK_SIZE = 256;
const DEFAULT_ALLOCATION_PASSES = 3;
const DEFAULT_GC_PASSES = 5;

/**
 * Parsed pipeline command options.
 */
export interface PipelineCommandOptions {
    /**
     * Dist path or Git revision with a verified build.
     */
    head: string;

    /**
     * Maximum selected fixture lines.
     */
    maxLines: number;

    /**
     * Independent fresh processes per measurement.
     */
    processes: number;

    /**
     * Rotating timing rounds.
     */
    rounds: number;

    /**
     * Fixed prepared lines per chunk.
     */
    chunkSize: number;

    /**
     * Required GC-free allocation samples per layer.
     */
    allocationPasses: number;

    /**
     * GC observation passes per layer.
     */
    gcPasses: number;
}

/**
 * Per-layer built-artifact pipeline command.
 */
export class PipelineCli {
    /**
     * Parses pipeline arguments without starting measurement.
     *
     * @param argv Arguments after perf:pipeline.
     *
     * @returns Validated command options.
     */
    public static parseArgs(argv: string[]): PipelineCommandOptions {
        const count = CliOptions.positiveInteger();
        const command = new Command()
            .option('--head <artifact>', 'Dist path or Git revision', 'dist')
            .option('--max-lines <count>', 'Selected fixture lines', count, DEFAULT_MAX_LINES)
            .option('--processes <count>', 'Independent processes', count, DEFAULT_PROCESSES)
            .option('--rounds <count>', 'Rotating timing rounds', count, DEFAULT_ROUNDS)
            .option('--chunk-size <count>', 'Lines per chunk', count, DEFAULT_CHUNK_SIZE)
            .option('--allocation-passes <count>', 'Allocation samples', count, DEFAULT_ALLOCATION_PASSES)
            .option('--gc-passes <count>', 'GC observation passes', count, DEFAULT_GC_PASSES);
        CliOptions.parse(command, argv);
        return command.opts<PipelineCommandOptions>();
    }

    /**
     * Measures absolute pipeline layers and writes the shared report.
     *
     * @param argv Arguments after perf:pipeline.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const options = PipelineCli.parseArgs(argv);
            const artifact = PerformanceArtifacts.resolve(options.head, PACKAGE_ROOT);
            const before = loadavg();
            const { processes } = options;
            const measured = await PipelineProcesses.aggregate({
                processes,
                rounds: options.rounds,
                transport: new NodePipelineProcessTransport({
                    packageRoot: PACKAGE_ROOT,
                    distPath: artifact.entryPath,
                    maxLines: options.maxLines,
                    rounds: options.rounds,
                    chunkSize: options.chunkSize,
                    allocationPasses: options.allocationPasses,
                    gcPasses: options.gcPasses,
                }),
            });
            const after = loadavg();
            const method: PerformanceMethod = {
                statistic: PerformanceStatistic.ChunkMinimum,
                runtime: RuntimeKind.Node,
                processes,
                rounds: options.rounds,
                warmupPasses: MINIMUM_WARMUP_PASSES,
                warmupMs: MINIMUM_WARMUP_NS / 1e6,
                chunkTargetMs: NODE_CHUNK_TARGET_NS / 1e6,
                mode: `pipeline; max-lines=${options.maxLines}; fixed-chunk-lines=${options.chunkSize}; `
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
                commandLine: [process.execPath, ...process.execArgv, ...process.argv.slice(1)],
                load: { before, after },
            });
            const result = PerformanceReport.create(metadata, measured.cells);
            const output = await PerformanceResultWriter.write(PACKAGE_ROOT, 'pipeline', result);
            const valid = measured.cells.every((cell) => cell.status !== PerformanceCellStatus.Invalid);
            process.stdout.write(`${JSON.stringify(result)}\n`);
            process.stderr.write(`${JSON.stringify({
                status: valid ? PerformanceCommandStatus.Ok : PerformanceCommandStatus.Failed,
                ...output,
            })}\n`);
            return valid ? 0 : 1;
        } catch (error) {
            return PerformanceCommandFailure.report(error);
        }
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await PipelineCli.main(process.argv.slice(2));
}
