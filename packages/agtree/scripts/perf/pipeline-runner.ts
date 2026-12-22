import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type * as Agtree from '../../src/index';
import type * as MainTokenizer from '../../src/tokenizer/tokenizer';
import type { CorpusMetadata } from '../shared/report-metadata';

import { AllocationMeasurement } from './allocation';
import { BenchmarkList, PerformanceDatasets } from './datasets';
import { ChunkMeasurement } from './measurement';
import { NodeGcKind, NodeGcMonitor } from './node-runtime';
import { PipelineCells, type PipelineLayer, type PipelineLayerObservation } from './pipeline';
import { PipelineLoopFactory, type PreparedListChunk } from './pipeline-loops';
import type { PerformanceCell } from './report';

const PARSE_OPTIONS = {
    isLocIncluded: false,
    parseAbpSpecificRules: true,
    parseUboSpecificRules: true,
    parseHostRules: false,
    parseHtmlFilteringRuleBodies: false,
};

type AgtreeModule = typeof Agtree;
type TokenizerModule = typeof MainTokenizer;

/**
 * Pipeline runner configuration.
 */
export interface PipelineRunnerConfiguration {
    /**
     * AGTree package root.
     */
    packageRoot: string;

    /**
     * Built AGTree entry point.
     */
    distPath: string;

    /**
     * Maximum source lines selected from the fixture.
     */
    maxLines: number;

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
 * Pipeline cells and corpus metadata.
 */
export interface PipelineRunResult {
    /**
     * Absolute layer and unavailable cells.
     */
    cells: PerformanceCell[];

    /**
     * Source fixture metadata.
     */
    corpus: CorpusMetadata[];
}

/**
 * Measures pipeline layers over prepared built-artifact inputs.
 */
export class PipelineRunner {
    /**
     * Runs timing, allocation, GC, and tokenizer measurements.
     *
     * @param configuration Built artifact and measurement limits.
     *
     * @returns Shared cells and source metadata.
     */
    public static async run(configuration: PipelineRunnerConfiguration): Promise<PipelineRunResult> {
        const monitor = new NodeGcMonitor();
        try {
            const module = await import(pathToFileURL(configuration.distPath).href) as AgtreeModule;
            const tokenizerPath = path.join(path.dirname(configuration.distPath), 'tokenizer', 'tokenizer.js');
            const tokenizerModule = await import(pathToFileURL(tokenizerPath).href) as TokenizerModule;
            const loaded = PerformanceDatasets.load(BenchmarkList.AdGuardBase, configuration.packageRoot);
            const selected = loaded.lines.slice(0, configuration.maxLines);
            const lines = PipelineRunner.acceptedLines(module, selected);
            if (lines.length === 0) {
                throw new Error('No pipeline input lines were accepted');
            }
            const chunks = PipelineRunner.prepareChunks(lines, configuration.chunkSize);
            const loops = PipelineLoopFactory.create(
                module,
                tokenizerModule.Tokenizer,
                lines,
                chunks,
                configuration.chunkSize,
            );
            const implementations = [...loops].map(([name, loop]) => ({
                name,
                size: lines.length,
                run: loop.run,
            }));
            const measurements = ChunkMeasurement.measure(implementations, {
                rounds: configuration.rounds,
                chunkSize: configuration.chunkSize,
                now: process.hrtime.bigint,
            });
            const environment = monitor.allocationEnvironment();
            const observations: PipelineLayerObservation[] = [];
            for (const measurement of measurements) {
                const layer = measurement.name as PipelineLayer;
                const loop = loops.get(layer)!;
                const run = (): number => loop.run(0, lines.length);
                // Each layer completes allocation before GC and tokenizer observation.
                // eslint-disable-next-line no-await-in-loop
                const allocation = await AllocationMeasurement.measure({
                    run,
                    lines: lines.length,
                    passes: configuration.allocationPasses,
                    ...environment,
                });
                // eslint-disable-next-line no-await-in-loop
                const gcCounts = await PipelineRunner.observeGc(monitor, run, configuration.gcPasses);
                const charactersTokenized = PipelineRunner.countCharacters(tokenizerModule.Tokenizer, run);
                observations.push({
                    layer,
                    nsPerLine: measurement.nsPerLine,
                    warmupPasses: measurement.warmupPasses,
                    sink: measurement.sink + allocation.sink,
                    allocation,
                    gcCounts,
                    charactersTokenized,
                });
            }
            const cells = PipelineCells.create({
                family: 'all',
                list: BenchmarkList.AdGuardBase,
                linesTotal: selected.length,
                linesUsed: lines.length,
                observations,
            });
            cells.push(PipelineCells.unavailable({
                family: 'all',
                list: BenchmarkList.AdGuardBase,
                layer: 'structural-from-stored-record',
                linesTotal: selected.length,
                linesUsed: lines.length,
                note: 'A public API for restoring a stored structural record is unavailable',
            }));
            return { cells, corpus: [loaded.metadata] };
        } finally {
            monitor.disconnect();
        }
    }

    /**
     * Filters lines before timing with every AST mode used by the command.
     *
     * @param module Built public AGTree module.
     * @param lines Selected source lines.
     *
     * @returns Commonly accepted input strings.
     */
    private static acceptedLines(module: AgtreeModule, lines: string[]): string[] {
        const parser = new module.RuleParserPipeline();
        return lines.filter((line) => {
            try {
                parser.parseStructural(line, PARSE_OPTIONS);
                parser.parse(line, PARSE_OPTIONS);
                parser.parse(line, { ...PARSE_OPTIONS, isLocIncluded: true });
                return true;
            } catch {
                return false;
            }
        });
    }

    /**
     * Joins every fixed line range before measurement.
     *
     * @param lines Accepted input strings.
     * @param chunkSize Fixed lines per chunk.
     *
     * @returns Prepared list chunks.
     */
    private static prepareChunks(lines: string[], chunkSize: number): PreparedListChunk[] {
        const chunks: PreparedListChunk[] = [];
        for (let from = 0; from < lines.length; from += chunkSize) {
            const to = Math.min(lines.length, from + chunkSize);
            chunks.push({ from, to, text: lines.slice(from, to).join('\n') });
        }
        return chunks;
    }

    /**
     * Counts GC entries by kind for complete workload passes.
     *
     * @param monitor Active Node GC monitor.
     * @param run Complete workload pass.
     * @param passes Number of observed passes.
     *
     * @returns Per-pass counts keyed by stable GC kind.
     */
    private static async observeGc(
        monitor: NodeGcMonitor,
        run: () => number,
        passes: number,
    ): Promise<Record<string, number[]>> {
        const counts = Object.fromEntries(Object.values(NodeGcKind).map((kind) => [kind, [] as number[]]));
        for (let index = 0; index < passes; index += 1) {
            monitor.reset();
            const sink = run();
            if (sink === 0) {
                throw new Error('GC observation produced a zero sink');
            }
            // Observer callbacks finish before entries are counted.
            // eslint-disable-next-line no-await-in-loop
            await NodeGcMonitor.settle();
            const events = monitor.kinds();
            for (const kind of Object.values(NodeGcKind)) {
                counts[kind].push(events.filter((event) => event === kind).length);
            }
        }
        return counts;
    }

    /**
     * Counts actual main-tokenizer offset progress in one untimed pass.
     *
     * @param tokenizer Built internal tokenizer constructor.
     * @param run Complete workload pass.
     *
     * @returns Consumed source characters.
     */
    private static countCharacters(tokenizer: TokenizerModule['Tokenizer'], run: () => number): number {
        const prototype = tokenizer.prototype as MainTokenizer.Tokenizer;
        const original = prototype.tokenize;
        let characters = 0;
        prototype.tokenize = function countTokenizedCharacters(this: MainTokenizer.Tokenizer): void {
            const before = this.offset;
            original.call(this);
            characters += this.offset - before;
        };
        try {
            if (run() === 0) {
                throw new Error('Tokenizer observation produced a zero sink');
            }
        } finally {
            prototype.tokenize = original;
        }
        return characters;
    }
}
