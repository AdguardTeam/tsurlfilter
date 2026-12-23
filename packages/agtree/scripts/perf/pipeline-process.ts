import { isDeepStrictEqual } from 'node:util';

import type { PipelineRunResult } from './pipeline-runner';
import { type PerformanceCell, PerformanceCellStatus } from './report';
import { RuntimeMetrics } from './runtime-metrics';
import { MINIMUM_CLAIM_PROCESSES, MINIMUM_CLAIM_ROUNDS } from './statistics';

/**
 * Injectable independent pipeline process transport.
 */
export interface PipelineProcessTransport {
    /**
     * Runs one identically configured fresh process.
     *
     * @param processIndex Zero-based process index.
     *
     * @returns Cells and corpus from one process.
     */
    run: (processIndex: number) => Promise<PipelineRunResult>;
}

/**
 * Pipeline process aggregation options.
 */
export interface PipelineProcessAggregateOptions {
    /**
     * Number of independent processes.
     */
    processes: number;

    /**
     * Rotating rounds in each process.
     */
    rounds: number;

    /**
     * Fresh-process execution adapter.
     */
    transport: PipelineProcessTransport;
}

/**
 * Aggregates identical pipeline workloads over fresh processes.
 */
export class PipelineProcesses {
    /**
     * Runs processes sequentially and preserves absolute distributions.
     *
     * @param options Process count, rounds, and execution adapter.
     *
     * @returns Aggregated cells and identical corpus metadata.
     */
    public static async aggregate(options: PipelineProcessAggregateOptions): Promise<PipelineRunResult> {
        if (!Number.isInteger(options.processes) || options.processes < 1) {
            throw new Error('Pipeline measurement requires at least one process');
        }
        const results: PipelineRunResult[] = [];
        for (let processIndex = 0; processIndex < options.processes; processIndex += 1) {
            // Fresh processes run sequentially to avoid contention between samples.
            // eslint-disable-next-line no-await-in-loop
            const result = await options.transport.run(processIndex);
            if (result.cells.length === 0) {
                throw new Error(`Pipeline process ${processIndex} returned no cells`);
            }
            results.push(result);
        }
        const first = results[0];
        for (const result of results.slice(1)) {
            if (!isDeepStrictEqual(result.corpus, first.corpus)) {
                throw new Error('Pipeline processes used different corpus metadata');
            }
        }
        return {
            corpus: first.corpus,
            cells: first.cells.map((cell) => {
                const cells = results.map((result) => PipelineProcesses.matchingCell(result, cell));
                return PipelineProcesses.aggregateCell(cells, options.processes, options.rounds);
            }),
        };
    }

    /**
     * Finds an identical workload in one process result.
     *
     * @param result Process result to search.
     * @param target Target cell from the first process.
     *
     * @returns Matching process cell.
     */
    private static matchingCell(result: PipelineRunResult, target: PerformanceCell): PerformanceCell {
        const cell = result.cells.find((candidate) => candidate.family === target.family
            && candidate.list === target.list
            && candidate.workload === target.workload
            && candidate.impl === target.impl);
        if (!cell || cell.linesTotal !== target.linesTotal || cell.linesUsed !== target.linesUsed) {
            throw new Error(`Pipeline process has inconsistent preparation for ${target.workload}`);
        }
        return cell;
    }

    /**
     * Aggregates one workload over all process results.
     *
     * @param cells Matching cells in process order.
     * @param processes Number of independent processes.
     * @param rounds Rotating rounds in each process.
     *
     * @returns Aggregated absolute cell.
     */
    private static aggregateCell(
        cells: PerformanceCell[],
        processes: number,
        rounds: number,
    ): PerformanceCell {
        const first = cells[0];
        if (first.status === PerformanceCellStatus.Unavailable) {
            if (cells.some((cell) => cell.status !== PerformanceCellStatus.Unavailable)) {
                throw new Error(`Pipeline availability differs for ${first.workload}`);
            }
            return first;
        }
        if (cells.some((cell) => cell.status === PerformanceCellStatus.Unavailable
            || cell.nsPerLine.procMin.length !== 1)) {
            throw new Error(`Pipeline process evidence differs for ${first.workload}`);
        }
        const measuredCells = cells.filter((cell) => cell.status !== PerformanceCellStatus.Invalid);
        const invalidCount = cells.length - measuredCells.length;
        const allInvalid = measuredCells.length === 0;
        // An invalid worker carries a placeholder cost. It is used only when no
        // worker is valid, because a cell needs at least one timing sample.
        const costs = RuntimeMetrics.summarize(
            (allInvalid ? cells : measuredCells).map((cell) => cell.nsPerLine.median),
        );
        const mixedInvalid = invalidCount > 0 && !allInvalid;
        const insufficient = processes < MINIMUM_CLAIM_PROCESSES || rounds < MINIMUM_CLAIM_ROUNDS
            || cells.some((cell) => cell.status === PerformanceCellStatus.Partial);
        let status = PerformanceCellStatus.Ok;
        let note = `absolute distribution over ${processes} fresh processes; release rows require 9 processes`;
        if (allInvalid) {
            status = PerformanceCellStatus.Invalid;
            note = `invalid in every fresh process; ${first.note}`;
        } else if (mixedInvalid) {
            status = PerformanceCellStatus.Partial;
            note = `inconclusive: ${measuredCells.length}/${processes} valid workers; `
                + `${invalidCount} invalid workers were excluded from timing and optional metrics`;
        } else if (insufficient) {
            status = PerformanceCellStatus.Partial;
            note = `inconclusive: ${processes} processes and ${rounds} rounds; `
                + `development claims require ${MINIMUM_CLAIM_PROCESSES} processes and `
                + `${MINIMUM_CLAIM_ROUNDS} rounds; release rows require 9 processes`;
        }
        return {
            ...first,
            nsPerLine: {
                min: costs.min,
                median: costs.median,
                max: costs.max,
                procMin: costs.samples,
            },
            allocation: allInvalid ? undefined : PipelineProcesses.aggregateAllocation(measuredCells),
            gcCounts: allInvalid ? undefined : PipelineProcesses.aggregateGcCounts(measuredCells),
            charactersTokenizedPerLine: allInvalid ? undefined : PipelineProcesses.aggregateCharacters(measuredCells),
            status,
            note,
        };
    }

    /**
     * Combines allocation samples and pass accounting in process order.
     *
     * @param cells Matching process cells.
     *
     * @returns Combined allocation evidence, if available.
     */
    private static aggregateAllocation(cells: PerformanceCell[]): PerformanceCell['allocation'] {
        const first = cells[0].allocation;
        if (!first) {
            if (cells.some((cell) => cell.allocation)) {
                throw new Error('Pipeline allocation availability differs between processes');
            }
            return undefined;
        }
        const allocations = cells.map((cell) => {
            if (!cell.allocation) {
                throw new Error('Pipeline allocation availability differs between processes');
            }
            return cell.allocation;
        });
        const [{ acceptedPasses }] = allocations;
        if (allocations.some((cell) => cell.acceptedPasses !== acceptedPasses)) {
            throw new Error('Pipeline acceptedPasses differ between valid processes');
        }
        const byteSampleCount = first.bytesPerLine.samples.length;
        if (allocations.some((cell) => cell.bytesPerLine.samples.length !== byteSampleCount)) {
            throw new Error('Pipeline allocation byte sample counts differ between valid processes');
        }
        const retained = first.retainedBytesPerLine;
        if (allocations.some((cell) => Boolean(cell.retainedBytesPerLine) !== Boolean(retained))) {
            throw new Error('Pipeline retention availability differs between processes');
        }
        const retainedSampleCount = retained?.samples.length;
        if (retained && allocations.some(
            (cell) => cell.retainedBytesPerLine!.samples.length !== retainedSampleCount,
        )) {
            throw new Error('Pipeline retained sample counts differ between valid processes');
        }
        if (allocations.some((cell) => cell.expectedBytesPerLine !== first.expectedBytesPerLine
            || cell.toleranceBytes !== first.toleranceBytes)) {
            throw new Error('Pipeline allocation probe configuration differs between processes');
        }
        return {
            bytesPerLine: RuntimeMetrics.summarize(
                allocations.flatMap((cell) => cell.bytesPerLine.samples),
            ),
            retainedBytesPerLine: retained
                ? RuntimeMetrics.summarize(
                    allocations.flatMap((cell) => cell.retainedBytesPerLine!.samples),
                )
                : undefined,
            acceptedPasses: allocations.reduce((sum, cell) => sum + cell.acceptedPasses, 0),
            rejectedGcPasses: allocations.reduce((sum, cell) => sum + cell.rejectedGcPasses, 0),
            expectedBytesPerLine: first.expectedBytesPerLine,
            toleranceBytes: first.toleranceBytes,
            sink: allocations.every((cell) => typeof cell.sink === 'number')
                ? allocations.reduce((sum, cell) => sum + cell.sink!, 0)
                : undefined,
        };
    }

    /**
     * Combines per-process GC samples by V8 GC kind.
     *
     * @param cells Matching process cells.
     *
     * @returns Combined GC distributions, if available.
     */
    private static aggregateGcCounts(cells: PerformanceCell[]): PerformanceCell['gcCounts'] {
        const first = cells[0].gcCounts;
        if (!first) {
            if (cells.some((cell) => cell.gcCounts)) {
                throw new Error('Pipeline GC availability differs between processes');
            }
            return undefined;
        }
        const kinds = Object.keys(first);
        if (cells.some((cell) => !cell.gcCounts
            || !isDeepStrictEqual(Object.keys(cell.gcCounts), kinds))) {
            throw new Error('Pipeline GC availability or kinds differ between processes');
        }
        for (const kind of kinds) {
            const sampleCount = cells[0].gcCounts![kind].samples.length;
            if (cells.some((cell) => cell.gcCounts![kind].samples.length !== sampleCount)) {
                throw new Error(`Pipeline GC sample counts differ between valid processes for ${kind}`);
            }
        }
        return Object.fromEntries(kinds.map((kind) => [
            kind,
            RuntimeMetrics.summarize(cells.flatMap((cell) => cell.gcCounts![kind].samples)),
        ]));
    }

    /**
     * Verifies deterministic tokenizer totals across identical preparations.
     *
     * @param cells Matching process cells.
     *
     * @returns Shared tokenizer total, if available.
     */
    private static aggregateCharacters(cells: PerformanceCell[]): number | undefined {
        const first = cells[0].charactersTokenizedPerLine;
        if (cells.some((cell) => cell.charactersTokenizedPerLine !== first)) {
            throw new Error('Pipeline processes were not prepared with identical tokenized characters');
        }
        return first;
    }
}
