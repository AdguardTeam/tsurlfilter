import { BenchmarkFamily, BenchmarkList } from './datasets';
import { ExternalObservationKind, type ExternalPerformanceCell, ExternalUnit } from './external-report';
import { ChunkMeasurement, MINIMUM_WARMUP_NS, MINIMUM_WARMUP_PASSES } from './measurement';
import { ImplementationRole } from './method';
import { PerformanceCellStatus } from './report';
import { PerformanceStatistics, PerformanceVerdict, RuntimeKind } from './statistics';

/**
 * Downstream operations measured independently.
 */
export enum DownstreamStage {
    FilterList = 'filter-list',
    EngineFromText = 'engine-create-text',
    EngineFromList = 'engine-create-list',
    Materialization = 'materialization',
    Replay = 'replay',
}

/**
 * Requests replayed against the engine of the complete list. The count does not depend on the list, because one
 * request can take more than ten milliseconds on a large list.
 */
export const REPLAY_REQUEST_COUNT = 100;

/**
 * Memory workloads measured in dedicated fresh processes.
 */
export enum DownstreamMemoryWorkload {
    Peak = 'memory-peak',
    Allocated = 'memory-allocated',
    Retained = 'memory-retained',
    HeldAfterDrop = 'memory-held-after-drop',
}

/**
 * Count workloads emitted beside the five timing stages.
 */
export enum DownstreamCountWorkload {
    EngineBuildStructural = 'engine-build-structural-parses',
    EngineBuildAst = 'engine-build-ast-builds',
}

/**
 * Parser counters captured during one engine build.
 */
export interface DownstreamParserCounts {
    /**
     * Structural parser calls, or null when the released API has no counter.
     */
    structuralParses: number | null;

    /**
     * AST-building parser calls, or null when no compatible counter exists.
     */
    astBuilds: number | null;
}

/**
 * Counter groups captured outside timing loops.
 */
export interface DownstreamCounterResult {
    /**
     * Counts for engine creation from a pre-converted list.
     */
    engineBuild: DownstreamParserCounts;

    /**
     * Number of parser methods patched for this measurement.
     */
    matchedTargets?: number;
}

/**
 * Synthetic or built-artifact engine adapter used by the stage core.
 */
export interface DownstreamAdapter {
    /**
     * Prepares one stage and range outside the measured region. The range selects lines, or requests in the
     * replay stage.
     */
    prepare: (stage: DownstreamStage, lines: readonly string[], from: number, to: number) => unknown;

    /**
     * Runs one prepared stage and returns an observable checksum.
     */
    run: (prepared: unknown) => number;

    /**
     * Measures parser counts without including timing warm-up calls.
     */
    measureCounts: (lines: readonly string[]) => DownstreamCounterResult;
}

/**
 * One available or unavailable implementation.
 */
export interface DownstreamImplementation {
    /**
     * Implementation label, normally base or head.
     */
    name: string;

    /**
     * Compatible engine adapter.
     */
    adapter?: DownstreamAdapter;

    /**
     * Explicit reason when the engine API cannot be imported.
     */
    unavailableNote?: string;
}

/**
 * Downstream stage measurement options.
 */
export interface DownstreamMeasureOptions {
    /**
     * Shared prepared source lines.
     */
    lines: readonly string[];

    /**
     * Implementations measured in rotating rounds.
     */
    implementations: readonly DownstreamImplementation[];

    /**
     * Rotating rounds per process.
     */
    rounds: number;

    /**
     * Injectable nanosecond clock.
     */
    now?: () => bigint;

    /**
     * Warm-up pass override for synthetic tests.
     */
    warmupPasses?: number;

    /**
     * Warm-up duration override for synthetic tests.
     */
    warmupNs?: number;
}

/**
 * One timing sample from one process.
 */
export interface DownstreamTimingSample {
    /**
     * Rule family.
     */
    family: string;

    /**
     * Corpus list.
     */
    list: string;

    /**
     * Downstream stage.
     */
    workload: DownstreamStage;

    /**
     * Implementation label.
     */
    impl: string;

    /**
     * Total input lines, or replayed requests in the replay stage.
     */
    linesTotal: number;

    /**
     * Input lines supplied to the engine, or replayed requests in the replay stage.
     */
    linesUsed: number;

    /**
     * Chunk-minimum cost per line, or per request in the replay stage. Null for an unavailable API.
     */
    nsPerLine: number | null;

    /**
     * Observed warm-up passes.
     */
    warmupPasses: number;

    /**
     * Same-stage reference implementation.
     */
    referenceImpl?: string;

    /**
     * Explicit unavailable reason.
     */
    note: string;
}

/**
 * One parser counter sample from one process.
 */
export interface DownstreamObservationSample {
    /**
     * Rule family.
     */
    family: string;

    /**
     * Corpus list.
     */
    list: string;

    /**
     * Counter workload.
     */
    workload: DownstreamCountWorkload;

    /**
     * Implementation label.
     */
    impl: string;

    /**
     * Counter kind.
     */
    kind: ExternalObservationKind.StructuralParses | ExternalObservationKind.AstBuilds;

    /**
     * Measured count, or null when the API has no compatible counter.
     */
    value: number | null;

    /**
     * Total input lines.
     */
    linesTotal: number;

    /**
     * Input lines supplied to the engine.
     */
    linesUsed: number;

    /**
     * Counter source or unavailable reason.
     */
    note: string;
}

/**
 * Complete output from one downstream timing process.
 */
export interface DownstreamProcessResult {
    /**
     * Timing cells for all stages.
     */
    timings: DownstreamTimingSample[];

    /**
     * Parser counter cells.
     */
    observations: DownstreamObservationSample[];

    /**
     * Measured graph fingerprints and four-entry redirect evidence.
     */
    graphs?: DownstreamGraphEvidence[];
}

/**
 * Public identity evidence for one measured engine graph.
 */
export interface DownstreamGraphEvidence {
    /**
     * Base or head role.
     */
    role: ImplementationRole;

    /**
     * SHA-256 over every built JavaScript file of the engine and of AGTree.
     */
    graphSha256: string;

    /**
     * Resolved URL for each required AGTree import.
     */
    redirects: Record<string, string>;

    /**
     * Actual engine importer for each redirect.
     */
    importers: Record<string, string>;
}

/**
 * Named memory sample from a dedicated fresh process.
 */
export interface DownstreamMemoryProcessResult {
    /**
     * Implementation label.
     */
    impl: string;

    /**
     * Rule family.
     */
    family: string;

    /**
     * Corpus list.
     */
    list: string;

    /**
     * Total input lines.
     */
    linesTotal: number;

    /**
     * Input lines supplied to the engine.
     */
    linesUsed: number;

    /**
     * Maximum sampled heap growth.
     */
    peakBytes: number;

    /**
     * Reachable heap growth after materialization.
     */
    retainedBytes: number;

    /**
     * Heap growth after dropping the engine.
     */
    heldAfterDropBytes: number;

    /**
     * Cumulative allocation, or null when unavailable.
     */
    allocatedBytes: number | null;
}

/**
 * Measures and aggregates built downstream engine stacks.
 */
export class DownstreamBenchmark {
    /**
     * Measures every downstream stage with prepared inputs and observable sinks.
     *
     * @param options Inputs, implementations, and synthetic test clock.
     *
     * @returns Per-process timing and counter samples.
     */
    public static measure(options: DownstreamMeasureOptions): DownstreamProcessResult {
        if (options.lines.length === 0 || options.implementations.length === 0) {
            throw new Error('Downstream measurement requires lines and implementations');
        }
        const timings: DownstreamTimingSample[] = [];
        const observations: DownstreamObservationSample[] = [];
        for (const stage of Object.values(DownstreamStage)) {
            const preparedByImplementation = new Map<string, unknown>();
            const isReplay = stage === DownstreamStage.Replay;
            const size = isReplay ? REPLAY_REQUEST_COUNT : options.lines.length;
            const available = options.implementations.filter((item) => item.adapter !== undefined);
            const measurements = available.length === 0 ? [] : ChunkMeasurement.measure(available.map((item) => ({
                name: item.name,
                size,
                prepare: (from, to) => {
                    const adapter = item.adapter as DownstreamAdapter;
                    const prepared = adapter.prepare(stage, options.lines, from, to);
                    preparedByImplementation.set(item.name, prepared);
                },
                run: () => {
                    const prepared = preparedByImplementation.get(item.name);
                    return (item.adapter as DownstreamAdapter).run(prepared);
                },
            })), {
                rounds: options.rounds,
                now: options.now,
                warmupPasses: options.warmupPasses ?? MINIMUM_WARMUP_PASSES,
                warmupNs: options.warmupNs ?? MINIMUM_WARMUP_NS,
            });
            const byName = new Map(measurements.map((measurement) => [measurement.name, measurement]));
            for (const item of options.implementations) {
                const measurement = byName.get(item.name);
                timings.push({
                    family: BenchmarkFamily.All,
                    list: BenchmarkList.AdGuardBase,
                    workload: stage,
                    impl: item.name,
                    linesTotal: size,
                    linesUsed: item.adapter ? size : 0,
                    nsPerLine: measurement?.nsPerLine ?? null,
                    warmupPasses: measurement?.warmupPasses ?? 0,
                    referenceImpl: item.name === ImplementationRole.Head ? ImplementationRole.Base : undefined,
                    note: item.unavailableNote ?? (isReplay
                        ? `${stage} chunk-minimum per request; ${size} requests, ${options.lines.length} engine lines`
                        : `${stage} chunk-minimum`),
                });
            }
            if (measurements.some((measurement) => measurement.sink === 0)) {
                throw new Error(`No observable downstream result for ${stage}`);
            }
        }
        for (const item of options.implementations) {
            const counts = item.adapter?.measureCounts(options.lines);
            const values: Array<[
                ExternalObservationKind.StructuralParses | ExternalObservationKind.AstBuilds,
                DownstreamCountWorkload,
                number | null,
            ]> = [
                [
                    ExternalObservationKind.StructuralParses,
                    DownstreamCountWorkload.EngineBuildStructural,
                    counts?.engineBuild.structuralParses ?? null,
                ],
                [
                    ExternalObservationKind.AstBuilds,
                    DownstreamCountWorkload.EngineBuildAst,
                    counts?.engineBuild.astBuilds ?? null,
                ],
            ];
            for (const [kind, workload, value] of values) {
                observations.push({
                    family: BenchmarkFamily.All,
                    list: BenchmarkList.AdGuardBase,
                    workload,
                    impl: item.name,
                    kind,
                    value,
                    linesTotal: options.lines.length,
                    linesUsed: item.adapter ? options.lines.length : 0,
                    note: item.unavailableNote ?? (value === null
                        ? `${kind} is not exposed by this AGTree API`
                        : `${kind} during engine build; ${counts?.matchedTargets ?? 0} instrumentation targets`),
                });
            }
        }
        return { timings, observations };
    }

    /**
     * Aggregates process samples and pairs ratios only within one stage.
     *
     * @param results Independent timing process results.
     * @param rounds Rotating rounds in each process.
     *
     * @returns Shared external timing and counter cells.
     */
    public static aggregate(results: readonly DownstreamProcessResult[], rounds: number): ExternalPerformanceCell[] {
        if (results.length === 0) {
            throw new Error('At least one downstream process is required');
        }
        const cells: ExternalPerformanceCell[] = [];
        const firstTiming = results[0].timings;
        for (const first of firstTiming) {
            const samples = results.map((result) => DownstreamBenchmark.findTiming(result, first));
            const base = DownstreamBenchmark.baseCell(first);
            if (first.nsPerLine === null) {
                cells.push({
                    ...base,
                    linesUsed: 0,
                    nsPerLine: null,
                    status: PerformanceCellStatus.Unavailable,
                    note: first.note,
                });
                continue;
            }
            const values = samples.map((sample) => DownstreamBenchmark.requireTiming(sample));
            const referenceSamples = first.referenceImpl
                ? results.map((result) => result.timings.find((cell) => (
                    cell.workload === first.workload && cell.impl === first.referenceImpl
                )))
                : [];
            const canPair = first.referenceImpl !== undefined
                && referenceSamples.every((sample) => sample?.nsPerLine !== null && sample !== undefined);
            let ratioTo: ExternalPerformanceCell['ratioTo'];
            let status = PerformanceCellStatus.Ok;
            let { note } = first;
            if (canPair) {
                const ratios = values.map((value, index) => value / (referenceSamples[index]?.nsPerLine as number));
                const decision = PerformanceStatistics.ratioVerdict(ratios, {
                    processes: results.length,
                    rounds,
                    runtime: RuntimeKind.Node,
                });
                ratioTo = {
                    impl: first.referenceImpl as string,
                    median: decision.median,
                    min: decision.min,
                    max: decision.max,
                    procRatios: ratios,
                };
                note = `${first.note}; ${decision.verdict}; range ${decision.range.toFixed(4)}`;
                if (decision.verdict === PerformanceVerdict.Invalid) {
                    status = PerformanceCellStatus.Invalid;
                } else if (decision.verdict === PerformanceVerdict.Inconclusive) {
                    status = PerformanceCellStatus.Partial;
                }
            }
            cells.push({
                ...base,
                nsPerLine: PerformanceStatistics.absolute(values),
                ratioTo,
                status,
                note,
            });
        }
        for (const first of results[0].observations) {
            const samples = results.map((result) => DownstreamBenchmark.findObservation(result, first));
            const base = DownstreamBenchmark.baseCell(first);
            if (first.value === null) {
                cells.push({
                    ...base,
                    linesUsed: 0,
                    nsPerLine: null,
                    status: PerformanceCellStatus.Unavailable,
                    note: first.note,
                });
                continue;
            }
            const values = samples.map((sample) => {
                if (sample.value === null) {
                    throw new Error(`Inconsistent counter availability for ${first.impl}/${first.kind}`);
                }
                return sample.value;
            });
            cells.push({
                ...base,
                nsPerLine: null,
                observation: DownstreamBenchmark.observation(first.kind, values),
                status: PerformanceCellStatus.Ok,
                note: first.note,
            });
        }
        return cells;
    }

    /**
     * Aggregates dedicated fresh-process memory samples.
     *
     * @param results Memory process results.
     *
     * @returns Absolute memory cells with ranges.
     */
    public static aggregateMemory(results: readonly DownstreamMemoryProcessResult[]): ExternalPerformanceCell[] {
        if (results.length === 0) {
            return [];
        }
        const cells: ExternalPerformanceCell[] = [];
        for (const first of results.filter((result, index) => (
            results.findIndex((candidate) => candidate.impl === result.impl) === index
        ))) {
            const samples = results.filter((result) => result.impl === first.impl);
            const definitions = [
                [DownstreamMemoryWorkload.Peak, ExternalObservationKind.PeakBytes, 'peakBytes'],
                [DownstreamMemoryWorkload.Retained, ExternalObservationKind.RetainedBytes, 'retainedBytes'],
                [
                    DownstreamMemoryWorkload.HeldAfterDrop,
                    ExternalObservationKind.HeldAfterDropBytes,
                    'heldAfterDropBytes',
                ],
            ] as const;
            for (const [workload, kind, property] of definitions) {
                const values = samples.map((sample) => sample[property]);
                cells.push({
                    family: first.family,
                    list: first.list,
                    workload,
                    impl: first.impl,
                    linesTotal: first.linesTotal,
                    linesUsed: first.linesUsed,
                    nsPerLine: null,
                    observation: DownstreamBenchmark.observation(kind, values),
                    status: PerformanceCellStatus.Ok,
                    note: 'baseline-adjusted heapUsed in a fresh process',
                });
            }
            const allocatedValues = samples.map((sample) => sample.allocatedBytes);
            if (allocatedValues.every((value): value is number => value !== null)) {
                cells.push({
                    family: first.family,
                    list: first.list,
                    workload: DownstreamMemoryWorkload.Allocated,
                    impl: first.impl,
                    linesTotal: first.linesTotal,
                    linesUsed: first.linesUsed,
                    nsPerLine: null,
                    observation: DownstreamBenchmark.observation(
                        ExternalObservationKind.AllocatedBytes,
                        allocatedValues,
                    ),
                    status: PerformanceCellStatus.Ok,
                    note: 'cumulative allocated bytes in a fresh process',
                });
            } else {
                cells.push({
                    family: first.family,
                    list: first.list,
                    workload: DownstreamMemoryWorkload.Allocated,
                    impl: first.impl,
                    linesTotal: first.linesTotal,
                    linesUsed: 0,
                    nsPerLine: null,
                    status: PerformanceCellStatus.Unavailable,
                    note: `${process.version}: allocated-byte counter unavailable or inconsistent across processes`,
                });
            }
        }
        return cells;
    }

    /**
     * Creates common cell identity fields.
     *
     * @param sample Timing or counter sample.
     * @param sample.family Rule family.
     * @param sample.list Corpus list.
     * @param sample.workload Measured operation.
     * @param sample.impl Implementation label.
     * @param sample.linesTotal Total line count.
     * @param sample.linesUsed Used line count.
     *
     * @returns Shared cell fields without a metric.
     */
    private static baseCell(sample: {
        family: string;
        list: string;
        workload: string;
        impl: string;
        linesTotal: number;
        linesUsed: number;
    }): Pick<ExternalPerformanceCell, 'family' | 'list' | 'workload' | 'impl' | 'linesTotal' | 'linesUsed'> {
        return {
            family: sample.family,
            list: sample.list,
            workload: sample.workload,
            impl: sample.impl,
            linesTotal: sample.linesTotal,
            linesUsed: sample.linesUsed,
        };
    }

    /**
     * Finds the same stage and implementation in one process result.
     *
     * @param result Process result.
     * @param target First-process identity.
     *
     * @returns Matching timing sample.
     */
    private static findTiming(
        result: DownstreamProcessResult,
        target: DownstreamTimingSample,
    ): DownstreamTimingSample {
        const sample = result.timings.find((cell) => (
            cell.workload === target.workload && cell.impl === target.impl
        ));
        if (!sample) {
            throw new Error(`Missing downstream timing cell ${target.impl}/${target.workload}`);
        }
        return sample;
    }

    /**
     * Finds the same counter and implementation in one process result.
     *
     * @param result Process result.
     * @param target First-process identity.
     *
     * @returns Matching counter sample.
     */
    private static findObservation(
        result: DownstreamProcessResult,
        target: DownstreamObservationSample,
    ): DownstreamObservationSample {
        const sample = result.observations.find((cell) => (
            cell.workload === target.workload && cell.impl === target.impl && cell.kind === target.kind
        ));
        if (!sample) {
            throw new Error(`Missing downstream counter cell ${target.impl}/${target.kind}`);
        }
        return sample;
    }

    /**
     * Requires a numeric timing value with an explicit mixed-availability error.
     *
     * @param sample Timing sample.
     *
     * @returns Positive chunk-minimum cost.
     */
    private static requireTiming(sample: DownstreamTimingSample): number {
        if (sample.nsPerLine === null) {
            throw new Error(`Inconsistent timing availability for ${sample.impl}/${sample.workload}`);
        }
        return sample.nsPerLine;
    }

    /**
     * Creates an absolute observation summary.
     *
     * @param kind Observation kind.
     * @param values Per-process values.
     *
     * @returns Observation with an explicit range.
     */
    private static observation(
        kind: ExternalObservationKind,
        values: readonly number[],
    ): NonNullable<ExternalPerformanceCell['observation']> {
        const absolute = PerformanceStatistics.absolute(values);
        return {
            kind,
            unit: kind === ExternalObservationKind.StructuralParses || kind === ExternalObservationKind.AstBuilds
                ? ExternalUnit.Count
                : ExternalUnit.Bytes,
            min: absolute.min,
            median: absolute.median,
            max: Math.max(...values),
            procMin: absolute.procMin,
        };
    }
}
