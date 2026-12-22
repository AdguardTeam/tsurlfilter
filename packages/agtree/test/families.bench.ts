/* eslint-disable @typescript-eslint/no-use-before-define -- Smoke settings precede test registration. */

import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as AGTreeV4 from 'agtree-v4';
import * as AGTreeV5 from 'agtree-v5';
import { afterAll, test } from 'vitest';

import { BenchmarkList } from '../scripts/perf/datasets';
import { BENCHMARK_DATASET_FAMILIES, type BenchmarkFamily } from '../scripts/perf/families';
import { FamilyBenchmarkCompletion } from '../scripts/perf/family-completion';
import { FrozenDatasetStore } from '../scripts/perf/frozen-store';
import { InterleavedBenchmark, type InterleaveVariant } from '../scripts/perf/interleave';
import {
    DEFAULT_ROUNDS,
    type ImplementationMeasurement,
    MINIMUM_WARMUP_NS,
    MINIMUM_WARMUP_PASSES,
    NODE_CHUNK_TARGET_NS,
} from '../scripts/perf/measurement';
import { PerformanceStatistic, PerformanceWorkload, ProcessModel } from '../scripts/perf/method';
import { MEASUREMENT_PARSE_OPTIONS } from '../scripts/perf/parse-options';
import {
    InputPreparation,
    type PerformanceCell,
    PerformanceCellStatus,
    type PerformanceMethod,
    PerformanceReport,
} from '../scripts/perf/report';
import { ReportMetadata } from '../scripts/shared/report-metadata';
import { RuntimeKind } from '../scripts/shared/runtime-kind';
import type { AnyRule } from '../src/nodes';

declare module 'vitest' {
    interface TaskMeta {
        /**
         * Runtime and method metadata for benchmark reporters.
         */
        env?: Record<string, unknown>;
    }
}

const AGTREE = await import('@adguard/agtree').catch((error: unknown) => {
    throw new Error('Failed to resolve the built `@adguard/agtree` bundle. Run `pnpm build` first.', {
        cause: error,
    });
});

const PACKAGE_ROOT = fileURLToPath(new URL('../', import.meta.url));
const DIST_PATH = path.join(PACKAGE_ROOT, 'dist', 'index.js');
const STORE = new FrozenDatasetStore(PACKAGE_ROOT);
const LOAD_BEFORE = loadavg();
const ROWS: FamilyBenchmarkRow[] = [];

// The frozen families were classified with host rules enabled.
const CURRENT_OPTIONS = { ...MEASUREMENT_PARSE_OPTIONS, parseHostRules: true };
const V4_OPTIONS = {
    ...AGTreeV4.defaultParserOptions,
    ...CURRENT_OPTIONS,
    includeRaws: false,
};
const V5_OPTIONS = {
    ...AGTreeV5.defaultParserOptions,
    ...CURRENT_OPTIONS,
    includeRaws: false,
};

/**
 * Family benchmark operations.
 */
enum FamilyMode {
    Structural = 'structural',
    Parse = 'parse',
    ParseLocations = 'parse+locations',
    Generate = 'generate',
}

/**
 * Implementations compared in each family cell.
 */
enum FamilyImplementation {
    Current = 'current',
    V4 = 'v4',
    V5 = 'v5',
}

/**
 * One measured or unavailable family result.
 */
interface FamilyBenchmarkRow {
    /**
     * Family or overlay identifier.
     */
    family: BenchmarkFamily;

    /**
     * Measured operation.
     */
    mode: FamilyMode;

    /**
     * Implementation label.
     */
    impl: FamilyImplementation;

    /**
     * Frozen lines before acceptance filtering.
     */
    linesTotal: number;

    /**
     * Lines accepted by every compared implementation.
     */
    linesUsed: number;

    /**
     * Composite chunk-minimum cost, or null when unavailable.
     */
    nsPerLine: number | null;
}

/**
 * Prepared variants over one common accepted input array.
 */
interface PreparedFamilyMode {
    /**
     * Frozen lines before acceptance filtering.
     */
    linesTotal: number;

    /**
     * Common accepted lines.
     */
    linesUsed: number;

    /**
     * Timed implementations keyed by implementation label.
     */
    variants: Record<string, InterleaveVariant>;
}

/**
 * Family matrix construction, execution metadata, and shared reports.
 */
class FamilyBenchmark {
    /**
     * Reads the optional family smoke selection.
     *
     * @returns Validated unique families in manifest order.
     */
    public static requestedFamilies(): BenchmarkFamily[] {
        const value = process.env.AGTREE_BENCH_FAMILIES;
        if (!value) {
            return [...BENCHMARK_DATASET_FAMILIES];
        }
        const requested = value.split(',') as BenchmarkFamily[];
        if (requested.length === 0
            || requested.some((family) => !(BENCHMARK_DATASET_FAMILIES as readonly BenchmarkFamily[]).includes(family))
            || new Set(requested).size !== requested.length) {
            throw new Error(`Invalid AGTREE_BENCH_FAMILIES: ${value}`);
        }
        return BENCHMARK_DATASET_FAMILIES.filter((family) => requested.includes(family));
    }

    /**
     * Reads the optional smoke round count.
     *
     * @returns Positive rotating-round count.
     */
    public static requestedRounds(): number {
        const value = process.env.AGTREE_BENCH_ROUNDS;
        if (!value) {
            return DEFAULT_ROUNDS;
        }
        const rounds = Number(value);
        if (!Number.isInteger(rounds) || rounds < 1) {
            throw new Error(`Invalid AGTREE_BENCH_ROUNDS: ${value}`);
        }
        return rounds;
    }

    /**
     * Returns task metadata shared with Vitest reporters.
     *
     * @returns Runtime, corpus, reference, and method metadata.
     */
    public static taskEnvironment(): Record<string, unknown> {
        return {
            runtime: `Node ${process.version}`,
            builtArtifacts: true,
            corpus: {
                sha256: STORE.manifest.corpus.sha256,
                lines: STORE.manifest.suites.comprehensive.lines,
            },
            refs: { v4: '4.2.1', v5: '5.0.1' },
            method: FamilyBenchmark.method(),
            load: { before: LOAD_BEFORE },
        };
    }

    /**
     * Runs one family across all four operations.
     *
     * @param family Family or overlay identifier.
     * @param bench Vitest benchmark factory.
     */
    public static async run(
        family: BenchmarkFamily,
        bench: Parameters<typeof InterleavedBenchmark.compare>[0],
    ): Promise<void> {
        for (const mode of Object.values(FamilyMode)) {
            const prepared = FamilyBenchmark.prepare(family, mode);
            if (prepared.linesUsed === 0) {
                for (const impl of Object.values(FamilyImplementation)) {
                    ROWS.push({
                        family,
                        mode,
                        impl,
                        linesTotal: prepared.linesTotal,
                        linesUsed: 0,
                        nsPerLine: null,
                    });
                }
                // Empty datasets and inputs rejected by an implementation have no timing cell.
                // eslint-disable-next-line no-continue
                continue;
            }
            let measurements: readonly ImplementationMeasurement[] = [];
            // The complete matrix is sequential so each mode uses the same prepared lines.
            // eslint-disable-next-line no-await-in-loop
            await InterleavedBenchmark.compare(bench, prepared.variants, {
                rounds: ROUNDS,
                onMeasured: (observed) => {
                    measurements = observed;
                },
            });
            for (const impl of Object.values(FamilyImplementation)) {
                const measurement = measurements.find((candidate) => candidate.name === impl);
                ROWS.push({
                    family,
                    mode,
                    impl,
                    linesTotal: prepared.linesTotal,
                    linesUsed: measurement ? prepared.linesUsed : 0,
                    nsPerLine: measurement?.nsPerLine ?? null,
                });
            }
        }
    }

    /**
     * Writes one shared result per released reference.
     *
     * @returns Written result paths.
     */
    public static async writeReports(): Promise<string[]> {
        const after = loadavg();
        const method = FamilyBenchmark.method();
        const metadata = ReportMetadata.collectNode({
            packageRoot: PACKAGE_ROOT,
            distPath: DIST_PATH,
            refs: { v4: '4.2.1', v5: '5.0.1' },
            corpus: STORE.corpusMetadata(),
            method,
            commandLine: process.argv,
            load: { before: LOAD_BEFORE, after },
        });
        metadata.measurementId = randomUUID();
        const directory = path.join(PACKAGE_ROOT, '.perf', 'results');
        await mkdir(directory, { recursive: true });
        const timestamp = metadata.recordedAt.replaceAll(/[:.]/g, '-');
        const paths: string[] = [];
        for (const reference of [FamilyImplementation.V4, FamilyImplementation.V5]) {
            const cells = FamilyBenchmark.cells(reference);
            const result = PerformanceReport.create(metadata, cells);
            const basename = `families-${reference}-${timestamp}-${result.meta.distSha256.slice(0, 12)}`;
            const json = path.join(directory, `${basename}.json`);
            const markdown = path.join(directory, `${basename}.md`);
            // JSON and Markdown are two views of the same shared result.
            // eslint-disable-next-line no-await-in-loop
            await Promise.all([
                writeFile(json, `${JSON.stringify(result, null, 2)}\n`),
                writeFile(markdown, PerformanceReport.markdownResult(result)),
            ]);
            paths.push(json, markdown);
        }
        return paths;
    }

    /**
     * Returns measured and unavailable row counts for the smoke summary.
     *
     * @returns Result counts without timing claims.
     */
    public static summary(): { measured: number; unavailable: number } {
        return {
            measured: ROWS.filter((row) => row.nsPerLine !== null).length,
            unavailable: ROWS.filter((row) => row.nsPerLine === null).length,
        };
    }

    /**
     * Returns the common measurement method.
     *
     * @returns Shared result method metadata.
     */
    private static method(): PerformanceMethod {
        return {
            statistic: PerformanceStatistic.ChunkMinimum,
            runtime: RuntimeKind.Node,
            processes: 1,
            rounds: ROUNDS,
            warmupPasses: MINIMUM_WARMUP_PASSES,
            warmupMs: MINIMUM_WARMUP_NS / 1e6,
            chunkTargetMs: NODE_CHUNK_TARGET_NS / 1e6,
            mode: PerformanceWorkload.FamilyMatrix,
            parserReuse: true,
            inputPreparation: InputPreparation.OutsideTiming,
            processModel: ProcessModel.Sequential,
        };
    }

    /**
     * Prepares structural, parse, location, or generation variants.
     *
     * @param family Family or overlay identifier.
     * @param mode Measured operation.
     *
     * @returns Common input count and timed variants.
     */
    private static prepare(family: BenchmarkFamily, mode: FamilyMode): PreparedFamilyMode {
        const dataset = STORE.family(family);
        if (mode === FamilyMode.Structural) {
            return FamilyBenchmark.prepareStructural(dataset);
        }
        if (mode === FamilyMode.Generate) {
            return FamilyBenchmark.prepareGenerate(dataset);
        }
        return FamilyBenchmark.prepareParse(dataset, mode === FamilyMode.ParseLocations);
    }

    /**
     * Prepares current-only structural parsing. Released parsers have no structural API.
     *
     * @param dataset Frozen input lines.
     *
     * @returns Current structural variant.
     */
    private static prepareStructural(dataset: string[]): PreparedFamilyMode {
        const setup = new AGTREE.RuleParserPipeline();
        const lines = dataset.filter((line) => {
            try {
                setup.parseStructural(line, CURRENT_OPTIONS);
                return true;
            } catch {
                return false;
            }
        });
        const parser = new AGTREE.RuleParserPipeline();
        return {
            linesTotal: dataset.length,
            linesUsed: lines.length,
            variants: lines.length > 0 ? {
                [FamilyImplementation.Current]: {
                    size: lines.length,
                    run: (from, to) => {
                        let sink = 0;
                        for (let index = from; index < to; index += 1) {
                            sink += parser.parseStructural(lines[index], CURRENT_OPTIONS).kind + 1;
                        }
                        return sink;
                    },
                },
            } : {},
        };
    }

    /**
     * Prepares full parsing with or without locations.
     *
     * @param dataset Frozen input lines.
     * @param locations Whether source locations are included.
     *
     * @returns Current, v4, and v5 parse variants.
     */
    private static prepareParse(dataset: string[], locations: boolean): PreparedFamilyMode {
        const currentOptions = { ...CURRENT_OPTIONS, isLocIncluded: locations };
        const v4Options = { ...V4_OPTIONS, isLocIncluded: locations };
        const v5Options = { ...V5_OPTIONS, isLocIncluded: locations };
        const setup = new AGTREE.RuleParserPipeline();
        const lines = dataset.filter((line) => {
            try {
                setup.parse(line, currentOptions);
                AGTreeV4.RuleParser.parse(line, v4Options);
                AGTreeV5.RuleParser.parse(line, v5Options);
                return true;
            } catch {
                return false;
            }
        });
        const parser = new AGTREE.RuleParserPipeline();
        const variants: Record<string, InterleaveVariant> = {};
        if (lines.length > 0) {
            variants[FamilyImplementation.Current] = {
                size: lines.length,
                run: (from, to) => {
                    let sink = 0;
                    for (let index = from; index < to; index += 1) {
                        const rule = parser.parse(lines[index], currentOptions);
                        sink += (rule.start ?? 0) + 1;
                    }
                    return sink;
                },
            };
            variants[FamilyImplementation.V4] = FamilyBenchmark.parseVariant(lines, (line) => (
                AGTreeV4.RuleParser.parse(line, v4Options)
            ));
            variants[FamilyImplementation.V5] = FamilyBenchmark.parseVariant(lines, (line) => (
                AGTreeV5.RuleParser.parse(line, v5Options)
            ));
        }
        return { linesTotal: dataset.length, linesUsed: lines.length, variants };
    }

    /**
     * Creates one released-parser range loop.
     *
     * @param lines Common accepted input.
     * @param parse Released parse function.
     *
     * @returns Observable parse variant.
     */
    private static parseVariant(lines: string[], parse: (line: string) => { start?: number }): InterleaveVariant {
        return {
            size: lines.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    sink += (parse(lines[index]).start ?? 0) + 1;
                }
                return sink;
            },
        };
    }

    /**
     * Prepares AST generation after all parsing and acceptance work.
     *
     * @param dataset Frozen input lines.
     *
     * @returns Current, v4, and v5 generation variants.
     */
    private static prepareGenerate(dataset: string[]): PreparedFamilyMode {
        const parser = new AGTREE.RuleParserPipeline();
        const currentNodes: AnyRule[] = [];
        const v4Nodes: Parameters<typeof AGTreeV4.RuleGenerator.generate>[0][] = [];
        const v5Nodes: Parameters<typeof AGTreeV5.RuleGenerator.generate>[0][] = [];
        let linesUsed = 0;
        for (const line of dataset) {
            try {
                const current = parser.parse(line, CURRENT_OPTIONS);
                const v4 = AGTreeV4.RuleParser.parse(line, V4_OPTIONS);
                const v5 = AGTreeV5.RuleParser.parse(line, V5_OPTIONS);
                AGTREE.RuleGenerator.generate(current);
                AGTreeV4.RuleGenerator.generate(v4);
                AGTreeV5.RuleGenerator.generate(v5);
                currentNodes.push(current);
                v4Nodes.push(v4);
                v5Nodes.push(v5);
                linesUsed += 1;
            } catch {
                // Lines rejected by any implementation are excluded before timing.
            }
        }
        const variants: Record<string, InterleaveVariant> = {};
        if (linesUsed > 0) {
            variants[FamilyImplementation.Current] = FamilyBenchmark.generateVariant(
                currentNodes,
                (node) => AGTREE.RuleGenerator.generate(node),
            );
            variants[FamilyImplementation.V4] = FamilyBenchmark.generateVariant(
                v4Nodes,
                (node) => AGTreeV4.RuleGenerator.generate(node),
            );
            variants[FamilyImplementation.V5] = FamilyBenchmark.generateVariant(
                v5Nodes,
                (node) => AGTreeV5.RuleGenerator.generate(node),
            );
        }
        return { linesTotal: dataset.length, linesUsed, variants };
    }

    /**
     * Creates one generation range loop over precomputed AST nodes.
     *
     * @param nodes Common accepted AST nodes.
     * @param generate Implementation generator.
     *
     * @returns Observable generation variant.
     */
    private static generateVariant<Node>(
        nodes: Node[],
        generate: (node: Node) => string,
    ): InterleaveVariant {
        return {
            size: nodes.length,
            run: (from, to) => {
                let sink = 0;
                for (let index = from; index < to; index += 1) {
                    sink += generate(nodes[index]).length + 1;
                }
                return sink;
            },
        };
    }

    /**
     * Converts measured rows to one reference-specific shared result.
     *
     * @param reference Released implementation.
     *
     * @returns Reference and current cells in family order.
     */
    private static cells(reference: FamilyImplementation): PerformanceCell[] {
        const cells: PerformanceCell[] = [];
        for (const family of REQUESTED_FAMILIES) {
            for (const mode of Object.values(FamilyMode)) {
                const referenceRow = FamilyBenchmark.row(family, mode, reference);
                const currentRow = FamilyBenchmark.row(family, mode, FamilyImplementation.Current);
                cells.push(
                    FamilyBenchmark.cell(referenceRow, currentRow, false),
                    FamilyBenchmark.cell(currentRow, referenceRow, true),
                );
            }
        }
        return cells;
    }

    /**
     * Finds one prepared result row.
     *
     * @param family Family or overlay identifier.
     * @param mode Measured operation.
     * @param impl Implementation label.
     *
     * @returns Matching result row.
     */
    private static row(
        family: BenchmarkFamily,
        mode: FamilyMode,
        impl: FamilyImplementation,
    ): FamilyBenchmarkRow {
        const row = ROWS.find((candidate) => candidate.family === family
            && candidate.mode === mode && candidate.impl === impl);
        if (!row) {
            throw new Error(`Missing family result: ${family}/${mode}/${impl}`);
        }
        return row;
    }

    /**
     * Creates one shared cell and a same-process ratio when available.
     *
     * @param row Cell implementation row.
     * @param referenceRow Reference implementation row.
     * @param ratio Whether this cell is the current head.
     *
     * @returns Shared performance cell.
     */
    private static cell(
        row: FamilyBenchmarkRow,
        referenceRow: FamilyBenchmarkRow,
        ratio: boolean,
    ): PerformanceCell {
        const available = row.nsPerLine !== null;
        const referenceAvailable = referenceRow.nsPerLine !== null && referenceRow.nsPerLine > 0;
        const value = row.nsPerLine ?? 0;
        const cell: PerformanceCell = {
            family: row.family,
            list: BenchmarkList.Frozen,
            workload: row.mode,
            impl: row.impl,
            linesTotal: row.linesTotal,
            linesUsed: row.linesUsed,
            nsPerLine: { min: value, median: value, procMin: [value] },
            status: available ? PerformanceCellStatus.Ok : PerformanceCellStatus.Unavailable,
            note: available
                ? 'single-process interleaved Vitest sample; no performance claim'
                : 'operation unavailable or no commonly accepted lines',
        };
        if (ratio && available && referenceAvailable) {
            const calculated = value / referenceRow.nsPerLine!;
            cell.ratioTo = {
                impl: referenceRow.impl,
                median: calculated,
                min: calculated,
                max: calculated,
                procRatios: [calculated],
            };
        }
        return cell;
    }
}

const REQUESTED_FAMILIES = FamilyBenchmark.requestedFamilies();
const ROUNDS = FamilyBenchmark.requestedRounds();

for (const family of REQUESTED_FAMILIES) {
    test(`AGTree family ${family}`, async ({ bench, task }) => {
        Object.assign(task.meta, { env: FamilyBenchmark.taskEnvironment() });
        await FamilyBenchmark.run(family, bench);
    }, 600_000);
}

afterAll(async () => {
    await FamilyBenchmarkCompletion.finish(
        ROWS.length,
        REQUESTED_FAMILIES.length * Object.values(FamilyMode).length * Object.values(FamilyImplementation).length,
        async () => {
            const results = await FamilyBenchmark.writeReports();
            process.stdout.write(`${JSON.stringify({
                status: 'ok',
                ...FamilyBenchmark.summary(),
                results,
                load: { before: LOAD_BEFORE, after: loadavg() },
                note: 'Smoke or development data only. No performance claim is made on this machine.',
            })}\n`);
        },
    );
});
