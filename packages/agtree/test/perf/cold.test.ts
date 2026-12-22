import { describe, expect, it } from 'vitest';

import { ColdProcesses, type ColdProcessTransport, ColdWorkload } from '../../scripts/perf/cold';
import { PerformanceCellStatus } from '../../scripts/perf/report';

describe('fresh-process cold measurement', () => {
    it('uses a new process for every sample and workload and reports absolute ranges', async () => {
        const calls: string[] = [];
        const transport: ColdProcessTransport = {
            run: async (sampleIndex, workload) => {
                calls.push(`${sampleIndex}:${workload}`);
                let lines = 10_000;
                if (workload === ColdWorkload.Import) {
                    lines = 1;
                } else if (workload === ColdWorkload.First1k) {
                    lines = 1000;
                }
                return {
                    sampleIndex,
                    processId: 1000 + calls.length,
                    family: 'cold',
                    list: 'ag-base',
                    workload,
                    elapsedNs: (sampleIndex + 2) * lines * 100,
                    linesTotal: lines,
                    linesUsed: lines,
                    sink: lines,
                };
            },
        };

        const cells = await ColdProcesses.aggregate({ samples: 2, transport });

        expect(calls).toHaveLength(6);
        expect(new Set(calls).size).toBe(6);
        expect(cells).toHaveLength(3);
        const first1k = cells.find((cell) => cell.workload === ColdWorkload.First1k);
        expect(first1k?.nsPerLine).toEqual({
            min: 200,
            median: 250,
            max: 300,
            procMin: [200, 300],
        });
        expect(first1k?.status).toBe(PerformanceCellStatus.Ok);
        expect(first1k?.ratioTo).toBeUndefined();
        expect(first1k?.note).toMatch(/absolute|unpaired/i);
        expect(cells.every((cell) => cell.ratioTo === undefined)).toBe(true);
    });

    it('refuses reused process identities and invalid sample counts', async () => {
        const transport: ColdProcessTransport = {
            run: async (sampleIndex, workload) => ({
                sampleIndex,
                processId: 1,
                family: 'cold',
                list: 'ag-base',
                workload,
                elapsedNs: 100,
                linesTotal: 1,
                linesUsed: 1,
                sink: 1,
            }),
        };

        await expect(ColdProcesses.aggregate({ samples: 1, transport })).rejects.toThrow(/fresh process/i);
        await expect(ColdProcesses.aggregate({ samples: 0, transport })).rejects.toThrow(/sample/i);
    });
});
