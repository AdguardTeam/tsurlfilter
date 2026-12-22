import { pathToFileURL } from 'node:url';

import {
    ComparativeBenchmark,
    ComparativeImplementation,
    type ComparativeTimingSample,
    ComparativeWorkload,
} from './comparative';
import { ComparisonLevel } from './external-report';
import { ChunkMeasurement } from './measurement';
import { MEASUREMENT_PARSE_OPTIONS } from './parse-options';
import { PerformanceCellStatus } from './report';

/**
 * AST fields read by the extraction loop.
 */
interface AgTreeExtractionNode {
    /**
     * AST node type.
     */
    type: string;

    /**
     * Raw or interpreted node value.
     */
    value?: unknown;
}

/**
 * Built AGTree parser interface.
 */
interface AgTreeParser {
    /**
     * Parses one rule into an AST.
     */
    parse: (line: string, options: typeof MEASUREMENT_PARSE_OPTIONS) => AgTreeExtractionNode;
}

/**
 * Built AGTree walker function.
 */
type AgTreeWalk = (
    root: AgTreeExtractionNode,
    visitors: { enter: (node: AgTreeExtractionNode) => void },
) => void;

/**
 * Built AGTree parser and walker module graph.
 */
export class BuiltAgTreeAdapter {
    /**
     * Creates an adapter over one built parser instance.
     *
     * @param parser Reused AST parser.
     * @param walk Built AST walker.
     */
    constructor(
        private readonly parser: AgTreeParser,
        private readonly walk: AgTreeWalk,
    ) {}

    /**
     * Loads a parser and walker from the selected built artifact.
     *
     * @param entryPath Built root entry point.
     *
     * @returns Built AGTree adapter.
     */
    public static async load(entryPath: string): Promise<BuiltAgTreeAdapter> {
        const root = await import(pathToFileURL(entryPath).href) as {
            RuleParserPipeline: new () => AgTreeParser;
        };
        const walkerUrl = new URL('./walker/index.js', pathToFileURL(entryPath)).href;
        const walker = await import(walkerUrl) as { walk: AgTreeWalk };
        return new BuiltAgTreeAdapter(new root.RuleParserPipeline(), walker.walk);
    }

    /**
     * Filters lines accepted by the built AST parser before measurement.
     *
     * @param lines Candidate input lines.
     *
     * @returns Accepted lines in source order.
     */
    public accept(lines: readonly string[]): string[] {
        return lines.filter((line) => {
            try {
                this.parser.parse(line, MEASUREMENT_PARSE_OPTIONS);
                return true;
            } catch {
                return false;
            }
        });
    }

    /**
     * Measures AGTree AST L0 and L1 and emits explicit unsupported cells.
     *
     * @param family Rule family.
     * @param list Corpus list.
     * @param lines Common accepted lines.
     * @param linesTotal Lines before common acceptance filtering.
     * @param rounds Rotating rounds.
     *
     * @returns AGTree AST and cursor cells.
     */
    public measure(
        family: string,
        list: string,
        lines: readonly string[],
        linesTotal: number,
        rounds: number,
    ): ComparativeTimingSample[] {
        const astLoop = BuiltAgTreeAdapter.createLoop(this.parser, this.walk, lines, false);
        const extractionLoop = BuiltAgTreeAdapter.createLoop(this.parser, this.walk, lines, true);
        const measurements = ChunkMeasurement.measure([
            { name: ComparisonLevel.ParserOnly, size: lines.length, run: astLoop },
            { name: ComparisonLevel.Extraction, size: lines.length, run: extractionLoop },
        ], { rounds, now: process.hrtime.bigint });
        const status = lines.length < linesTotal * 0.95
            ? PerformanceCellStatus.Partial
            : PerformanceCellStatus.Ok;
        const note = `common accepted lines ${lines.length}/${linesTotal}`;
        const cells = measurements.map((measurement): ComparativeTimingSample => {
            if (measurement.sink === 0) {
                throw new Error(`AGTree ${measurement.name} returned no observable result`);
            }
            const parserOnly = measurement.name === ComparisonLevel.ParserOnly;
            return {
                family,
                list,
                workload: parserOnly ? ComparativeWorkload.ParserOnly : ComparativeWorkload.Extraction,
                level: measurement.name as ComparisonLevel,
                impl: ComparativeImplementation.AGTreeAst,
                linesTotal,
                linesUsed: lines.length,
                nsPerLine: measurement.nsPerLine,
                warmupPasses: measurement.warmupPasses,
                status,
                note,
            };
        });
        cells.push(
            BuiltAgTreeAdapter.unsupported(
                family,
                list,
                linesTotal,
                ComparativeImplementation.AGTreeAst,
                ComparisonLevel.Validation,
                ComparativeWorkload.Validation,
                'Separate AGTree validation timing is not exposed by the built API',
            ),
            BuiltAgTreeAdapter.unsupported(
                family,
                list,
                linesTotal,
                ComparativeImplementation.AGTreeAst,
                ComparisonLevel.EndToEnd,
                ComparativeWorkload.EndToEnd,
                'AGTree has no end-to-end engine record compiler for a like-for-like timing',
            ),
        );
        for (const [level, workload] of BuiltAgTreeAdapter.levelWorkloads()) {
            cells.push(ComparativeBenchmark.unavailable({
                family,
                list,
                workload,
                level,
                impl: ComparativeImplementation.AGTreeCursor,
                linesTotal,
                status: PerformanceCellStatus.Unavailable,
                note: 'AGTree cursor entry is not available in this build',
            }));
        }
        return cells;
    }

    /**
     * Creates a not-comparable cell for an unsupported separate stage.
     *
     * @param family Rule family.
     * @param list Corpus list.
     * @param linesTotal Total input lines.
     * @param impl Implementation label.
     * @param level Comparison level.
     * @param workload Compared workload.
     * @param note Explicit reason.
     *
     * @returns Explicit not-comparable sample.
     */
    private static unsupported(
        family: string,
        list: string,
        linesTotal: number,
        impl: ComparativeImplementation,
        level: ComparisonLevel,
        workload: ComparativeWorkload,
        note: string,
    ): ComparativeTimingSample {
        return ComparativeBenchmark.unavailable({
            family,
            list,
            workload,
            level,
            impl,
            linesTotal,
            status: PerformanceCellStatus.NotComparable,
            note,
        });
    }

    /**
     * Returns every level and workload pair.
     *
     * @returns Level and workload pairs.
     */
    private static levelWorkloads(): Array<[ComparisonLevel, ComparativeWorkload]> {
        return [
            [ComparisonLevel.ParserOnly, ComparativeWorkload.ParserOnly],
            [ComparisonLevel.Extraction, ComparativeWorkload.Extraction],
            [ComparisonLevel.Validation, ComparativeWorkload.Validation],
            [ComparisonLevel.EndToEnd, ComparativeWorkload.EndToEnd],
        ];
    }

    /**
     * Compiles one AST loop with direct field extraction outside canonicalization.
     *
     * @param parser Reused parser.
     * @param walk Built AST walker.
     * @param lines Common accepted lines.
     * @param extraction Whether to read the minimal field set.
     *
     * @returns Timed range function.
     */
    private static createLoop(
        parser: AgTreeParser,
        walk: AgTreeWalk,
        lines: readonly string[],
        extraction: boolean,
    ): (from: number, to: number) => number {
        const source = `
            return function run(from, to) {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    const node = parser.parse(lines[index], options);
                    sink += node.type.length + 1;
                    if (extract) {
                        walk(node, { enter(child) {
                            if (typeof child.value === 'string') sink += child.value.length;
                        } });
                    }
                }
                return sink;
            };`;
        // Each level receives a separate compiled loop.
        // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
        return new Function('parser', 'walk', 'lines', 'options', 'extract', source)(
            parser,
            walk,
            lines,
            MEASUREMENT_PARSE_OPTIONS,
            extraction,
        ) as (from: number, to: number) => number;
    }
}
