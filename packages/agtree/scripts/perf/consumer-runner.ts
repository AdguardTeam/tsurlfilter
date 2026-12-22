import { build } from 'esbuild';

import type { CorpusMetadata } from '../shared/report-metadata';

import { type AllocationEnvironment, AllocationMeasurement } from './allocation';
import { type ConsumerApi, ConsumerApis, ConsumerEntry } from './consumer-api';
import { ConsumerEntries } from './consumer-entries';
import { ConsumerFixtures } from './consumer-fixtures';
import type { ConsumerInputs } from './consumer-input';
import type { ConsumerLoop } from './consumer-loops';
import { ConsumerRows } from './consumer-rows';
import { CONSUMER_ROWS, type ConsumerRow, ConsumerScenario } from './consumer-scenarios';
import { ChunkMeasurement, type MeasurementOptions } from './measurement';
import { NodeGcMonitor } from './node-runtime';
import { PipelineCells } from './pipeline';
import { type PerformanceCell, PerformanceCellStatus } from './report';
import { RuntimeMetrics, type RuntimeMetricSummary } from './runtime-metrics';

/**
 * Lines that one allocation pass covers at least. The heap reader itself
 * allocates a few hundred bytes, which would dominate a one-line pass.
 */
const MINIMUM_ALLOCATION_LINES = 2000;

/**
 * Retaining passes before retention is measured. They compile the code that
 * creates instances, so code growth is not counted as retained memory.
 */
const RETENTION_WARMUP_PASSES = 4;

/**
 * Known buffer kept with every retained sample and subtracted afterwards. Rows
 * that keep almost nothing would otherwise fail on small negative heap changes.
 */
const RETENTION_BALLAST_BYTES = 1024 * 1024;

/**
 * Largest negative retention that counts as heap noise and is reported as zero.
 */
const RETENTION_NOISE_BYTES = 64 * 1024;

/**
 * Serializable configuration of one consumer process.
 */
export interface ConsumerRunnerConfiguration {
    /**
     * AGTree package root with the committed fixtures.
     */
    packageRoot: string;

    /**
     * Built AGTree root entry point.
     */
    distPath: string;

    /**
     * Requested scenarios.
     */
    scenarios: ConsumerScenario[];

    /**
     * Maximum lines per selection.
     */
    maxLines: number;

    /**
     * Timing rounds.
     */
    rounds: number;

    /**
     * Allocation and retention samples per row.
     */
    passes: number;
}

/**
 * Cells and corpus metadata of one process.
 */
export interface ConsumerRunResult {
    /**
     * Measured, invalid, and unavailable cells.
     */
    cells: PerformanceCell[];

    /**
     * Input metadata.
     */
    corpus: CorpusMetadata[];
}

/**
 * Replaceable runtime of the row measurement.
 */
export interface ConsumerRuntime {
    /**
     * Heap and GC operations.
     */
    environment: AllocationEnvironment;

    /**
     * Clock and warm-up limits. Rounds and chunk size come from the row.
     */
    timing: Omit<MeasurementOptions, 'rounds' | 'chunkSize'>;
}

/**
 * Measures the consumer scenarios in one process.
 */
export class ConsumerRunner {
    /**
     * Loads a built artifact and measures every requested row.
     *
     * @param configuration Artifact and measurement limits.
     *
     * @returns Cells and input metadata.
     */
    public static async run(configuration: ConsumerRunnerConfiguration): Promise<ConsumerRunResult> {
        const monitor = new NodeGcMonitor();
        try {
            NodeGcMonitor.assertAllocationFlags();
            const api = await ConsumerEntries.load(configuration.distPath);
            const prepared = ConsumerFixtures.load(configuration.packageRoot, configuration.maxLines);
            const environment = ConsumerRunner.withArrayBuffers(monitor.allocationEnvironment());
            await AllocationMeasurement.warmUp(environment);
            const cells = await ConsumerRunner.measure(api, prepared, configuration, {
                environment,
                timing: { now: process.hrtime.bigint },
            });
            await ConsumerRunner.noteAstModules(cells, configuration.distPath);
            return { cells, corpus: ConsumerFixtures.metadata(prepared.selections) };
        } finally {
            monitor.disconnect();
        }
    }

    /**
     * Measures available rows and records why the others are unavailable.
     *
     * @param api Loaded public namespaces.
     * @param prepared Prepared inputs.
     * @param options Requested scenarios and sample counts.
     * @param runtime Heap operations and clock.
     *
     * @returns One cell per requested row.
     */
    public static async measure(
        api: ConsumerApi,
        prepared: ConsumerInputs,
        options: Pick<ConsumerRunnerConfiguration, 'scenarios' | 'rounds' | 'passes'>,
        runtime: ConsumerRuntime,
    ): Promise<PerformanceCell[]> {
        const cells: PerformanceCell[] = [];
        for (const row of CONSUMER_ROWS.filter((item) => options.scenarios.includes(item.scenario))) {
            const { size } = prepared.inputs[row.input];
            try {
                const missing = ConsumerApis.missing(api, row.requires);
                cells.push(missing.length > 0
                    ? PipelineCells.unavailable({
                        family: row.scenario,
                        list: row.input,
                        layer: row.workload,
                        linesTotal: size,
                        linesUsed: size,
                        note: ConsumerRows.unavailableNote(missing),
                    })
                    // Rows run one after another, so they do not compete for the processor.
                    // eslint-disable-next-line no-await-in-loop
                    : await ConsumerRunner.measureRow(row, api, prepared, options, runtime));
            } catch (error) {
                const reason = error instanceof Error ? error.message : String(error);
                cells.push({
                    ...ConsumerRunner.cell(row, size, 0),
                    status: PerformanceCellStatus.Invalid,
                    note: reason,
                });
            }
        }
        return cells;
    }

    /**
     * Measures time, allocation, and retention of one available row.
     *
     * @param row Scenario row.
     * @param api Loaded public namespaces.
     * @param prepared Prepared inputs.
     * @param options Sample counts.
     * @param runtime Heap operations and clock.
     *
     * @returns Measured cell.
     */
    private static async measureRow(
        row: ConsumerRow,
        api: ConsumerApi,
        prepared: ConsumerInputs,
        options: Pick<ConsumerRunnerConfiguration, 'rounds' | 'passes'>,
        runtime: ConsumerRuntime,
    ): Promise<PerformanceCell> {
        const {
            loop, size, chunkSize, note,
        } = ConsumerRows.prepare(row, api, prepared);
        const [timing] = ChunkMeasurement.measure([{ name: row.workload, size, run: loop.run }], {
            ...runtime.timing,
            rounds: options.rounds,
            chunkSize,
        });
        const repeats = Math.ceil(MINIMUM_ALLOCATION_LINES / size);
        const allocation = await AllocationMeasurement.measure({
            ...runtime.environment,
            run: () => {
                let sink = 0;
                for (let index = 0; index < repeats; index += 1) {
                    sink += loop.run(0, size);
                }
                return sink;
            },
            lines: size * repeats,
            passes: options.passes,
        });
        const retainedBytesPerLine = await ConsumerRunner.measureRetention(
            loop,
            size,
            options.passes,
            runtime.environment,
        );
        return {
            ...ConsumerRunner.cell(row, size, timing.nsPerLine),
            allocation: { ...allocation, retainedBytesPerLine },
            status: PerformanceCellStatus.Ok,
            note,
        };
    }

    /**
     * Measures the memory of new instances and kept results after one pass.
     *
     * @param loop Compiled row.
     * @param lines Input lines.
     * @param passes Required samples.
     * @param environment Heap and GC operations.
     *
     * @returns Retained bytes per line, zero when below the heap noise.
     */
    private static async measureRetention(
        loop: ConsumerLoop,
        lines: number,
        passes: number,
        environment: AllocationEnvironment,
    ): Promise<RuntimeMetricSummary> {
        for (let index = 0; index < RETENTION_WARMUP_PASSES; index += 1) {
            loop.retain();
            loop.drop();
        }
        const holder: { ballast: ArrayBuffer | null } = { ballast: null };
        const { retainedBytesPerLine } = await AllocationMeasurement.measureRetained({
            ...environment,
            prepareRetention: loop.prepareRetention,
            retain: () => {
                holder.ballast = new ArrayBuffer(RETENTION_BALLAST_BYTES);
                return loop.retain();
            },
            drop: () => {
                holder.ballast = null;
                loop.drop();
            },
            lines,
            passes: passes + 1,
        });
        // Background compilation can still finish in the first sample, so that sample is dropped.
        return RuntimeMetrics.summarize(retainedBytesPerLine.samples.slice(1).map((sample) => {
            const bytes = sample * lines - RETENTION_BALLAST_BYTES;
            if (bytes < -RETENTION_NOISE_BYTES) {
                throw new Error(`Retention is ${Math.round(-bytes)} bytes below the known buffer`);
            }
            return Math.max(0, bytes) / lines;
        }));
    }

    /**
     * Creates the shared part of a measured cell.
     *
     * @param row Scenario row.
     * @param size Input lines.
     * @param cost Cost per line in nanoseconds.
     *
     * @returns Cell identity, line counts, and cost.
     */
    private static cell(
        row: ConsumerRow,
        size: number,
        cost: number,
    ): Omit<PerformanceCell, 'status' | 'note'> {
        return {
            family: row.scenario,
            list: row.input,
            workload: row.workload,
            impl: 'current',
            linesTotal: size,
            linesUsed: size,
            nsPerLine: {
                min: cost, median: cost, max: cost, procMin: [cost],
            },
        };
    }

    /**
     * Adds array buffers to the V8 heap size. Parser records and compiled
     * records are typed arrays, whose memory is outside the V8 heap.
     *
     * @param environment Node heap operations.
     *
     * @returns Heap operations that include array buffers.
     */
    private static withArrayBuffers(environment: AllocationEnvironment): AllocationEnvironment {
        return {
            ...environment,
            heapUsed: () => environment.heapUsed() + process.memoryUsage().arrayBuffers,
        };
    }

    /**
     * Records how many AST builder modules the structural converter can reach.
     *
     * No reachable builder proves that conversion builds no AST node. The public
     * API has no node counter, so a reachable builder leaves the count unknown.
     *
     * @param cells Measured cells, updated in place.
     * @param distPath Built root entry point.
     */
    private static async noteAstModules(cells: PerformanceCell[], distPath: string): Promise<void> {
        const structural = cells.filter((cell) => cell.family === ConsumerScenario.Conversion
            && cell.status === PerformanceCellStatus.Ok
            && !cell.workload.includes('/'));
        const converter = ConsumerEntries.resolve(distPath)[ConsumerEntry.Converter];
        if (structural.length === 0 || !converter) {
            return;
        }
        const names = ['StructuralConverter', 'ListConversionBuilder'];
        const modules = await ConsumerRunner.countAstModules(converter, names);
        for (const cell of structural) {
            cell.note += modules === 0
                ? '; 0 AST nodes (no AST builder module is reachable)'
                : `; AST node count unknown (${modules} AST builder modules are reachable)`;
        }
    }

    /**
     * Counts AST builder modules kept in a tree-shaken bundle of named exports.
     *
     * @param entryFile Built entry file.
     * @param names Imported names.
     *
     * @returns Number of AST builder modules with emitted code.
     */
    public static async countAstModules(entryFile: string, names: readonly string[]): Promise<number> {
        const { metafile } = await build({
            stdin: {
                contents: `export { ${names.join(', ')} } from ${JSON.stringify(entryFile)};`,
                resolveDir: process.cwd(),
            },
            bundle: true,
            format: 'esm',
            platform: 'node',
            write: false,
            metafile: true,
            logLevel: 'silent',
        });
        return Object.values(metafile.outputs)
            .flatMap((output) => Object.entries(output.inputs))
            .filter(([file, { bytesInOutput }]) => bytesInOutput > 0 && /(?:^|\/)(?:ast-builder|ast)\//.test(file))
            .length;
    }
}
