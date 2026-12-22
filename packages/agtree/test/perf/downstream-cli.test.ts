import { describe, expect, it } from 'vitest';

import { BenchmarkList } from '../../scripts/perf/datasets';
import type { DownstreamProcessResult } from '../../scripts/perf/downstream';
import { DownstreamStage } from '../../scripts/perf/downstream';
import { DownstreamCli } from '../../scripts/perf/downstream-cli';
import { type DownstreamMemoryWorkerOutput, DownstreamWorkerMode } from '../../scripts/perf/downstream-worker';
import { PerformanceCommandStatus } from '../../scripts/perf/status';

describe('perf:downstream arguments', () => {
    it('uses the built dist and development defaults without running acquisition', () => {
        expect(DownstreamCli.parseArgs([])).toEqual({
            head: 'dist',
            processes: 5,
            rounds: 25,
            list: BenchmarkList.AdGuardBase,
        });
    });

    it('accepts explicit smoke limits and a built artifact', () => {
        expect(DownstreamCli.parseArgs([
            '--head', '/tmp/head-dist',
            '--processes', '1',
            '--rounds', '2',
            '--max-lines', '4',
        ])).toEqual({
            head: '/tmp/head-dist',
            processes: 1,
            rounds: 2,
            maxLines: 4,
            list: BenchmarkList.AdGuardBase,
        });
    });

    it('defaults release runs to nine processes and warns about every limited method', () => {
        expect(DownstreamCli.parseArgs(['--release'])).toMatchObject({ release: true, processes: 9 });
        const warnings = DownstreamCli.measurementWarnings({
            head: 'dist',
            processes: 6,
            rounds: 24,
            list: BenchmarkList.AdGuardBase,
            maxLines: 8,
            release: true,
        });

        expect(warnings.join('\n')).toMatch(/9 processes/);
        expect(warnings.join('\n')).toMatch(/25 rounds/);
        expect(warnings.join('\n')).toMatch(/max-lines|maxLines/);
    });

    it('returns non-ok evidence when a required implementation or memory sample is unavailable', () => {
        const timings = ['base', 'head'].flatMap((impl) => Object.values(DownstreamStage).map((workload) => ({
            family: 'all',
            list: BenchmarkList.AdGuardBase,
            workload,
            impl,
            linesTotal: 1,
            linesUsed: impl === 'head' ? 0 : 1,
            nsPerLine: impl === 'head' ? null : 1,
            warmupPasses: 8,
            note: impl === 'head' ? 'synthetic unavailable head' : 'ok',
        })));
        const results: DownstreamProcessResult[] = [{ timings, observations: [] }];
        const memory: DownstreamMemoryWorkerOutput[] = [{
            mode: DownstreamWorkerMode.Memory,
            impl: 'base',
            unavailableNote: 'synthetic unavailable memory',
        }];

        const warnings = DownstreamCli.availabilityWarnings(results, memory);
        expect(warnings.join('\n')).toMatch(/head|memory|unavailable/i);
        expect(DownstreamCli.availabilityStatus(warnings)).toBe(PerformanceCommandStatus.Unavailable);
        expect(DownstreamCli.availabilityStatus(warnings, 'documented compatibility probe')).toBe(
            PerformanceCommandStatus.Ok,
        );
    });

    it.each([
        ['--processes', '0'],
        ['--rounds', '0'],
        ['--head'],
        ['--allow-unavailable'],
        ['--unknown', 'value'],
    ])('refuses invalid arguments %s %s', (...args) => {
        expect(() => DownstreamCli.parseArgs(args)).toThrow();
    });
});
