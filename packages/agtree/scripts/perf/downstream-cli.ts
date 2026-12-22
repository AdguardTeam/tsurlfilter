/* eslint-disable no-await-in-loop -- Independent processes must remain sequential. */

import { createHash, randomUUID } from 'node:crypto';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Command, Option } from 'commander';

import { CliOptions } from '../shared/cli-options';
import { ReportMetadata } from '../shared/report-metadata';

import { PerformanceArtifacts, PerformanceUnavailableError } from './artifacts';
import { BenchmarkFamily, BenchmarkList, PerformanceDatasets } from './datasets';
import {
    DownstreamBenchmark,
    type DownstreamMemoryProcessResult,
    DownstreamMemoryWorkload,
    type DownstreamProcessResult,
} from './downstream';
import type { DownstreamArtifactGraph } from './downstream-artifacts';
import { DownstreamArtifacts } from './downstream-artifacts';
import { NodeDownstreamProcessTransport } from './downstream-transport';
import type { DownstreamMemoryWorkerOutput } from './downstream-worker';
import { ExternalPerformanceOutput } from './external-output';
import { type ExternalPerformanceCell, ExternalPerformanceReport } from './external-report';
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
const DEFAULT_PROCESSES = 5;
const RELEASE_PROCESSES = 9;

/**
 * Parsed perf:downstream options.
 */
export interface DownstreamCommandOptions {
    /**
     * Selected built AGTree dist directory or entry point.
     */
    head: string;

    /**
     * Independent timing processes and memory processes per implementation.
     */
    processes: number;

    /**
     * Rotating rounds per timing process.
     */
    rounds: number;

    /**
     * Committed fixture identifier.
     */
    list: BenchmarkList.AdGuardBase;

    /**
     * Optional positive smoke input limit.
     */
    maxLines?: number;

    /**
     * Whether release-strength process defaults and warnings apply.
     */
    release?: boolean;

    /**
     * Explicit reason for accepting unavailable implementation cells.
     */
    allowUnavailable?: string;
}

/**
 * Explicit downstream engine benchmark command.
 */
export class DownstreamCli {
    /**
     * Parses arguments without loading an engine or starting a benchmark.
     *
     * @param argv Arguments after perf:downstream.
     *
     * @returns Validated command options.
     */
    public static parseArgs(argv: string[]): DownstreamCommandOptions {
        const command = new Command()
            .option('--head <artifact>', 'Built artifact', 'dist')
            .addOption(new Option('--list <name>', 'Fixture list')
                .choices([BenchmarkList.AdGuardBase])
                .default(BenchmarkList.AdGuardBase))
            .option('--processes <count>', 'Processes per implementation', CliOptions.positiveInteger())
            .option('--rounds <count>', 'Rounds per process', CliOptions.positiveInteger(), DEFAULT_ROUNDS)
            .option('--max-lines <count>', 'Smoke input limit', CliOptions.positiveInteger())
            .option('--release', 'Use release-strength defaults')
            .option('--allow-unavailable <reason>', 'Accept unavailable cells for this reason');
        CliOptions.parse(command, argv);
        const options = command.opts<Omit<DownstreamCommandOptions, 'processes'> & { processes?: number }>();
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
    public static measurementWarnings(options: DownstreamCommandOptions): string[] {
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
     * Finds required implementations or memory processes that produced no measurement.
     *
     * @param results Timing process results.
     * @param memory Dedicated memory process outputs.
     *
     * @returns Availability warnings for report and command status.
     */
    public static availabilityWarnings(
        results: readonly DownstreamProcessResult[],
        memory: readonly DownstreamMemoryWorkerOutput[],
    ): string[] {
        const warnings = new Set<string>();
        for (const result of results) {
            for (const cell of result.timings) {
                if (cell.nsPerLine === null) {
                    warnings.add(`${cell.impl} ${cell.workload} unavailable: ${cell.note}`);
                }
            }
        }
        for (const output of memory) {
            if (!output.result) {
                warnings.add(`${output.impl} memory unavailable: ${output.unavailableNote ?? 'unknown reason'}`);
            }
        }
        return [...warnings];
    }

    /**
     * Converts availability warnings into a command status with an explicit waiver.
     *
     * @param warnings Required implementation and memory warnings.
     * @param allowUnavailable Optional waiver reason.
     *
     * @returns Non-OK for unwaived unavailable measurements.
     */
    public static availabilityStatus(
        warnings: readonly string[],
        allowUnavailable?: string,
    ): PerformanceCommandStatus {
        return warnings.length > 0 && !allowUnavailable
            ? PerformanceCommandStatus.Unavailable
            : PerformanceCommandStatus.Ok;
    }

    /**
     * Runs the downstream command and writes ignored reports.
     *
     * @param argv Arguments after perf:downstream.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const options = DownstreamCli.parseArgs(argv);
            const head = PerformanceArtifacts.resolve(options.head, PACKAGE_ROOT);
            const base = PerformanceArtifacts.resolve('5.0.1', PACKAGE_ROOT);
            const headGraph = DownstreamArtifacts.resolveHead(PACKAGE_ROOT, options.head);
            const baseGraph = DownstreamArtifacts.resolveBase(PACKAGE_ROOT);
            const configuration = {
                packageRoot: PACKAGE_ROOT,
                rounds: options.rounds,
                maxLines: options.maxLines,
                headEngineFacadePath: headGraph.engineFacadePath,
                baseEngineFacadePath: baseGraph.engineFacadePath,
                headEngineEntryPath: headGraph.engineEntryPath,
                baseEngineEntryPath: baseGraph.engineEntryPath,
                headRootEntryPath: headGraph.entries['@adguard/agtree'],
                headParserEntryPath: headGraph.entries['@adguard/agtree/parser'],
                headGeneratorEntryPath: headGraph.entries['@adguard/agtree/generator'],
                headUtilsEntryPath: headGraph.entries['@adguard/agtree/utils'],
                baseRootEntryPath: baseGraph.entries['@adguard/agtree'],
                baseParserEntryPath: baseGraph.entries['@adguard/agtree/parser'],
                baseGeneratorEntryPath: baseGraph.entries['@adguard/agtree/generator'],
                baseUtilsEntryPath: baseGraph.entries['@adguard/agtree/utils'],
                headGraphSha256: headGraph.graphSha256,
                baseGraphSha256: baseGraph.graphSha256,
            };
            const transport = new NodeDownstreamProcessTransport(configuration);
            const before = loadavg();
            const timingResults: DownstreamProcessResult[] = [];
            for (let processIndex = 0; processIndex < options.processes; processIndex += 1) {
                timingResults.push(await transport.runTiming(processIndex));
            }
            const memoryResults: DownstreamMemoryProcessResult[] = [];
            const memoryOutputs: DownstreamMemoryWorkerOutput[] = [];
            const unavailableMemory = new Map<string, string>();
            for (let processIndex = 0; processIndex < options.processes; processIndex += 1) {
                for (const role of ['base', 'head'] as const) {
                    const output = await transport.runMemory(processIndex, role);
                    memoryOutputs.push(output);
                    if (output.result) {
                        memoryResults.push(output.result);
                    } else if (!unavailableMemory.has(role)) {
                        unavailableMemory.set(role, output.unavailableNote ?? 'Memory API unavailable');
                    }
                }
            }
            const after = loadavg();
            const cells = DownstreamBenchmark.aggregate(timingResults, options.rounds);
            cells.push(...DownstreamBenchmark.aggregateMemory(memoryResults));
            const loaded = PerformanceDatasets.load(options.list, PACKAGE_ROOT);
            const selectedLines = loaded.lines.slice(0, options.maxLines);
            const corpus = options.maxLines === undefined
                ? loaded.metadata
                : {
                    name: options.list,
                    sha256: createHash('sha256').update(selectedLines.join('\n')).digest('hex'),
                    lines: selectedLines.length,
                };
            for (const [impl, note] of unavailableMemory) {
                cells.push(...DownstreamCli.unavailableMemoryCells(impl, corpus.lines, note));
            }
            const method: PerformanceMethod = {
                statistic: PerformanceStatistic.ChunkMinimum,
                runtime: RuntimeKind.Node,
                processes: options.processes,
                rounds: options.rounds,
                warmupPasses: MINIMUM_WARMUP_PASSES,
                warmupMs: MINIMUM_WARMUP_NS / 1e6,
                chunkTargetMs: NODE_CHUNK_TARGET_NS / 1e6,
                mode: 'downstream',
                parserReuse: false,
                inputPreparation: InputPreparation.OutsideTiming,
                processModel: ProcessModel.Sequential,
            };
            const graphRefs = DownstreamCli.graphReferences(timingResults, headGraph, baseGraph);
            const metadata = ReportMetadata.collectNode({
                packageRoot: PACKAGE_ROOT,
                distPath: head.entryPath,
                referenceDistSha256: base.distSha256,
                refs: {
                    base: 'tsurlfilter-v7 7.0.1 with agtree-v5 5.0.1',
                    head: `workspace @adguard/tsurlfilter with ${head.revision}`,
                    headEngine: '@adguard/tsurlfilter workspace',
                    headEnginePath: path.relative(
                        path.resolve(PACKAGE_ROOT, '..', '..'),
                        headGraph.engineEntryPath,
                    ),
                    agBaseFixtureSha256: loaded.metadata.sha256,
                    ...graphRefs,
                },
                corpus: [corpus],
                method,
                commandLine: process.argv,
                load: { before, after },
            });
            metadata.measurementId = randomUUID();
            metadata.refs.headEngineRevision = metadata.agtreeRev;
            const availabilityWarnings = DownstreamCli.availabilityWarnings(timingResults, memoryOutputs);
            metadata.warnings.push(
                ...headGraph.warnings,
                ...DownstreamCli.measurementWarnings(options),
                ...availabilityWarnings,
            );
            if (options.allowUnavailable && availabilityWarnings.length > 0) {
                metadata.warnings.push(`Unavailable cells explicitly waived: ${options.allowUnavailable}`);
            }
            const result = ExternalPerformanceReport.create(metadata, cells);
            const output = await ExternalPerformanceOutput.write(PACKAGE_ROOT, 'downstream', result);
            const status = DownstreamCli.availabilityStatus(
                availabilityWarnings,
                options.allowUnavailable,
            );
            process.stdout.write(`${JSON.stringify(result)}\n`);
            process.stderr.write(`${JSON.stringify({ status, warnings: metadata.warnings, ...output })}\n`);
            return status === PerformanceCommandStatus.Ok ? 0 : 2;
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
     * Validates measured graph identities and returns public hash metadata.
     *
     * @param results Timing process results.
     * @param headGraph Expected workspace graph.
     * @param baseGraph Expected released graph.
     *
     * @returns Actual graph hashes or explicit unavailable values.
     */
    private static graphReferences(
        results: readonly DownstreamProcessResult[],
        headGraph: DownstreamArtifactGraph,
        baseGraph: DownstreamArtifactGraph,
    ): Record<string, string> {
        const references: Record<string, string> = {};
        for (const [role, expected] of [['head', headGraph], ['base', baseGraph]] as const) {
            const evidence = results.flatMap((result) => result.graphs ?? []).filter((graph) => graph.role === role);
            for (const graph of evidence) {
                if (graph.graphSha256 !== expected.graphSha256) {
                    throw new Error(`Measured ${role} graph hash does not match the validated layout`);
                }
                for (const [specifier, redirect] of Object.entries(graph.redirects)) {
                    const entry = expected.entries[specifier as keyof typeof expected.entries];
                    if (!entry || redirect !== pathToFileURL(entry).href) {
                        throw new Error(`Measured ${role} graph has an invalid redirect for ${specifier}`);
                    }
                }
            }
            references[`${role}GraphSha256`] = evidence[0]?.graphSha256 ?? 'unavailable';
        }
        return references;
    }

    /**
     * Creates explicit unavailable cells for every memory metric.
     *
     * @param impl Implementation label.
     * @param linesTotal Input line count.
     * @param note Unavailable reason.
     *
     * @returns Four unavailable memory cells.
     */
    private static unavailableMemoryCells(
        impl: string,
        linesTotal: number,
        note: string,
    ): ExternalPerformanceCell[] {
        return Object.values(DownstreamMemoryWorkload).map((workload) => ({
            family: BenchmarkFamily.All,
            list: BenchmarkList.AdGuardBase,
            workload,
            impl,
            linesTotal,
            linesUsed: 0,
            nsPerLine: null,
            status: PerformanceCellStatus.Unavailable,
            note,
        }));
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await DownstreamCli.main(process.argv.slice(2));
}
