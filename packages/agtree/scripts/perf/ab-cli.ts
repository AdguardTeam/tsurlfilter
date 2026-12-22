import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';

import { CliOptions } from '../shared/cli-options';
import { ReportMetadata } from '../shared/report-metadata';

import { PerformanceArtifacts, PerformanceUnavailableError } from './artifacts';
import { BenchmarkFamily, BenchmarkList, PerformanceDatasets } from './datasets';
import {
    DEFAULT_ROUNDS,
    MINIMUM_WARMUP_NS,
    MINIMUM_WARMUP_PASSES,
    NODE_CHUNK_TARGET_NS,
} from './measurement';
import { NodePerformanceProcessTransport } from './node-process-transport';
import { PerformanceProcesses } from './process';
import {
    InputPreparation,
    type PerformanceMethod,
    PerformanceReport,
    type PerformanceResult,
    PerformanceStatistic,
    PerformanceWorkload,
    ProcessModel,
} from './report';
import { RuntimeKind } from './statistics';
import { PerformanceCommandStatus } from './status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_PROCESSES = 5;

/**
 * Parsed A/B command options.
 */
export interface AbCommandOptions {
    /**
     * Reference artifact specifier.
     */
    base: string;

    /**
     * Head artifact specifier.
     */
    head: string;

    /**
     * Requested rule families.
     */
    families: BenchmarkFamily[];

    /**
     * Requested fixture lists.
     */
    lists: BenchmarkList[];

    /**
     * Number of independent processes.
     */
    processes: number;

    /**
     * Number of rotating rounds.
     */
    rounds: number;

    /**
     * Whether the base artifact is the merge base.
     */
    againstMergeBase: boolean;
}

/**
 * Multi-process built-artifact A/B command.
 */
export class AbCli {
    /**
     * Parses command arguments without starting I/O.
     *
     * @param argv Arguments after perf:ab.
     *
     * @returns Validated command options.
     */
    public static parseArgs(argv: string[]): AbCommandOptions {
        const command = new Command()
            .option('--base <artifact>', 'Reference artifact')
            .option('--head <artifact>', 'Head artifact')
            .option('--families <names>', 'Rule families', AbCli.parseFamilies, [
                BenchmarkFamily.Comment,
                BenchmarkFamily.NetworkPlain,
            ])
            .option('--lists <names>', 'Fixture lists', AbCli.parseLists, [BenchmarkList.AdGuardBase])
            .option('--processes <count>', 'Independent processes', CliOptions.positiveInteger(), DEFAULT_PROCESSES)
            .option('--rounds <count>', 'Rotating rounds', CliOptions.positiveInteger(), DEFAULT_ROUNDS)
            .option('--merge-base', 'The base artifact is the merge base', false);
        CliOptions.parse(command, argv);
        const { mergeBase, ...options } = command.opts<Omit<AbCommandOptions, 'againstMergeBase'> & {
            mergeBase: boolean;
        }>();
        if (!options.base || !options.head) {
            throw new Error('Both --base and --head are required');
        }
        return { ...options, againstMergeBase: mergeBase };
    }

    /**
     * Runs the A/B command and writes untracked JSON and Markdown reports.
     *
     * @param argv Arguments after perf:ab.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const options = AbCli.parseArgs(argv);
            const base = PerformanceArtifacts.resolve(options.base, PACKAGE_ROOT);
            const head = PerformanceArtifacts.resolve(options.head, PACKAGE_ROOT);
            const selection = PerformanceDatasets.createSelection(options.lists, options.families, PACKAGE_ROOT);
            const configuration = {
                packageRoot: PACKAGE_ROOT,
                base,
                head,
                families: options.families,
                lists: options.lists,
                rounds: options.rounds,
            };
            const before = loadavg();
            const cells = await PerformanceProcesses.aggregate({
                processes: options.processes,
                rounds: options.rounds,
                transport: new NodePerformanceProcessTransport(configuration),
                againstMergeBase: options.againstMergeBase,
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
                mode: PerformanceWorkload.Parse,
                parserReuse: true,
                inputPreparation: InputPreparation.OutsideTiming,
                processModel: ProcessModel.Sequential,
            };
            const metadata = ReportMetadata.collectNode({
                packageRoot: PACKAGE_ROOT,
                distPath: head.entryPath,
                referenceDistSha256: base.distSha256,
                refs: { base: base.revision, head: head.revision },
                corpus: selection.corpus,
                method,
                commandLine: ['perf:ab', ...argv],
                load: { before, after },
            });
            metadata.measurementId = randomUUID();
            const result = PerformanceReport.create(metadata, cells);
            const output = await AbCli.writeResult(result);
            process.stdout.write(`${JSON.stringify(result)}\n`);
            process.stderr.write(`${JSON.stringify({ status: PerformanceCommandStatus.Ok, ...output })}\n`);
            return 0;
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
     * Parses supported family identifiers.
     *
     * @param value Comma-separated identifiers.
     *
     * @returns Supported unique families.
     */
    private static parseFamilies(value: string): BenchmarkFamily[] {
        const families = value.split(',') as BenchmarkFamily[];
        const supported = [BenchmarkFamily.Comment, BenchmarkFamily.NetworkPlain];
        if (families.length === 0 || families.some((family) => !supported.includes(family))) {
            throw new Error(`Unsupported families: ${value}`);
        }
        if (new Set(families).size !== families.length) {
            throw new Error(`Duplicate families: ${value}`);
        }
        return families;
    }

    /**
     * Parses supported list identifiers.
     *
     * @param value Comma-separated identifiers.
     *
     * @returns Supported unique lists.
     */
    private static parseLists(value: string): BenchmarkList[] {
        const lists = value.split(',') as BenchmarkList[];
        if (lists.length === 0 || lists.some((list) => list !== BenchmarkList.AdGuardBase)) {
            throw new Error(`Unsupported lists: ${value}`);
        }
        if (new Set(lists).size !== lists.length) {
            throw new Error(`Duplicate lists: ${value}`);
        }
        return lists;
    }

    /**
     * Writes a result below the package-local ignored results directory.
     *
     * @param result Shared performance result.
     *
     * @returns JSON and Markdown paths.
     */
    private static async writeResult(result: PerformanceResult): Promise<{ json: string; markdown: string }> {
        const directory = path.join(PACKAGE_ROOT, '.perf', 'results');
        await mkdir(directory, { recursive: true });
        const timestamp = result.meta.recordedAt.replaceAll(/[:.]/g, '-');
        const basename = `ab-${timestamp}-${result.meta.distSha256.slice(0, 12)}`;
        const json = path.join(directory, `${basename}.json`);
        const markdown = path.join(directory, `${basename}.md`);
        await Promise.all([
            writeFile(json, `${JSON.stringify(result, null, 2)}\n`),
            writeFile(markdown, PerformanceReport.markdownResult(result)),
        ]);
        return { json, markdown };
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await AbCli.main(process.argv.slice(2));
}
