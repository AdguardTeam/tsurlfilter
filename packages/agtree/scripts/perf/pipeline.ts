import type { AllocationMeasurementResult } from './allocation';
import type { PerformanceCell } from './report';
import { PerformanceCellStatus } from './report';
import { RuntimeMetrics } from './runtime-metrics';

/**
 * Pipeline layers and the two AST control workloads.
 */
export enum PipelineLayer {
    Tokenize = 'tokenize',
    Structural = 'structural',
    Parse = 'parse',
    ParseLocations = 'parse-locations',
    AstHotRecord = 'ast-from-hot-record',
    AstControl = 'ast-hot-record-control',
    AstPair = 'ast-hot-record-pair',
    Scanner = 'scanner',
    ListParse = 'list-parse',
    CompileProxy = 'compile-proxy',
    Conversion = 'conversion',
}

/**
 * Runtime observations for one pipeline workload.
 */
export interface PipelineLayerObservation {
    /**
     * Measured layer or AST control workload.
     */
    layer: PipelineLayer;

    /**
     * Composite chunk-minimum cost per line.
     */
    nsPerLine: number;

    /**
     * Number of observed warm-up passes.
     */
    warmupPasses: number;

    /**
     * Observable checksum.
     */
    sink: number;

    /**
     * GC-free allocation result.
     */
    allocation?: AllocationMeasurementResult;

    /**
     * Per-pass GC counts keyed by V8 GC kind.
     */
    gcCounts?: Record<string, number[]>;

    /**
     * Characters consumed by the main tokenizer in one complete pass.
     */
    charactersTokenized?: number;
}

/**
 * Inputs for shared pipeline cells.
 */
export interface PipelineCellsOptions {
    /**
     * Dataset family.
     */
    family: string;

    /**
     * Corpus list.
     */
    list: string;

    /**
     * Input lines before acceptance filtering.
     */
    linesTotal: number;

    /**
     * Measured input lines.
     */
    linesUsed: number;

    /**
     * Timed and runtime observations.
     */
    observations: PipelineLayerObservation[];
}

/**
 * Unavailable pipeline cell inputs.
 */
export interface UnavailablePipelineCellOptions extends Omit<PipelineCellsOptions, 'observations'> {
    /**
     * Future workload whose API is unavailable.
     */
    layer: string;

    /**
     * Reason that measurement is unavailable.
     */
    note: string;
}

/**
 * Converts pipeline observations into shared result cells.
 */
export class PipelineCells {
    /**
     * Creates absolute layer cells and derives hot-record AST cost.
     *
     * @param options Dataset and layer observations.
     *
     * @returns Shared pipeline result cells.
     */
    public static create(options: PipelineCellsOptions): PerformanceCell[] {
        if (options.linesUsed < 1 || options.linesUsed > options.linesTotal) {
            throw new Error('Pipeline cells require consistent line counts');
        }
        const control = options.observations.find((item) => item.layer === PipelineLayer.AstControl);
        const pair = options.observations.find((item) => item.layer === PipelineLayer.AstPair);
        if (Boolean(control) !== Boolean(pair)) {
            throw new Error('Hot-record AST measurement requires both control passes');
        }
        const cells = options.observations
            .filter((item) => item.layer !== PipelineLayer.AstControl && item.layer !== PipelineLayer.AstPair)
            .map((item) => PipelineCells.cell(options, item.layer, item.nsPerLine, item));
        if (control && pair) {
            const cost = pair.nsPerLine - control.nsPerLine;
            const derived = PipelineCells.deriveHotRecord(control, pair);
            const cell = PipelineCells.cell(options, PipelineLayer.AstHotRecord, cost, derived.observation);
            cell.note = cost < 0 || !derived.valid
                ? `negative derived value; second hot-record build minus control; cost ${cost}`
                : 'second hot-record build minus control for all runtime metrics';
            if (cost < 0 || !derived.valid) {
                cell.status = PerformanceCellStatus.Invalid;
            }
            if (cost < 0) {
                cell.nsPerLine = {
                    min: 0,
                    median: 0,
                    max: 0,
                    procMin: [0],
                };
            }
            cells.push(cell);
        }
        return cells;
    }

    /**
     * Derives the second AST build from paired control observations.
     *
     * @param control Structural parse and one AST build.
     * @param pair Structural parse and two AST builds.
     *
     * @returns Derived observation and whether all differences are valid.
     */
    private static deriveHotRecord(
        control: PipelineLayerObservation,
        pair: PipelineLayerObservation,
    ): { observation: PipelineLayerObservation; valid: boolean } {
        let valid = true;
        let allocation: AllocationMeasurementResult | undefined;
        if (control.allocation && pair.allocation) {
            const bytes = PipelineCells.subtractSamples(
                pair.allocation.bytesPerLine.samples,
                control.allocation.bytesPerLine.samples,
            );
            if (bytes) {
                allocation = {
                    ...pair.allocation,
                    bytesPerLine: RuntimeMetrics.summarize(bytes),
                    acceptedPasses: Math.min(
                        pair.allocation.acceptedPasses,
                        control.allocation.acceptedPasses,
                    ),
                    rejectedGcPasses: pair.allocation.rejectedGcPasses + control.allocation.rejectedGcPasses,
                    sink: pair.allocation.sink + control.allocation.sink,
                };
            } else {
                valid = false;
            }
        } else if (control.allocation || pair.allocation) {
            valid = false;
        }
        let gcCounts: Record<string, number[]> | undefined;
        if (control.gcCounts && pair.gcCounts) {
            gcCounts = {};
            const kinds = new Set([...Object.keys(control.gcCounts), ...Object.keys(pair.gcCounts)]);
            for (const kind of kinds) {
                const before = control.gcCounts[kind] ?? [];
                const after = pair.gcCounts[kind] ?? [];
                const difference = PipelineCells.subtractSamples(after, before);
                if (difference) {
                    gcCounts[kind] = difference;
                } else {
                    valid = false;
                }
            }
        } else if (control.gcCounts || pair.gcCounts) {
            valid = false;
        }
        let charactersTokenized: number | undefined;
        if (control.charactersTokenized !== undefined && pair.charactersTokenized !== undefined) {
            charactersTokenized = pair.charactersTokenized - control.charactersTokenized;
            if (charactersTokenized < 0) {
                charactersTokenized = undefined;
                valid = false;
            }
        } else if (control.charactersTokenized !== undefined || pair.charactersTokenized !== undefined) {
            valid = false;
        }
        return {
            observation: {
                layer: PipelineLayer.AstHotRecord,
                nsPerLine: pair.nsPerLine - control.nsPerLine,
                warmupPasses: Math.min(pair.warmupPasses, control.warmupPasses),
                sink: pair.sink + control.sink,
                allocation,
                gcCounts,
                charactersTokenized,
            },
            valid,
        };
    }

    /**
     * Subtracts paired samples and rejects mismatched or negative evidence.
     *
     * @param pair Samples from the two-build pass.
     * @param control Samples from the one-build pass.
     *
     * @returns Non-negative differences, or undefined for invalid evidence.
     */
    private static subtractSamples(pair: readonly number[], control: readonly number[]): number[] | undefined {
        if (pair.length !== control.length || pair.length === 0) {
            return undefined;
        }
        const difference = pair.map((value, index) => value - control[index]);
        return difference.every((value) => Number.isFinite(value) && value >= 0) ? difference : undefined;
    }

    /**
     * Records a future API as unavailable without allocation or GC values.
     *
     * @param options Dataset, workload, and reason.
     *
     * @returns Unavailable shared result cell.
     */
    public static unavailable(options: UnavailablePipelineCellOptions): PerformanceCell {
        return {
            family: options.family,
            list: options.list,
            workload: options.layer,
            impl: 'current',
            linesTotal: options.linesTotal,
            linesUsed: options.linesUsed,
            nsPerLine: {
                min: 0,
                median: 0,
                max: 0,
                procMin: [0],
            },
            status: PerformanceCellStatus.Unavailable,
            note: `${options.note}; no measurement recorded`,
        };
    }

    /**
     * Creates one absolute cell from a layer observation.
     *
     * @param options Dataset identity and line counts.
     * @param layer Public workload name.
     * @param nsPerLine Composite cost per line.
     * @param observation Runtime observations.
     *
     * @returns Absolute pipeline result cell.
     */
    private static cell(
        options: PipelineCellsOptions,
        layer: PipelineLayer,
        nsPerLine: number,
        observation: PipelineLayerObservation,
    ): PerformanceCell {
        if (observation.warmupPasses < 8 || observation.sink === 0) {
            throw new Error(`Invalid warm-up or sink for ${layer}`);
        }
        const validCost = Number.isFinite(nsPerLine) && nsPerLine >= 0;
        const cost = validCost ? nsPerLine : 0;
        const charactersTokenizedPerLine = observation.charactersTokenized === undefined
            ? undefined
            : observation.charactersTokenized / options.linesUsed;
        let note = 'absolute chunk-minimum; no comparison ratio';
        if (layer === PipelineLayer.CompileProxy) {
            note = 'structural parse plus public data readers; not downstream engine compilation; no ratio';
        } else if (layer === PipelineLayer.Structural) {
            note = 'structural total includes tokenization; no comparison ratio';
        } else if (layer === PipelineLayer.Conversion) {
            note = 'RawFilterListConverter.convertToAdg total; no comparison ratio';
        }
        return {
            family: options.family,
            list: options.list,
            workload: layer,
            impl: 'current',
            linesTotal: options.linesTotal,
            linesUsed: options.linesUsed,
            nsPerLine: {
                min: cost,
                median: cost,
                max: cost,
                procMin: [cost],
            },
            allocation: observation.allocation,
            gcCounts: observation.gcCounts
                ? Object.fromEntries(Object.entries(observation.gcCounts).map(
                    ([kind, counts]) => [kind, RuntimeMetrics.summarize(counts)],
                ))
                : undefined,
            charactersTokenizedPerLine,
            status: validCost ? PerformanceCellStatus.Ok : PerformanceCellStatus.Invalid,
            note,
        };
    }
}
