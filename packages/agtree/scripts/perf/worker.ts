import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { type PerformanceArtifact, PerformanceArtifactKind } from './artifacts';
import { type BenchmarkFamily, type BenchmarkList, PerformanceDatasets } from './datasets';
import { ChunkMeasurement } from './measurement';
import { ImplementationRole, PerformanceWorkload } from './method';
import type { WorkerCellResult } from './process';
import { PerformanceCommandStatus } from './status';

const PARSE_OPTIONS = {
    isLocIncluded: false,
    parseAbpSpecificRules: true,
    parseUboSpecificRules: true,
    parseHostRules: false,
    parseHtmlFilteringRuleBodies: false,
};

/**
 * Serializable worker configuration.
 */
export interface WorkerConfiguration {
    /**
     * AGTree package root.
     */
    packageRoot: string;

    /**
     * Independent process index.
     */
    processIndex: number;

    /**
     * Reference built artifact.
     */
    base: PerformanceArtifact;

    /**
     * Head built artifact.
     */
    head: PerformanceArtifact;

    /**
     * Requested rule families.
     */
    families: BenchmarkFamily[];

    /**
     * Requested fixture lists.
     */
    lists: BenchmarkList[];

    /**
     * Number of rotating rounds.
     */
    rounds: number;
}

/**
 * Parser loop compiled for one artifact and input array.
 */
interface ParserLoop {
    /**
     * Tests whether one input can be parsed.
     */
    accept: (line: string) => boolean;

    /**
     * Runs a range and returns an observable checksum.
     */
    run: (from: number, to: number) => number;
}

/**
 * Built-artifact worker executed once per independent sample.
 */
export class PerformanceWorker {
    /**
     * Runs all requested workloads with both artifacts in one process.
     *
     * @param configuration Worker configuration.
     *
     * @returns Base and head cells for every workload.
     */
    public static async run(configuration: WorkerConfiguration): Promise<WorkerCellResult[]> {
        const [baseModule, headModule] = await Promise.all([
            PerformanceWorker.importArtifact(configuration.base, ImplementationRole.Base, configuration.processIndex),
            PerformanceWorker.importArtifact(configuration.head, ImplementationRole.Head, configuration.processIndex),
        ]);
        const selection = PerformanceDatasets.createSelection(
            configuration.lists,
            configuration.families,
            configuration.packageRoot,
        );
        const cells: WorkerCellResult[] = [];
        for (const workload of selection.workloads) {
            const basePreparation = PerformanceWorker.createLoop(baseModule, configuration.base, workload.lines);
            const headPreparation = PerformanceWorker.createLoop(headModule, configuration.head, workload.lines);
            const lines = workload.lines.filter((line) => basePreparation.accept(line) && headPreparation.accept(line));
            if (lines.length === 0) {
                throw new Error(`No lines accepted by both implementations for ${workload.list}/${workload.family}`);
            }
            const base = PerformanceWorker.createLoop(baseModule, configuration.base, lines);
            const head = PerformanceWorker.createLoop(headModule, configuration.head, lines);
            // Each workload reuses its parsers and all setup is outside the timed loops.
            const measurements = ChunkMeasurement.measure([
                { name: ImplementationRole.Base, size: lines.length, run: base.run },
                { name: ImplementationRole.Head, size: lines.length, run: head.run },
            ], { rounds: configuration.rounds, now: process.hrtime.bigint });
            if (measurements.some((measurement) => measurement.sink === 0)) {
                throw new Error(`No observable result for ${workload.list}/${workload.family}`);
            }
            for (const measurement of measurements) {
                cells.push({
                    family: workload.family,
                    list: workload.list,
                    workload: PerformanceWorkload.Parse,
                    impl: measurement.name,
                    linesTotal: workload.lines.length,
                    linesUsed: lines.length,
                    nsPerLine: measurement.nsPerLine,
                    warmupPasses: measurement.warmupPasses,
                });
            }
        }
        return cells;
    }

    /**
     * Runs the worker command entry point.
     *
     * @param argv Serialized configuration argument.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const configuration = JSON.parse(argv[0]) as WorkerConfiguration;
            const cells = await PerformanceWorker.run(configuration);
            process.stdout.write(`${JSON.stringify({ cells })}\n`);
            return 0;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }

    /**
     * Imports a separate module instance for one artifact.
     *
     * @param artifact Built artifact.
     * @param role Base or head role.
     * @param processIndex Independent process index.
     *
     * @returns Native ESM module namespace.
     */
    private static async importArtifact(
        artifact: PerformanceArtifact,
        role: ImplementationRole,
        processIndex: number,
    ): Promise<Record<string, unknown>> {
        const url = pathToFileURL(artifact.entryPath);
        url.searchParams.set('agtree-perf', `${role}-${processIndex}`);
        return import(url.href) as Promise<Record<string, unknown>>;
    }

    /**
     * Compiles a parser loop for one artifact and shared string array.
     *
     * @param module Native artifact module.
     * @param artifact Artifact API kind.
     * @param lines Shared input strings.
     *
     * @returns Acceptance and timed-range functions.
     */
    private static createLoop(
        module: Record<string, unknown>,
        artifact: PerformanceArtifact,
        lines: string[],
    ): ParserLoop {
        const parse = artifact.kind === PerformanceArtifactKind.Current
            ? 'const parser = new m.RuleParserPipeline(); const parse = (line) => parser.parse(line, options);'
            : 'const parse = (line) => m.RuleParser.parse(line, options);';
        const options = artifact.kind === PerformanceArtifactKind.Current
            ? 'const options = supplied;'
            : 'const options = { ...m.defaultParserOptions, ...supplied, includeRaws: false };';
        const source = `${options}${parse}
            return {
                accept(line) { try { return Boolean(parse(line)); } catch { return false; } },
                run(from, to) {
                    let sink = 0;
                    for (let index = from; index < to; index += 1) sink += parse(lines[index]) ? 1 : 0;
                    return sink;
                },
            };`;
        // Separate Function objects prevent shared loop feedback between artifacts.
        // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
        return new Function('m', 'lines', 'supplied', source)(module, lines, PARSE_OPTIONS) as ParserLoop;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await PerformanceWorker.main(process.argv.slice(2));
}
