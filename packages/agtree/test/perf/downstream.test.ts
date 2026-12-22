import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    type DownstreamAdapter,
    DownstreamBenchmark,
    type DownstreamMemoryProcessResult,
    DownstreamStage,
    REPLAY_REQUEST_COUNT,
} from '../../scripts/perf/downstream';
import { ExternalObservationKind, ExternalPerformanceReport } from '../../scripts/perf/external-report';
import { PerformanceCellStatus } from '../../scripts/perf/report';

const makeAdapter = (name: string): DownstreamAdapter => ({
    prepare: (stage, lines, from, to) => ({ stage, lines: lines.slice(from, to) }),
    run: (prepared) => (prepared as { lines: string[] }).lines.join('\n').length + 1,
    measureCounts: vi.fn(() => ({
        engineBuild: { structuralParses: name === 'base' ? null : 20, astBuilds: 2 },
    })),
});

const lines = ['||example.com^', 'example.org##.banner', '@@||example.net^', '! comment'];

const memory = (allocatedBytes: number | null): DownstreamMemoryProcessResult => ({
    impl: 'head',
    family: 'all',
    list: 'ag-base',
    linesTotal: 4,
    linesUsed: 4,
    peakBytes: 400,
    retainedBytes: 300,
    heldAfterDropBytes: 20,
    allocatedBytes,
});

describe('downstream stage measurement', () => {
    it('measures every stage with prepared inputs, observable sinks, and parser counts', () => {
        let clock = 0n;
        const base = makeAdapter('base');
        const head = makeAdapter('head');
        const result = DownstreamBenchmark.measure({
            lines,
            rounds: 2,
            implementations: [
                { name: 'base', adapter: base },
                { name: 'head', adapter: head },
            ],
            now: () => {
                clock += 1_000n;
                return clock;
            },
            warmupPasses: 1,
            warmupNs: 0,
        });

        expect(result.timings.map((cell) => cell.workload)).toEqual([
            DownstreamStage.FilterList,
            DownstreamStage.FilterList,
            DownstreamStage.EngineFromText,
            DownstreamStage.EngineFromText,
            DownstreamStage.EngineFromList,
            DownstreamStage.EngineFromList,
            DownstreamStage.Materialization,
            DownstreamStage.Materialization,
            DownstreamStage.Replay,
            DownstreamStage.Replay,
        ]);
        expect(result.timings.every((cell) => cell.nsPerLine !== null && cell.nsPerLine > 0)).toBe(true);
        expect(result.observations).toHaveLength(4);
        expect(result.observations.find((cell) => (
            cell.impl === 'base' && cell.kind === ExternalObservationKind.StructuralParses
        ))?.value).toBeNull();
        expect(base.measureCounts).toHaveBeenCalledWith(lines);
        expect(head.measureCounts).toHaveBeenCalledWith(lines);
        const cells = DownstreamBenchmark.aggregate([result], 25);
        const keys = cells.map(ExternalPerformanceReport.cellKey);
        expect(new Set(keys).size).toBe(keys.length);
        expect(cells.filter((cell) => cell.workload.includes('ast-build'))).toHaveLength(2);
        expect(cells.filter((cell) => cell.workload.includes('structural-parse'))).toHaveLength(2);
    });

    it('replays a fixed request count against the complete list', () => {
        let clock = 0n;
        const adapter = makeAdapter('head');
        const prepare = vi.spyOn(adapter, 'prepare');
        const result = DownstreamBenchmark.measure({
            lines,
            rounds: 1,
            implementations: [{ name: 'head', adapter }],
            now: () => {
                clock += 1_000n;
                return clock;
            },
            warmupPasses: 1,
            warmupNs: 0,
        });

        const replay = result.timings.find((cell) => cell.workload === DownstreamStage.Replay)!;
        expect(replay).toMatchObject({ linesTotal: REPLAY_REQUEST_COUNT, linesUsed: REPLAY_REQUEST_COUNT });
        expect(replay.note).toContain('per request');
        const calls = prepare.mock.calls.filter(([stage]) => stage === DownstreamStage.Replay);
        expect(calls.every(([, input]) => input === lines)).toBe(true);
        expect(Math.max(...calls.map(([, , , to]) => to))).toBe(REPLAY_REQUEST_COUNT);
    });

    it('keeps unavailable APIs explicit and never creates a cross-stage ratio', () => {
        let clock = 0n;
        const measured = DownstreamBenchmark.measure({
            lines,
            rounds: 1,
            implementations: [
                { name: 'base', adapter: makeAdapter('base') },
                { name: 'head', unavailableNote: 'CosmeticRuleParser is not exported' },
            ],
            now: () => {
                clock += 1_000n;
                return clock;
            },
            warmupPasses: 1,
            warmupNs: 0,
        });
        const cells = DownstreamBenchmark.aggregate([measured], 25);

        const unavailable = cells.filter((cell) => cell.impl === 'head' && cell.nsPerLine === null);
        expect(unavailable).toHaveLength(7);
        expect(unavailable.every((cell) => cell.status === PerformanceCellStatus.Unavailable)).toBe(true);
        expect(unavailable.every((cell) => cell.note.includes('CosmeticRuleParser'))).toBe(true);
        expect(cells.filter((cell) => cell.ratioTo)).toHaveLength(0);
        expect(cells.find((cell) => cell.workload === DownstreamStage.FilterList)?.ratioTo).toBeUndefined();
    });

    it('emits per-cell notes when both implementations are unavailable', () => {
        const result = DownstreamBenchmark.measure({
            lines,
            rounds: 1,
            implementations: [
                { name: 'base', unavailableNote: 'base engine missing' },
                { name: 'head', unavailableNote: 'head engine missing' },
            ],
            warmupPasses: 1,
            warmupNs: 0,
        });

        expect(result.timings).toHaveLength(10);
        expect(result.timings.every((cell) => cell.nsPerLine === null)).toBe(true);
        expect(result.timings.filter((cell) => cell.impl === 'base').every((cell) => (
            cell.note === 'base engine missing'
        ))).toBe(true);
        expect(result.timings.filter((cell) => cell.impl === 'head').every((cell) => (
            cell.note === 'head engine missing'
        ))).toBe(true);
        expect(result.observations).toHaveLength(4);
        expect(result.observations.every((cell) => cell.value === null)).toBe(true);
    });

    it('aggregates numeric allocated bytes with the allocated-byte observation kind', () => {
        const cells = DownstreamBenchmark.aggregateMemory([memory(100), memory(300)]);
        const allocated = cells.find((cell) => cell.workload === 'memory-allocated');

        expect(allocated).toMatchObject({
            status: PerformanceCellStatus.Ok,
            linesUsed: 4,
            observation: {
                kind: ExternalObservationKind.AllocatedBytes,
                min: 100,
                median: 200,
                max: 300,
                procMin: [100, 300],
            },
        });
    });

    it('marks mixed allocated-byte availability unavailable without a numeric substitute', () => {
        const cells = DownstreamBenchmark.aggregateMemory([memory(100), memory(null)]);
        const allocated = cells.find((cell) => cell.workload === 'memory-allocated');

        expect(allocated).toMatchObject({
            status: PerformanceCellStatus.Unavailable,
            linesUsed: 0,
            nsPerLine: null,
        });
        expect(allocated?.observation).toBeUndefined();
    });
});
