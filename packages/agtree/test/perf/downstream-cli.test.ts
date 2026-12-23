import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { BenchmarkList } from '../../scripts/perf/datasets';
import type { DownstreamGraphEvidence, DownstreamProcessResult } from '../../scripts/perf/downstream';
import { DownstreamStage } from '../../scripts/perf/downstream';
import type { DownstreamArtifactGraph } from '../../scripts/perf/downstream-artifacts';
import { DownstreamCli } from '../../scripts/perf/downstream-cli';
import { type DownstreamMemoryWorkerOutput, DownstreamWorkerMode } from '../../scripts/perf/downstream-worker';
import { ImplementationRole } from '../../scripts/perf/method';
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

    it('defaults release runs to nine processes', () => {
        expect(DownstreamCli.parseArgs(['--release'])).toMatchObject({ release: true, processes: 9 });
    });

    it('returns non-ok evidence when a required implementation or memory sample is unavailable', () => {
        const stages = Object.values(DownstreamStage);
        const timings = Object.values(ImplementationRole).flatMap((impl) => stages.map((workload) => ({
            family: 'all',
            list: BenchmarkList.AdGuardBase,
            workload,
            impl,
            linesTotal: 1,
            linesUsed: impl === ImplementationRole.Head ? 0 : 1,
            nsPerLine: impl === ImplementationRole.Head ? null : 1,
            warmupPasses: 8,
            note: impl === ImplementationRole.Head ? 'synthetic unavailable head' : 'ok',
        })));
        const results: DownstreamProcessResult[] = [{ timings, observations: [] }];
        const memory: DownstreamMemoryWorkerOutput[] = [{
            mode: DownstreamWorkerMode.Memory,
            impl: ImplementationRole.Base,
            unavailableNote: 'synthetic unavailable memory',
        }];

        const warnings = DownstreamCli.availabilityWarnings(results, memory);
        expect(warnings.join('\n')).toMatch(/head|memory|unavailable/i);
        expect(DownstreamCli.availabilityStatus(warnings)).toBe(PerformanceCommandStatus.Unavailable);
        expect(DownstreamCli.availabilityStatus(warnings, 'documented compatibility probe')).toBe(
            PerformanceCommandStatus.Ok,
        );
    });

    it('refuses a build that changed before a memory process', () => {
        const entry = '/dist/index.js';
        const graph = (graphSha256: string): DownstreamArtifactGraph => ({
            engineEntryPath: '/engine/index.js',
            engineFacadePath: '/engine/facade.js',
            entries: {
                '@adguard/agtree': entry,
                '@adguard/agtree/parser': entry,
                '@adguard/agtree/generator': entry,
                '@adguard/agtree/utils': entry,
            },
            graphSha256,
            warnings: [],
        });
        const evidence = (graphSha256: string): DownstreamGraphEvidence => ({
            role: ImplementationRole.Head,
            graphSha256,
            redirects: { '@adguard/agtree': pathToFileURL(entry).href },
            importers: {},
        });
        const memory = (graphSha256: string): DownstreamMemoryWorkerOutput => ({
            mode: DownstreamWorkerMode.Memory,
            impl: ImplementationRole.Head,
            result: {
                impl: ImplementationRole.Head,
                family: 'all',
                list: BenchmarkList.AdGuardBase,
                linesTotal: 1,
                linesUsed: 1,
                peakBytes: 1,
                retainedBytes: 1,
                heldAfterDropBytes: 0,
                allocatedBytes: null,
            },
            graph: evidence(graphSha256),
        });
        const check = (memorySha256: string) => () => DownstreamCli.graphReferences(
            [{ timings: [], observations: [], graphs: [evidence('head')] }],
            [memory(memorySha256)],
            graph('head'),
            graph('base'),
        );

        expect(check('head')()).toEqual({ headGraphSha256: 'head', baseGraphSha256: 'unavailable' });
        expect(check('rebuilt')).toThrow(/head graph hash does not match/);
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
