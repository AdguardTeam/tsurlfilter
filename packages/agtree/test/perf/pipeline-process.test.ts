import { describe, expect, it } from 'vitest';

import { PipelineProcesses, type PipelineProcessTransport } from '../../scripts/perf/pipeline-process';
import type { PipelineRunResult } from '../../scripts/perf/pipeline-runner';
import { PerformanceCellStatus } from '../../scripts/perf/report';
import { RuntimeMetrics } from '../../scripts/perf/runtime-metrics';

const SHA256 = 'a'.repeat(64);

const makeResult = (processIndex: number, cost: number): PipelineRunResult => ({
    corpus: [{ name: 'ag-base', sha256: SHA256, lines: 100 }],
    cells: [
        {
            family: 'all',
            list: 'ag-base',
            workload: 'tokenize',
            impl: 'current',
            linesTotal: 100,
            linesUsed: 100,
            nsPerLine: {
                min: cost,
                median: cost,
                max: cost,
                procMin: [cost],
            },
            allocation: {
                bytesPerLine: RuntimeMetrics.summarize([cost / 10]),
                acceptedPasses: 1,
                rejectedGcPasses: processIndex === 1 ? 1 : 0,
                sink: 1,
            },
            gcCounts: {
                scavenge: RuntimeMetrics.summarize([processIndex]),
            },
            charactersTokenizedPerLine: 42,
            status: PerformanceCellStatus.Ok,
            note: 'worker result',
        },
        {
            family: 'all',
            list: 'ag-base',
            workload: 'structural-from-stored-record',
            impl: 'current',
            linesTotal: 100,
            linesUsed: 100,
            nsPerLine: {
                min: 0,
                median: 0,
                max: 0,
                procMin: [0],
            },
            status: PerformanceCellStatus.Unavailable,
            note: 'API unavailable',
        },
    ],
});

describe('pipeline process aggregation', () => {
    it('runs five fresh processes sequentially and preserves absolute distributions', async () => {
        const costs = [100, 200, 300, 400, 500];
        const calls: number[] = [];
        let active = 0;
        let maximumActive = 0;
        const transport: PipelineProcessTransport = {
            run: async (processIndex) => {
                calls.push(processIndex);
                active += 1;
                maximumActive = Math.max(maximumActive, active);
                await Promise.resolve();
                active -= 1;
                return makeResult(processIndex, costs[processIndex]);
            },
        };

        const result = await PipelineProcesses.aggregate({ processes: 5, rounds: 25, transport });

        expect(calls).toEqual([0, 1, 2, 3, 4]);
        expect(maximumActive).toBe(1);
        const tokenize = result.cells[0];
        expect(tokenize.nsPerLine).toEqual({
            min: 100,
            median: 300,
            max: 500,
            procMin: costs,
        });
        expect(tokenize.status).toBe(PerformanceCellStatus.Ok);
        expect(tokenize.allocation?.bytesPerLine).toEqual({
            min: 10,
            median: 30,
            max: 50,
            samples: [10, 20, 30, 40, 50],
        });
        expect(tokenize.allocation?.acceptedPasses).toBe(5);
        expect(tokenize.allocation?.rejectedGcPasses).toBe(1);
        expect(tokenize.gcCounts?.scavenge).toEqual({
            min: 0,
            median: 2,
            max: 4,
            samples: [0, 1, 2, 3, 4],
        });
        expect(tokenize.charactersTokenizedPerLine).toBe(42);
        expect(result.cells[1].status).toBe(PerformanceCellStatus.Unavailable);
    });

    it('marks reduced process and round evidence inconclusive', async () => {
        const transport: PipelineProcessTransport = {
            run: async (processIndex) => makeResult(processIndex, 100 + processIndex * 100),
        };

        const result = await PipelineProcesses.aggregate({ processes: 2, rounds: 2, transport });

        expect(result.cells[0].status).toBe(PerformanceCellStatus.Partial);
        expect(result.cells[0].note).toMatch(/inconclusive|development|25/i);
        expect(result.cells[0].nsPerLine.procMin).toEqual([100, 200]);
    });

    it('keeps mixed invalid evidence inconclusive in smoke and development', async () => {
        const transport: PipelineProcessTransport = {
            run: async (processIndex) => {
                const result = makeResult(processIndex, 100);
                if (processIndex === 0) {
                    result.cells[0].status = PerformanceCellStatus.Invalid;
                }
                return result;
            },
        };

        const smoke = await PipelineProcesses.aggregate({ processes: 2, rounds: 2, transport });
        const development = await PipelineProcesses.aggregate({ processes: 5, rounds: 25, transport });

        expect(smoke.cells[0].status).toBe(PerformanceCellStatus.Partial);
        expect(smoke.cells[0].note).toMatch(/invalid|inconclusive/i);
        expect(development.cells[0].status).toBe(PerformanceCellStatus.Partial);
        expect(development.cells[0].note).toMatch(/inconclusive/i);
    });

    it('stops on the first failed process in sequential order', async () => {
        const calls: number[] = [];
        const transport: PipelineProcessTransport = {
            run: async (processIndex) => {
                calls.push(processIndex);
                if (processIndex === 2) {
                    throw new Error('worker 2 failed');
                }
                return makeResult(processIndex, 100);
            },
        };

        await expect(PipelineProcesses.aggregate({ processes: 5, rounds: 25, transport }))
            .rejects.toThrow(/worker 2 failed/i);
        expect(calls).toEqual([0, 1, 2]);
    });

    it('rejects different accepted allocation pass counts for valid workers', async () => {
        const second = makeResult(1, 200);
        second.cells[0].allocation!.acceptedPasses = 2;

        await expect(PipelineProcesses.aggregate({
            processes: 2,
            rounds: 25,
            transport: { run: async (index) => (index === 0 ? makeResult(0, 100) : second) },
        })).rejects.toThrow(/acceptedPasses|accepted passes/i);
    });

    it('rejects different allocation byte sample counts for valid workers', async () => {
        const second = makeResult(1, 200);
        second.cells[0].allocation!.bytesPerLine = RuntimeMetrics.summarize([20, 30]);

        await expect(PipelineProcesses.aggregate({
            processes: 2,
            rounds: 25,
            transport: { run: async (index) => (index === 0 ? makeResult(0, 100) : second) },
        })).rejects.toThrow(/allocation.*sample|sample counts/i);
    });

    it('rejects different retained sample counts for valid workers', async () => {
        const first = makeResult(0, 100);
        const second = makeResult(1, 200);
        first.cells[0].allocation!.retainedBytesPerLine = RuntimeMetrics.summarize([50]);
        second.cells[0].allocation!.retainedBytesPerLine = RuntimeMetrics.summarize([60, 70]);

        await expect(PipelineProcesses.aggregate({
            processes: 2,
            rounds: 25,
            transport: { run: async (index) => (index === 0 ? first : second) },
        })).rejects.toThrow(/retained.*sample/i);
    });

    it('rejects different GC sample counts for valid workers', async () => {
        const second = makeResult(1, 200);
        second.cells[0].gcCounts!.scavenge = RuntimeMetrics.summarize([1, 2]);

        await expect(PipelineProcesses.aggregate({
            processes: 2,
            rounds: 25,
            transport: { run: async (index) => (index === 0 ? makeResult(0, 100) : second) },
        })).rejects.toThrow(/GC.*sample/i);
    });

    it('rejects inconsistent preparation and invalid process counts', async () => {
        const transport: PipelineProcessTransport = {
            run: async (processIndex) => {
                const result = makeResult(processIndex, 100);
                if (processIndex === 1) {
                    result.cells[0].charactersTokenizedPerLine = 41;
                }
                return result;
            },
        };

        await expect(PipelineProcesses.aggregate({ processes: 2, rounds: 25, transport }))
            .rejects.toThrow(/prepared|characters/i);
        await expect(PipelineProcesses.aggregate({ processes: 0, rounds: 25, transport }))
            .rejects.toThrow(/process/i);
    });
});
