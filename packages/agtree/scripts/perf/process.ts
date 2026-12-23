import { ImplementationRole } from './method';
import { type PerformanceCell, PerformanceCellStatus } from './report';
import { PerformanceStatistics, PerformanceVerdict, RuntimeKind } from './statistics';

/**
 * One implementation result from one child process.
 */
export interface WorkerCellResult {
    /**
     * Rule family.
     */
    family: string;

    /**
     * Corpus list.
     */
    list: string;

    /**
     * Measured operation.
     */
    workload: string;

    /**
     * Implementation label.
     */
    impl: string;

    /**
     * Input lines before common acceptance filtering.
     */
    linesTotal: number;

    /**
     * Lines accepted by both implementations.
     */
    linesUsed: number;

    /**
     * Composite chunk-minimum cost per line, or null when no line was accepted
     * by both implementations and nothing was measured.
     */
    nsPerLine: number | null;

    /**
     * Observed warm-up pass count.
     */
    warmupPasses: number;
}

/**
 * Output from one independent benchmark process.
 */
export interface WorkerProcessResult {
    /**
     * Implementation cells measured in the process.
     */
    cells: WorkerCellResult[];
}

/**
 * Injectable process execution transport.
 */
export interface PerformanceProcessTransport {
    /**
     * Runs one independent process.
     */
    run: (processIndex: number) => Promise<WorkerProcessResult>;
}

/**
 * Process aggregation options.
 */
export interface AggregateProcessOptions {
    /**
     * Number of independent processes.
     */
    processes: number;

    /**
     * Number of rotating rounds in each process.
     */
    rounds: number;

    /**
     * Process execution transport.
     */
    transport: PerformanceProcessTransport;

    /**
     * Whether the base artifact is the merge base.
     */
    againstMergeBase?: boolean;
}

/**
 * Runs and aggregates independent benchmark processes.
 */
export class PerformanceProcesses {
    /**
     * Runs processes sequentially and creates shared result cells.
     *
     * @param options Process count, transport, and comparison context.
     *
     * @returns Base and head cells for every workload.
     */
    public static async aggregate(options: AggregateProcessOptions): Promise<PerformanceCell[]> {
        if (!Number.isInteger(options.processes) || options.processes < 1) {
            throw new Error('At least one process is required');
        }
        const results: WorkerProcessResult[] = [];
        for (let processIndex = 0; processIndex < options.processes; processIndex += 1) {
            // Sequential processes avoid contention between independent samples.
            // eslint-disable-next-line no-await-in-loop
            results.push(await options.transport.run(processIndex));
        }
        if (results[0].cells.length === 0) {
            throw new Error('Benchmark process returned no cells');
        }
        const workloadKeys = [...new Set(results[0].cells.map((cell) => PerformanceProcesses.workloadKey(cell)))];
        const expectedWorkloadKeys = [...workloadKeys].sort();
        for (const [processIndex, result] of results.entries()) {
            const processKeys = [...new Set(result.cells.map((cell) => PerformanceProcesses.workloadKey(cell)))].sort();
            if (processKeys.length !== expectedWorkloadKeys.length
                || processKeys.some((key, index) => key !== expectedWorkloadKeys[index])) {
                throw new Error(
                    `Inconsistent workload sets between processes 0 and ${processIndex}`,
                );
            }
        }
        return workloadKeys.flatMap((workloadKey) => {
            const pairs = results.map((result) => PerformanceProcesses.pair(result, workloadKey));
            const firstPair = pairs[0];
            for (const [base, head] of pairs) {
                if (base.linesTotal !== firstPair[0].linesTotal || head.linesTotal !== firstPair[0].linesTotal
                    || base.linesUsed !== firstPair[0].linesUsed || head.linesUsed !== firstPair[0].linesUsed
                    || base.linesTotal !== head.linesTotal || base.linesUsed !== head.linesUsed) {
                    throw new Error(`Inconsistent line counts for ${workloadKey}`);
                }
                if (base.linesUsed > 0 && (base.warmupPasses < 8 || head.warmupPasses < 8)) {
                    throw new Error(`Insufficient warm-up for ${workloadKey}`);
                }
            }
            if (firstPair[0].linesUsed === 0) {
                return firstPair.map((cell) => PerformanceProcesses.unavailable(cell));
            }
            const baseSamples = pairs.map(([base]) => PerformanceProcesses.measuredCost(base));
            const headSamples = pairs.map(([, head]) => PerformanceProcesses.measuredCost(head));
            // Each index identifies one child process that measured both artifacts.
            const ratios = baseSamples.map((value, index) => headSamples[index] / value);
            const decision = PerformanceStatistics.ratioVerdict(ratios, {
                processes: options.processes,
                rounds: options.rounds,
                runtime: RuntimeKind.Node,
                againstMergeBase: options.againstMergeBase,
            });
            let status = PerformanceCellStatus.Ok;
            if (decision.verdict === PerformanceVerdict.Invalid) {
                status = PerformanceCellStatus.Invalid;
            } else if (decision.verdict === PerformanceVerdict.Inconclusive) {
                status = PerformanceCellStatus.Partial;
            }
            const flags = [
                decision.reported ? 'reported' : null,
                decision.flagged ? 'flagged' : null,
            ].filter(Boolean).join('; ');
            const baseCell: PerformanceCell = {
                family: firstPair[0].family,
                list: firstPair[0].list,
                workload: firstPair[0].workload,
                impl: ImplementationRole.Base,
                linesTotal: firstPair[0].linesTotal,
                linesUsed: firstPair[0].linesUsed,
                nsPerLine: PerformanceStatistics.absolute(baseSamples),
                status: PerformanceCellStatus.Ok,
                note: 'reference chunk-minimum',
            };
            const headCell: PerformanceCell = {
                ...baseCell,
                impl: ImplementationRole.Head,
                nsPerLine: PerformanceStatistics.absolute(headSamples),
                ratioTo: {
                    impl: ImplementationRole.Base,
                    median: decision.median,
                    min: decision.min,
                    max: decision.max,
                    procRatios: ratios,
                },
                status,
                note: `${decision.verdict}; range ${decision.range.toFixed(4)}${flags ? `; ${flags}` : ''}`,
            };
            return [baseCell, headCell];
        });
    }

    /**
     * Creates an unavailable cell for a workload without commonly accepted lines.
     *
     * @param cell Worker cell without a measurement.
     *
     * @returns Shared cell without a cost or ratio.
     */
    private static unavailable(cell: WorkerCellResult): PerformanceCell {
        return {
            family: cell.family,
            list: cell.list,
            workload: cell.workload,
            impl: cell.impl,
            linesTotal: cell.linesTotal,
            linesUsed: 0,
            nsPerLine: PerformanceStatistics.absolute([0]),
            status: PerformanceCellStatus.Unavailable,
            note: cell.linesTotal === 0
                ? 'the dataset has no lines; no measurement recorded'
                : 'no lines accepted by both implementations; no measurement recorded',
        };
    }

    /**
     * Reads the cost of a cell that must contain a measurement.
     *
     * @param cell Worker cell with accepted lines.
     *
     * @returns Composite chunk-minimum cost per line.
     */
    private static measuredCost(cell: WorkerCellResult): number {
        if (cell.nsPerLine === null) {
            throw new Error(`Missing measurement for ${PerformanceProcesses.workloadKey(cell)}`);
        }
        return cell.nsPerLine;
    }

    /**
     * Finds one base and head pair for a workload.
     *
     * @param result Process output.
     * @param workloadKey Workload identity.
     *
     * @returns Base and head cells.
     */
    private static pair(result: WorkerProcessResult, workloadKey: string): [WorkerCellResult, WorkerCellResult] {
        const cells = result.cells.filter((cell) => PerformanceProcesses.workloadKey(cell) === workloadKey);
        const base = cells.find((cell) => cell.impl === ImplementationRole.Base);
        const head = cells.find((cell) => cell.impl === ImplementationRole.Head);
        if (!base || !head || cells.length !== 2) {
            throw new Error(`Expected base and head cells for ${workloadKey}`);
        }
        return [base, head];
    }

    /**
     * Builds a workload identity without its implementation label.
     *
     * @param cell Process result cell.
     *
     * @returns Workload identity.
     */
    private static workloadKey(cell: WorkerCellResult): string {
        return JSON.stringify([cell.family, cell.list, cell.workload]);
    }
}
