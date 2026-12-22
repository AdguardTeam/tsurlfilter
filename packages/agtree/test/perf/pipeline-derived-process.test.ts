import { describe, expect, it } from 'vitest';

import { PipelineCells, PipelineLayer, type PipelineLayerObservation } from '../../scripts/perf/pipeline';
import { PipelineProcesses, type PipelineProcessTransport } from '../../scripts/perf/pipeline-process';
import type { PipelineRunResult } from '../../scripts/perf/pipeline-runner';
import { PerformanceCellStatus } from '../../scripts/perf/report';

const SHA256 = 'a'.repeat(64);

const observation = (
    layer: PipelineLayer,
    nsPerLine: number,
    bytes: number,
    gc: number,
    charactersTokenized: number,
): PipelineLayerObservation => ({
    layer,
    nsPerLine,
    warmupPasses: 8,
    sink: 1,
    allocation: {
        bytesPerLine: {
            min: bytes,
            median: bytes,
            max: bytes,
            samples: [bytes],
        },
        acceptedPasses: 1,
        rejectedGcPasses: 0,
        sink: 1,
    },
    gcCounts: { scavenge: [gc] },
    charactersTokenized,
});

const makeAstResult = (invalid: boolean): PipelineRunResult => ({
    corpus: [{ name: 'ag-base', sha256: SHA256, lines: 1 }],
    cells: PipelineCells.create({
        family: 'all',
        list: 'ag-base',
        linesTotal: 1,
        linesUsed: 1,
        observations: invalid
            ? [
                observation(PipelineLayer.AstControl, 50, 20, 2, 5000),
                observation(PipelineLayer.AstPair, 40, 10, 1, 4000),
            ]
            : [
                observation(PipelineLayer.AstControl, 30, 10, 1, 3000),
                observation(PipelineLayer.AstPair, 50, 20, 2, 5000),
            ],
    }),
});

const transportFor = (results: PipelineRunResult[]): PipelineProcessTransport => {
    let index = 0;
    return {
        run: async () => {
            const result = results[index];
            index += 1;
            return result;
        },
    };
};

describe('derived pipeline evidence aggregation', () => {
    it('uses only the timing and metrics of valid workers', async () => {
        const valid = makeAstResult(false);
        const invalid = makeAstResult(true);
        expect(invalid.cells[0].status).toBe(PerformanceCellStatus.Invalid);
        expect(invalid.cells[0].allocation).toBeUndefined();
        expect(invalid.cells[0].charactersTokenizedPerLine).toBeUndefined();

        const result = await PipelineProcesses.aggregate({
            processes: 2,
            rounds: 25,
            transport: transportFor([valid, invalid]),
        });

        const cell = result.cells[0];
        expect(cell.status).toBe(PerformanceCellStatus.Partial);
        expect(cell.note).toMatch(/inconclusive|valid/i);
        expect(cell.nsPerLine).toEqual({
            min: 20, median: 20, max: 20, procMin: [20],
        });
        expect(cell.allocation?.bytesPerLine.samples).toEqual([10]);
        expect(cell.allocation?.acceptedPasses).toBe(1);
        expect(cell.gcCounts?.scavenge.samples).toEqual([1]);
        expect(cell.charactersTokenizedPerLine).toBe(2000);
    });

    it('aggregates all-invalid workers as invalid without optional metrics', async () => {
        const result = await PipelineProcesses.aggregate({
            processes: 2,
            rounds: 25,
            transport: transportFor([makeAstResult(true), makeAstResult(true)]),
        });

        expect(result.cells[0].status).toBe(PerformanceCellStatus.Invalid);
        expect(result.cells[0].allocation).toBeUndefined();
        expect(result.cells[0].gcCounts).toBeUndefined();
        expect(result.cells[0].charactersTokenizedPerLine).toBeUndefined();
    });

    it('remains strict when valid workers differ in allocation or GC availability', async () => {
        const missingAllocation = makeAstResult(false);
        missingAllocation.cells[0].allocation = undefined;
        await expect(PipelineProcesses.aggregate({
            processes: 2,
            rounds: 25,
            transport: transportFor([makeAstResult(false), missingAllocation]),
        })).rejects.toThrow(/allocation availability/i);

        const missingGc = makeAstResult(false);
        missingGc.cells[0].gcCounts = undefined;
        await expect(PipelineProcesses.aggregate({
            processes: 2,
            rounds: 25,
            transport: transportFor([makeAstResult(false), missingGc]),
        })).rejects.toThrow(/GC availability/i);
    });
});
