import type { PerformanceCell } from './report';
import { PerformanceCellStatus } from './report';
import { RuntimeMetrics } from './runtime-metrics';

/**
 * Cold workloads measured in independent processes.
 */
export enum ColdWorkload {
    Import = 'import',
    First1k = 'first-1k',
    First10k = 'first-10k',
}

/**
 * One cold result from one fresh process.
 */
export interface ColdSampleResult {
    /**
     * Zero-based sample index.
     */
    sampleIndex: number;

    /**
     * Identity of the fresh operating-system process.
     */
    processId: number;

    /**
     * Result family.
     */
    family: string;

    /**
     * Corpus list.
     */
    list: string;

    /**
     * Measured cold workload.
     */
    workload: ColdWorkload;

    /**
     * Whole-operation elapsed time in nanoseconds.
     */
    elapsedNs: number;

    /**
     * Number of requested input units.
     */
    linesTotal: number;

    /**
     * Number of measured input units.
     */
    linesUsed: number;

    /**
     * Observable workload checksum.
     */
    sink: number;
}

/**
 * Injectable fresh-process transport.
 */
export interface ColdProcessTransport {
    /**
     * Runs one workload in a new process.
     *
     * @param sampleIndex Zero-based sample index.
     * @param workload Cold workload.
     *
     * @returns Cold process result.
     */
    run: (sampleIndex: number, workload: ColdWorkload) => Promise<ColdSampleResult>;
}

/**
 * Cold aggregation inputs.
 */
export interface ColdAggregateOptions {
    /**
     * Number of fresh processes per workload.
     */
    samples: number;

    /**
     * Fresh-process execution adapter.
     */
    transport: ColdProcessTransport;
}

/**
 * Aggregates absolute cold costs without pairing ratios.
 */
export class ColdProcesses {
    /**
     * Runs every sample in a new process and summarizes absolute values.
     *
     * @param options Sample count and process adapter.
     *
     * @returns Absolute import and first-parse cells.
     */
    public static async aggregate(options: ColdAggregateOptions): Promise<PerformanceCell[]> {
        if (!Number.isInteger(options.samples) || options.samples < 1) {
            throw new Error('Cold measurement requires at least one sample');
        }
        const workloads = [ColdWorkload.Import, ColdWorkload.First1k, ColdWorkload.First10k];
        const results = new Map<ColdWorkload, ColdSampleResult[]>();
        const processIds = new Set<number>();
        for (let sampleIndex = 0; sampleIndex < options.samples; sampleIndex += 1) {
            for (const workload of workloads) {
                // Independent processes run sequentially to avoid resource contention.
                // eslint-disable-next-line no-await-in-loop
                const result = await options.transport.run(sampleIndex, workload);
                if (result.sampleIndex !== sampleIndex || result.workload !== workload) {
                    throw new Error('Cold process returned a mismatched sample');
                }
                if (processIds.has(result.processId)) {
                    throw new Error('Cold measurement requires a fresh process for every sample');
                }
                processIds.add(result.processId);
                if (result.linesUsed < 1 || result.linesUsed > result.linesTotal
                    || !Number.isFinite(result.elapsedNs) || result.elapsedNs < 0 || result.sink === 0) {
                    throw new Error(`Invalid cold process result for ${workload}`);
                }
                const samples = results.get(workload) ?? [];
                samples.push(result);
                results.set(workload, samples);
            }
        }
        return workloads.map((workload) => {
            const samples = results.get(workload)!;
            const first = samples[0];
            const costs = samples.map((sample) => sample.elapsedNs / sample.linesUsed);
            const absolute = RuntimeMetrics.summarize(costs);
            return {
                family: first.family,
                list: first.list,
                workload,
                impl: 'current',
                linesTotal: first.linesTotal,
                linesUsed: first.linesUsed,
                nsPerLine: {
                    min: absolute.min,
                    median: absolute.median,
                    max: absolute.max,
                    procMin: absolute.samples,
                },
                status: PerformanceCellStatus.Ok,
                note: workload === ColdWorkload.Import
                    ? 'absolute ns/import; fresh process per sample; unpaired'
                    : 'absolute fresh-process ns/line; unpaired',
            };
        });
    }
}
