import { describe, expect, it } from 'vitest';

import { PipelineCells, PipelineLayer } from '../../scripts/perf/pipeline';
import { PerformanceCellStatus } from '../../scripts/perf/report';

const observation = (layer: PipelineLayer, nsPerLine: number) => ({
    layer,
    nsPerLine,
    warmupPasses: 8,
    sink: 1,
    allocation: {
        bytesPerLine: {
            min: 10,
            median: 12,
            max: 14,
            samples: [10, 12, 14],
        },
        acceptedPasses: 3,
        rejectedGcPasses: 1,
        sink: 1,
    },
    gcCounts: {
        scavenge: [1, 2, 3],
        'mark-compact': [0, 0, 0],
    },
    charactersTokenized: nsPerLine * 100,
});

describe('pipeline layer results', () => {
    it('keeps absolute layer totals and derives AST cost from a hot record pair', () => {
        const cells = PipelineCells.create({
            family: 'all',
            list: 'ag-base',
            linesTotal: 110,
            linesUsed: 100,
            observations: [
                observation(PipelineLayer.Tokenize, 10),
                observation(PipelineLayer.Structural, 20),
                observation(PipelineLayer.Parse, 40),
                observation(PipelineLayer.ParseLocations, 50),
                observation(PipelineLayer.AstControl, 30),
                observation(PipelineLayer.AstPair, 50),
                observation(PipelineLayer.Scanner, 60),
                observation(PipelineLayer.ListParse, 70),
                observation(PipelineLayer.CompileProxy, 80),
                observation(PipelineLayer.Conversion, 90),
            ],
        });

        expect(cells).toHaveLength(9);
        const ast = cells.find((cell) => cell.workload === PipelineLayer.AstHotRecord);
        expect(ast?.nsPerLine.median).toBe(20);
        expect(ast?.allocation?.bytesPerLine.median).toBe(0);
        expect(ast?.gcCounts?.scavenge.median).toBe(0);
        expect(ast?.charactersTokenizedPerLine).toBe(20);
        expect(cells.find((cell) => cell.workload === PipelineLayer.Structural)?.nsPerLine.median).toBe(20);
        expect(cells.find((cell) => cell.workload === PipelineLayer.ParseLocations)?.nsPerLine.median).toBe(50);
        const tokenize = cells.find((cell) => cell.workload === PipelineLayer.Tokenize);
        expect(tokenize?.allocation?.bytesPerLine.median).toBe(12);
        expect(tokenize?.allocation?.rejectedGcPasses).toBe(1);
        expect(tokenize?.gcCounts?.scavenge).toMatchObject({ min: 1, median: 2, max: 3 });
        expect(tokenize?.charactersTokenizedPerLine).toBe(10);
        expect(cells.every((cell) => cell.linesTotal === 110 && cell.linesUsed === 100)).toBe(true);
        expect(cells.every((cell) => cell.ratioTo === undefined)).toBe(true);
    });

    it('records unavailable future APIs without a fabricated measurement', () => {
        const cell = PipelineCells.unavailable({
            family: 'all',
            list: 'ag-base',
            layer: 'structural-from-stored-record',
            linesTotal: 100,
            linesUsed: 100,
            note: 'A stored structural record API is unavailable',
        });

        expect(cell.status).toBe(PerformanceCellStatus.Unavailable);
        expect(cell.note).toMatch(/unavailable/i);
        expect(cell.ratioTo).toBeUndefined();
        expect(cell.allocation).toBeUndefined();
        expect(cell.gcCounts).toBeUndefined();
        expect(cell.charactersTokenizedPerLine).toBeUndefined();
    });

    it('marks a negative derived layer invalid instead of hiding it', () => {
        const cells = PipelineCells.create({
            family: 'all',
            list: 'ag-base',
            linesTotal: 1,
            linesUsed: 1,
            observations: [
                observation(PipelineLayer.AstControl, 50),
                observation(PipelineLayer.AstPair, 40),
            ],
        });

        expect(cells[0].status).toBe(PerformanceCellStatus.Invalid);
        expect(cells[0].note).toMatch(/negative/i);
    });
});
