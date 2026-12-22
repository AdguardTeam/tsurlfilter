import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
        const options: AbCommandOptions = {
            base: '',
            head: '',
            families: [BenchmarkFamily.Comment, BenchmarkFamily.NetworkPlain],
            lists: [BenchmarkList.AdGuardBase],
            processes: DEFAULT_PROCESSES,
            rounds: DEFAULT_ROUNDS,
            againstMergeBase: false,
        };
        for (let index = 0; index < argv.length; index += 1) {
            const flag = argv[index];
            if (flag === '--merge-base') {
                options.againstMergeBase = true;
                continue;
            }
            if (!flag.startsWith('--')) {
                throw new Error(`Unexpected argument: ${flag}`);
            }
            const name = flag.slice(2);
            if (!['base', 'head', 'families', 'lists', 'processes', 'rounds'].includes(name)) {
                throw new Error(`Unknown option: ${flag}`);
            }
            const value = argv[index + 1];
            if (!value || value.startsWith('--')) {
                throw new Error(`Option requires a value: ${flag}`);
            }
            index += 1;
            if (name === 'base' || name === 'head') {
                options[name] = value;
            } else if (name === 'families') {
                options.families = AbCli.parseFamilies(value);
            } else if (name === 'lists') {
                options.lists = AbCli.parseLists(value);
            } else if (name === 'processes') {
                options.processes = AbCli.parsePositiveInteger(value, 'processes');
            } else {
                options.rounds = AbCli.parsePositiveInteger(value, 'rounds');
            }
        }
        if (!options.base || !options.head) {
            throw new Error('Both --base and --head are required');
        }
        return options;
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
        const supported = Object.values(BenchmarkFamily);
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
        const supported = Object.values(BenchmarkList);
        if (lists.length === 0 || lists.some((list) => !supported.includes(list))) {
            throw new Error(`Unsupported lists: ${value}`);
        }
        if (new Set(lists).size !== lists.length) {
            throw new Error(`Duplicate lists: ${value}`);
        }
        return lists;
    }

    /**
     * Parses a positive integer option.
     *
     * @param value Raw value.
     * @param name Option name.
     *
     * @returns Positive integer.
     */
    private static parsePositiveInteger(value: string, name: string): number {
        const parsed = Number(value);
        if (!Number.isInteger(parsed) || parsed < 1) {
            throw new Error(`${name} must be a positive integer`);
        }
        return parsed;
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
