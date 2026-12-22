import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { PerformanceArtifacts, PerformanceUnavailableError } from '../../scripts/perf/artifacts';
import { ConsumerCli, ConsumerProfile } from '../../scripts/perf/consumer-cli';
import type { ConsumerRunResult } from '../../scripts/perf/consumer-runner';
import { ConsumerScenario, ConsumerWorkload } from '../../scripts/perf/consumer-scenarios';
import { type PerformanceCell, PerformanceCellStatus } from '../../scripts/perf/report';
import { RuntimeMetrics } from '../../scripts/perf/runtime-metrics';

const CORPUS = [{ name: 'selection/cosmetic', sha256: 'a'.repeat(64), lines: 100 }];

const makeCell = (workload: ConsumerWorkload, cost: number): PerformanceCell => ({
    family: ConsumerScenario.Selectors,
    list: 'cosmetic',
    workload,
    impl: 'current',
    linesTotal: 100,
    linesUsed: 100,
    nsPerLine: {
        min: cost, median: cost, max: cost, procMin: [cost],
    },
    allocation: {
        bytesPerLine: RuntimeMetrics.summarize([8]),
        retainedBytesPerLine: RuntimeMetrics.summarize([4]),
        acceptedPasses: 1,
        rejectedGcPasses: 0,
    },
    status: PerformanceCellStatus.Ok,
    note: `per rule; ${workload}`,
});

const makeResult = (scale: number): ConsumerRunResult => ({
    corpus: CORPUS,
    cells: [
        makeCell(ConsumerWorkload.SelectorFacts, 150 * scale),
        makeCell(ConsumerWorkload.CosmeticScan, 100 * scale),
        makeCell(ConsumerWorkload.CosmeticCompile, 200 * scale),
    ],
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('consumer command arguments', () => {
    it('uses the small profile and accepts the longer one explicitly', () => {
        const small = ConsumerCli.parseArgs([]);
        const full = ConsumerCli.parseArgs(['--profile', 'full']);

        expect(small).toMatchObject({
            head: 'dist',
            profile: ConsumerProfile.Small,
            scenarios: Object.values(ConsumerScenario),
            processes: 5,
            rounds: 25,
        });
        expect(full.maxLines).toBeGreaterThan(small.maxLines);
        expect(full.processes).toBe(9);
    });

    it('lets explicit sizes override the profile in any order', () => {
        expect(ConsumerCli.parseArgs([
            '--processes', '1',
            '--max-lines', '50',
            '--rounds', '2',
            '--passes', '1',
            '--profile', 'full',
            '--scenarios', 'A,F-conversion',
            '--head', '5.0.1',
        ])).toEqual({
            head: '5.0.1',
            profile: ConsumerProfile.Full,
            scenarios: [ConsumerScenario.Structural, ConsumerScenario.Conversion],
            maxLines: 50,
            processes: 1,
            rounds: 2,
            passes: 1,
        });
    });

    it.each([
        [['dist'], /too many arguments/i],
        [['--unknown', '1'], /unknown option/i],
        [['--toString', '1'], /unknown option/i],
        [['--head'], /argument missing/i],
        [['--head', ''], /requires a value/i],
        [['--head', 'a', '--head', 'b'], /cannot be repeated/i],
        [['--profile', 'huge'], /profile.*huge.*small, full/i],
        [['--scenarios', 'A,H'], /unsupported scenarios/i],
        [['--scenarios', 'A,A'], /duplicate scenarios/i],
        [['--rounds', '0'], /rounds.*positive integer/i],
    ])('rejects %j', (argv, message) => {
        expect(() => ConsumerCli.parseArgs(argv)).toThrow(message);
    });

    it('maps an unavailable artifact to exit code 2', async () => {
        const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        vi.spyOn(PerformanceArtifacts, 'resolve').mockImplementation(() => {
            throw new PerformanceUnavailableError('Artifact v4 is unavailable');
        });

        await expect(ConsumerCli.main(['--head', 'v4'])).resolves.toBe(2);
        expect(String(stderr.mock.calls[0][0])).toContain('"status":"unavailable"');
    });
});

describe('consumer process aggregation', () => {
    it('keeps row notes and reports the selector share of Scenario D', async () => {
        const { cells, corpus } = await ConsumerCli.aggregate({ processes: 5, rounds: 25 }, {
            run: async (processIndex) => makeResult(processIndex + 1),
        });

        expect(corpus).toEqual(CORPUS);
        expect(cells[0].status).toBe(PerformanceCellStatus.Ok);
        expect(cells[0].nsPerLine.procMin).toEqual([150, 300, 450, 600, 750]);
        expect(cells[0].note).toMatch(/^per rule; selector-facts; 25\.0 % of Scenario D/);
        expect(cells[1].note).toMatch(/^per rule; cosmetic-scan-control; absolute distribution/);
    });

    it('invalidates a row that failed in one process and drops its share', async () => {
        const { cells } = await ConsumerCli.aggregate({ processes: 2, rounds: 25 }, {
            run: async (processIndex) => {
                const result = makeResult(1);
                if (processIndex === 1) {
                    result.cells[1] = {
                        ...result.cells[1],
                        nsPerLine: {
                            min: 0, median: 0, max: 0, procMin: [0],
                        },
                        allocation: undefined,
                        status: PerformanceCellStatus.Invalid,
                        note: 'heap delta',
                    };
                }
                return result;
            },
        });

        expect(cells[1]).toMatchObject({
            status: PerformanceCellStatus.Invalid,
            nsPerLine: { median: 0, procMin: [0, 0] },
            note: 'failed in 1/2 processes: heap delta',
        });
        expect(cells[1].allocation).toBeUndefined();
        expect(cells[0].status).toBe(PerformanceCellStatus.Partial);
        expect(cells[0].note).not.toContain('Scenario D');
    });
});
