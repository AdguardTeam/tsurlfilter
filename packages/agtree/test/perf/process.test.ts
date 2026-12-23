import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { type PerformanceArtifact, PerformanceArtifactKind } from '../../scripts/perf/artifacts';
import { BenchmarkFamily, BenchmarkList } from '../../scripts/perf/datasets';
import { ChunkMeasurement } from '../../scripts/perf/measurement';
import {
    PerformanceProcesses,
    type PerformanceProcessTransport,
    type WorkerCellResult,
} from '../../scripts/perf/process';
import { PerformanceCellStatus } from '../../scripts/perf/report';
import { PerformanceWorker } from '../../scripts/perf/worker';

import { writeFrozenFixture } from './frozen-fixture';

const temporaryDirectories: string[] = [];

const makeCell = (impl: string, nsPerLine: number): WorkerCellResult => ({
    family: 'net.plain',
    list: 'ag-base',
    workload: 'parse',
    impl,
    linesTotal: 100,
    linesUsed: 90,
    nsPerLine,
    warmupPasses: 8,
});

afterEach(async () => {
    vi.unstubAllEnvs();
    await Promise.all(temporaryDirectories.splice(0).map((directory) => (
        rm(directory, { recursive: true, force: true })
    )));
});

describe('performance process aggregation', () => {
    it('runs transports sequentially and pairs each base and head process', async () => {
        const base = [100, 110, 120, 130, 140];
        const head = [102.5, 112, 120, 128.7, 136.5];
        const calls: number[] = [];
        let active = 0;
        let maximumActive = 0;
        const transport: PerformanceProcessTransport = {
            run: async (processIndex) => {
                calls.push(processIndex);
                active += 1;
                maximumActive = Math.max(maximumActive, active);
                await Promise.resolve();
                active -= 1;
                return {
                    cells: [
                        makeCell('base', base[processIndex]),
                        makeCell('head', head[processIndex]),
                    ],
                };
            },
        };

        const cells = await PerformanceProcesses.aggregate({ processes: 5, rounds: 25, transport });
        const baseCell = cells.find((cell) => cell.impl === 'base');
        const headCell = cells.find((cell) => cell.impl === 'head');

        expect(calls).toEqual([0, 1, 2, 3, 4]);
        expect(maximumActive).toBe(1);
        expect(baseCell?.nsPerLine).toEqual({
            min: 100,
            median: 120,
            procMin: base,
        });
        expect(headCell?.nsPerLine).toEqual({
            min: 102.5,
            median: 120,
            procMin: head,
        });
        expect(headCell?.ratioTo).toMatchObject({
            impl: 'base', median: 1, min: 0.975, max: 1.025,
        });
        expect(headCell?.status).toBe(PerformanceCellStatus.Ok);
        expect(headCell?.note).toMatch(/no-difference/i);
    });

    it.each([1, 24])('marks a five-process regression inconclusive with %i rounds', async (rounds) => {
        const headValues = [70, 111, 143, 111, 111];
        const transport: PerformanceProcessTransport = {
            run: async (processIndex) => ({
                cells: [makeCell('base', 100), makeCell('head', headValues[processIndex])],
            }),
        };

        const cells = await PerformanceProcesses.aggregate({
            processes: 5,
            rounds,
            transport,
            againstMergeBase: true,
        });
        const headCell = cells.find((cell) => cell.impl === 'head');

        expect(headCell?.status).toBe(PerformanceCellStatus.Partial);
        expect(headCell?.note).toContain('inconclusive');
        expect(headCell?.note).not.toContain('flagged');
        expect(headCell?.ratioTo?.procRatios).toEqual([0.7, 1.11, 1.43, 1.11, 1.11]);
    });

    it('keeps measured families when the worker finds no accepted lines in another family', async () => {
        const packageRoot = await mkdtemp(path.join(tmpdir(), 'agtree-worker-'));
        temporaryDirectories.push(packageRoot);
        await writeFrozenFixture(packageRoot);
        // The frozen store finds the fixture cache through this variable.
        vi.stubEnv('XDG_CACHE_HOME', packageRoot);
        const entryPath = path.join(packageRoot, 'index.js');
        await writeFile(entryPath, `export const defaultParserOptions = {};
            export const RuleParser = {
                parse(line) {
                    if (!line.startsWith('!')) { throw new Error('Not a comment'); }
                    return { line };
                },
            };`);
        const artifact: PerformanceArtifact = {
            spec: packageRoot,
            entryPath,
            kind: PerformanceArtifactKind.V5,
            revision: 'test',
            distSha256: 'a'.repeat(64),
        };
        const transport: PerformanceProcessTransport = {
            run: async (processIndex) => ({
                cells: await PerformanceWorker.run({
                    packageRoot,
                    processIndex,
                    base: artifact,
                    head: artifact,
                    families: [BenchmarkFamily.ConfigComment, BenchmarkFamily.Invalid, BenchmarkFamily.Comment],
                    lists: [BenchmarkList.Frozen],
                    rounds: 1,
                }),
            }),
        };

        const cells = await PerformanceProcesses.aggregate({ processes: 1, rounds: 1, transport });

        const { Ok, Partial, Unavailable } = PerformanceCellStatus;
        expect(cells.map((cell) => [cell.family, cell.impl, cell.linesTotal, cell.linesUsed, cell.status])).toEqual([
            ['config-comment', 'base', 0, 0, Unavailable],
            ['config-comment', 'head', 0, 0, Unavailable],
            ['invalid', 'base', 1, 0, Unavailable],
            ['invalid', 'head', 1, 0, Unavailable],
            ['comment', 'base', 2, 2, Ok],
            // One process is too few for a claim.
            ['comment', 'head', 2, 2, Partial],
        ]);
        expect(cells[0].note).toMatch(/dataset has no lines/);
        expect(cells[2].note).toMatch(/no lines accepted/);
        expect(cells[1].ratioTo).toBeUndefined();
        expect(cells[5].ratioTo?.impl).toBe('base');
    }, 120_000);

    it('refuses accepted lines without a measurement', async () => {
        const transport: PerformanceProcessTransport = {
            run: async () => ({ cells: [makeCell('base', 100), { ...makeCell('head', 100), nsPerLine: null }] }),
        };

        await expect(PerformanceProcesses.aggregate({ processes: 1, rounds: 25, transport }))
            .rejects.toThrow(/missing measurement/i);
    });

    it('refuses inconsistent workloads between processes', async () => {
        const transport: PerformanceProcessTransport = {
            run: async (processIndex) => ({
                cells: processIndex === 0
                    ? [makeCell('base', 100), makeCell('head', 100)]
                    : [makeCell('base', 100)],
            }),
        };

        await expect(PerformanceProcesses.aggregate({ processes: 2, rounds: 25, transport })).rejects.toThrow(/head/i);
    });

    it('refuses extra workloads returned by a later process', async () => {
        const extra = { ...makeCell('base', 100), family: 'comment' };
        const transport: PerformanceProcessTransport = {
            run: async (processIndex) => ({
                cells: processIndex === 0
                    ? [makeCell('base', 100), makeCell('head', 100)]
                    : [makeCell('base', 100), makeCell('head', 100), extra],
            }),
        };

        await expect(PerformanceProcesses.aggregate({ processes: 2, rounds: 25, transport }))
            .rejects.toThrow(/workload sets/i);
    });
});

describe('measurement warm-up', () => {
    it('uses prepared fixed-size chunks for list workloads', () => {
        let clock = 0n;
        const now = (): bigint => {
            const value = clock;
            clock += 1000n;
            return value;
        };
        const ranges: Array<[number, number]> = [];
        const run = (): number => 1;

        ChunkMeasurement.measure([{
            name: 'list',
            size: 4,
            run,
            prepare: (from, to) => ranges.push([from, to]),
        }], {
            rounds: 1,
            now,
            warmupPasses: 8,
            warmupNs: 0,
            chunkSize: 2,
        });

        expect(ranges.slice(-2)).toEqual([[0, 2], [2, 4]]);
    });

    it('sizes chunks from run time instead of slow preparation time', () => {
        let clock = 0n;
        const prepare = vi.fn(() => {
            clock += 10_000_000n;
        });
        const run = (from: number, to: number): number => {
            clock += BigInt(to - from) * 8_000n;
            return 1;
        };

        const [result] = ChunkMeasurement.measure([{
            name: 'slow-prepare',
            size: 100,
            prepare,
            run,
        }], {
            rounds: 1,
            now: () => clock,
            warmupPasses: 1,
            warmupNs: 1,
            chunkTargetNs: 400_000,
        });

        expect(result.chunkSize).toBe(50);
        expect(prepare).toHaveBeenCalled();
    });

    it('uses an injected clock and reaches both minimum pass and time limits', () => {
        let clock = 0n;
        const now = (): bigint => {
            const value = clock;
            clock += 10_000_000n;
            return value;
        };
        const run = vi.fn(() => 1);

        const result = ChunkMeasurement.warmUp(run, {
            now,
            minPasses: 8,
            minNs: 300_000_000,
        });

        expect(result.passes).toBe(15);
        expect(result.elapsedNs).toBeGreaterThanOrEqual(300_000_000);
        expect(run).toHaveBeenCalledTimes(15);
    });
});
