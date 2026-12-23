/* eslint-disable max-classes-per-file -- Scheduling and aggregation share one comparison contract. */

import { ComparisonLevel, type ExternalPerformanceCell, ExternalPerformanceReport } from './external-report';
import { PerformanceCellStatus } from './report';
import { PerformanceStatistics, PerformanceVerdict, RuntimeKind } from './statistics';

/**
 * External implementations in the comparative matrix.
 */
export enum ComparativeImplementation {
    AGTreeCursor = 'agtree-cursor',
    AGTreeAst = 'agtree-ast',
    Ubo = 'ubo',
    CoreLibs = 'corelibs',
}

/**
 * Workloads with a fixed comparison level.
 */
export enum ComparativeWorkload {
    ParserOnly = 'parser-only',
    Extraction = 'extraction',
    Validation = 'validation',
    EndToEnd = 'end-to-end',
}

/**
 * Workload of each comparison level.
 */
export const LEVEL_WORKLOADS = [
    [ComparisonLevel.ParserOnly, ComparativeWorkload.ParserOnly],
    [ComparisonLevel.Extraction, ComparativeWorkload.Extraction],
    [ComparisonLevel.Validation, ComparativeWorkload.Validation],
    [ComparisonLevel.EndToEnd, ComparativeWorkload.EndToEnd],
] as const;

/**
 * One comparative timing or unavailable sample.
 */
export interface ComparativeTimingSample {
    /**
     * Rule family.
     */
    family: string;

    /**
     * Shared input list.
     */
    list: string;

    /**
     * Compared operation.
     */
    workload: ComparativeWorkload;

    /**
     * Comparison level included in cell identity.
     */
    level: ComparisonLevel;

    /**
     * Implementation label.
     */
    impl: ComparativeImplementation;

    /**
     * Total input lines before acceptance filtering.
     */
    linesTotal: number;

    /**
     * Common accepted input lines.
     */
    linesUsed: number;

    /**
     * Chunk-minimum cost, or null for an explicit unavailable state.
     */
    nsPerLine: number | null;

    /**
     * Observed warm-up passes.
     */
    warmupPasses: number;

    /**
     * Same-level AGTree reference implementation.
     */
    referenceImpl?: ComparativeImplementation;

    /**
     * Required reference level, which must equal the sample level.
     */
    referenceLevel?: ComparisonLevel;

    /**
     * Explicit measurement state.
     */
    status: PerformanceCellStatus;

    /**
     * Measurement or unavailable note.
     */
    note: string;
}

/**
 * One JavaScript or native process result.
 */
export interface ComparativeProcessResult {
    /**
     * Process runtime category.
     */
    kind: 'javascript' | 'native';

    /**
     * Alternation index shared with the other runtime.
     */
    processIndex: number;

    /**
     * Cells measured in this process.
     */
    cells: ComparativeTimingSample[];
}

/**
 * Injectable process adapter used by deterministic tests and Node workers.
 */
export interface ComparativeProcessAdapter {
    /**
     * Runs one process at an alternation index.
     */
    run: (processIndex: number) => Promise<ComparativeProcessResult>;
}

/**
 * Process scheduler options.
 */
export interface ComparativeProcessOptions {
    /**
     * Number of processes per runtime.
     */
    processes: number;

    /**
     * AGTree and sandboxed uBO process adapter.
     */
    javascript: ComparativeProcessAdapter;

    /**
     * Optional native CoreLibs process adapter.
     */
    native?: ComparativeProcessAdapter;
}

/**
 * Runs and aggregates comparative benchmark processes.
 */
export class ComparativeProcesses {
    /**
     * Alternates JavaScript and native processes without overlap.
     *
     * @param options Runtime adapters and process count.
     *
     * @returns Results in execution order.
     */
    public static async run(options: ComparativeProcessOptions): Promise<ComparativeProcessResult[]> {
        if (!Number.isInteger(options.processes) || options.processes < 1) {
            throw new Error('At least one process per runtime is required');
        }
        const results: ComparativeProcessResult[] = [];
        for (let processIndex = 0; processIndex < options.processes; processIndex += 1) {
            // eslint-disable-next-line no-await-in-loop
            const javascript = await options.javascript.run(processIndex);
            ComparativeProcesses.assertRuntime(javascript, 'javascript', processIndex);
            results.push(javascript);
            if (options.native) {
                // eslint-disable-next-line no-await-in-loop
                const native = await options.native.run(processIndex);
                ComparativeProcesses.assertRuntime(native, 'native', processIndex);
                results.push(native);
            }
        }
        return results;
    }

    /**
     * Checks runtime and alternation identity before aggregation.
     *
     * @param result Process result.
     * @param kind Expected runtime category.
     * @param processIndex Expected alternation index.
     */
    private static assertRuntime(
        result: ComparativeProcessResult,
        kind: ComparativeProcessResult['kind'],
        processIndex: number,
    ): void {
        if (result.kind !== kind || result.processIndex !== processIndex) {
            throw new Error(`Expected ${kind} process ${processIndex}`);
        }
    }
}

/**
 * Creates shared cells without mixing comparison levels.
 */
export class ComparativeBenchmark {
    /**
     * Creates an explicit unavailable sample with no numeric substitute.
     *
     * @param input Cell identity, line total, status, and note.
     *
     * @returns Unavailable timing sample.
     */
    public static unavailable(input: Pick<
    ComparativeTimingSample,
    'family' | 'list' | 'workload' | 'level' | 'impl' | 'linesTotal' | 'status' | 'note'
    >): ComparativeTimingSample {
        return {
            ...input,
            linesUsed: 0,
            nsPerLine: null,
            warmupPasses: 0,
        };
    }

    /**
     * Aggregates absolute process ranges and same-level process-index ratios.
     *
     * @param results Alternating process results.
     * @param rounds Rotating rounds in each process.
     *
     * @returns Shared external result cells.
     */
    public static aggregate(
        results: readonly ComparativeProcessResult[],
        rounds: number,
    ): ExternalPerformanceCell[] {
        const identities: ComparativeTimingSample[] = [];
        const seen = new Set<string>();
        for (const result of results) {
            for (const cell of result.cells) {
                if (cell.referenceLevel && cell.referenceLevel !== cell.level) {
                    throw new Error('Comparative ratios cannot mix comparison levels');
                }
                const key = ExternalPerformanceReport.cellKey(cell);
                if (!seen.has(key)) {
                    seen.add(key);
                    identities.push(cell);
                }
            }
        }
        return identities.map((identity) => {
            const identityKey = ExternalPerformanceReport.cellKey(identity);
            const entries = results.flatMap((result) => result.cells
                .filter((cell) => ExternalPerformanceReport.cellKey(cell) === identityKey)
                .map((cell) => ({ result, cell })));
            const base = {
                family: identity.family,
                list: identity.list,
                workload: identity.workload,
                level: identity.level,
                impl: identity.impl,
                linesTotal: identity.linesTotal,
                linesUsed: identity.linesUsed,
            };
            if (identity.nsPerLine === null) {
                return {
                    ...base,
                    linesUsed: 0,
                    nsPerLine: null,
                    status: identity.status,
                    note: identity.note,
                };
            }
            const values = entries.map(({ cell }) => {
                if (cell.nsPerLine === null) {
                    throw new Error(`Inconsistent availability for ${identity.impl}/${identity.level}`);
                }
                return cell.nsPerLine;
            });
            let ratioTo: ExternalPerformanceCell['ratioTo'];
            let status = entries.some(({ cell }) => cell.status === PerformanceCellStatus.Partial)
                ? PerformanceCellStatus.Partial
                : PerformanceCellStatus.Ok;
            let { note } = identity;
            if (identity.referenceImpl) {
                const ratios = entries.map(({ result, cell }) => {
                    const reference = results
                        .filter((candidateResult) => candidateResult.processIndex === result.processIndex)
                        .flatMap((candidateResult) => candidateResult.cells)
                        .find((candidate) => (
                            candidate.impl === identity.referenceImpl
                            && candidate.family === identity.family
                            && candidate.list === identity.list
                            && candidate.workload === identity.workload
                            && candidate.level === identity.level
                        ));
                    if (!reference || reference.nsPerLine === null) {
                        return null;
                    }
                    if (reference.referenceLevel && reference.referenceLevel !== cell.level) {
                        throw new Error('Comparative ratios cannot mix comparison levels');
                    }
                    return (cell.nsPerLine as number) / reference.nsPerLine;
                });
                if (ratios.every((ratio): ratio is number => ratio !== null)) {
                    const decision = PerformanceStatistics.ratioVerdict(ratios, {
                        processes: ratios.length,
                        rounds,
                        runtime: RuntimeKind.Node,
                    });
                    ratioTo = {
                        impl: identity.referenceImpl,
                        median: decision.median,
                        min: decision.min,
                        max: decision.max,
                        procRatios: ratios,
                    };
                    note = `${identity.note}; ${decision.verdict}; range ${decision.range.toFixed(4)}`;
                    if (decision.verdict === PerformanceVerdict.Invalid) {
                        status = PerformanceCellStatus.Invalid;
                    } else if (decision.verdict === PerformanceVerdict.Inconclusive) {
                        status = PerformanceCellStatus.Partial;
                    }
                }
            }
            return {
                ...base,
                nsPerLine: PerformanceStatistics.absolute(values),
                ratioTo,
                status,
                note,
            };
        });
    }
}
