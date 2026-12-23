import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { AbCli } from '../../scripts/perf/ab-cli';
import { AllocCli } from '../../scripts/perf/alloc-cli';
import { PerformanceArtifacts, PerformanceUnavailableError } from '../../scripts/perf/artifacts';
import { ColdCli } from '../../scripts/perf/cold-cli';
import { CompareCli } from '../../scripts/perf/compare-cli';
import { BenchmarkFamily, BenchmarkList } from '../../scripts/perf/datasets';
import { NodeGcMonitor } from '../../scripts/perf/node-runtime';
import { PipelineCli } from '../../scripts/perf/pipeline-cli';

const originalResolve = PerformanceArtifacts.resolve;

afterEach(() => {
    vi.restoreAllMocks();
});

describe('performance command arguments', () => {
    it('uses development defaults and accepts explicit smoke settings', () => {
        const defaults = AbCli.parseArgs(['--base', 'dist', '--head', 'dist']);
        const smoke = AbCli.parseArgs([
            '--base',
            'dist',
            '--head',
            'dist',
            '--families',
            'comment,net.plain',
            '--lists',
            'ag-base',
            '--processes',
            '2',
            '--rounds',
            '3',
        ]);

        expect(defaults).toMatchObject({
            processes: 5,
            rounds: 25,
            families: [BenchmarkFamily.Comment, BenchmarkFamily.NetworkPlain],
            lists: [BenchmarkList.AdGuardBase],
        });
        expect(smoke).toMatchObject({ processes: 2, rounds: 3 });

        expect(AbCli.parseArgs([
            '--base',
            'dist',
            '--head',
            'dist',
            '--lists',
            'frozen',
            '--families',
            'net.mod1,ov.scr.args4+',
        ])).toMatchObject({
            lists: [BenchmarkList.Frozen],
            families: [BenchmarkFamily.NetworkModifier1, BenchmarkFamily.ScriptletArguments4],
        });
    });

    it('rejects invalid process counts and unknown options', () => {
        expect(() => AbCli.parseArgs(['--base', 'dist', '--head', 'dist', '--processes', '0']))
            .toThrow(/processes/i);
        expect(() => AbCli.parseArgs(['--base', 'dist', '--head', 'dist', '--unknown', 'value']))
            .toThrow(/unknown option/i);
    });

    it('parses allocation smoke limits and requires a byte-aligned probe', () => {
        expect(AllocCli.parseArgs(['--max-lines', '100', '--passes', '1', '--probe-bytes', '1024']))
            .toMatchObject({ maxLines: 100, passes: 1, probeBytes: 1024 });
        expect(() => AllocCli.parseArgs(['--probe-bytes', '1023'])).toThrow(/multiple of 8/i);
        expect(() => AllocCli.parseArgs(['--max-lines', '0'])).toThrow(/max-lines/);
        expect(() => AllocCli.parseArgs(['--families', 'comment,comment'])).toThrow(/duplicate families/i);
        expect(() => AllocCli.parseArgs(['--lists', 'other'])).toThrow(/unsupported lists/i);
    });

    it('parses cold sample counts and rejects warm-up options', () => {
        expect(ColdCli.parseArgs(['--samples', '1'])).toEqual({ head: 'dist', samples: 1 });
        expect(() => ColdCli.parseArgs(['--samples', '0'])).toThrow(/samples/i);
        expect(() => ColdCli.parseArgs(['--rounds', '25'])).toThrow(/unknown option/i);
    });

    it('parses pipeline smoke controls', () => {
        expect(PipelineCli.parseArgs([
            '--max-lines', '100',
            '--processes', '2',
            '--rounds', '2',
            '--chunk-size', '50',
            '--allocation-passes', '1',
            '--gc-passes', '1',
        ])).toEqual({
            head: 'dist',
            maxLines: 100,
            processes: 2,
            rounds: 2,
            chunkSize: 50,
            allocationPasses: 1,
            gcPasses: 1,
        });
        expect(PipelineCli.parseArgs([])).toMatchObject({ processes: 5 });
        expect(() => PipelineCli.parseArgs(['--processes', '0'])).toThrow(/processes/i);
    });

    it.each([AllocCli, ColdCli, PipelineCli])('selects a revision build in $name', (cli) => {
        expect(cli.parseArgs(['--head', 'HEAD~1']).head).toBe('HEAD~1');
        expect(cli.parseArgs([]).head).toBe('dist');
        expect(() => cli.parseArgs(['--head'])).toThrow(/--head.*argument missing/);
        expect(() => cli.parseArgs(['--head', ''])).toThrow(/--head.*requires a value/);
        expect(() => cli.parseArgs(['--head', 'a', '--head', 'b'])).toThrow(/cannot be repeated/);
        expect(() => cli.parseArgs(['extra'])).toThrow(/too many arguments/);
    });

    it.each([
        { cli: AbCli, args: ['--base', 'dist', '--head', 'missing/dist'] },
        { cli: AllocCli, args: ['--head', 'missing/dist'] },
        { cli: ColdCli, args: ['--head', 'missing/dist'] },
        { cli: PipelineCli, args: ['--head', 'missing/dist'] },
    ])('maps a missing artifact to unavailable status and exit code 2 in $cli.name', async ({ cli, args }) => {
        const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        vi.spyOn(NodeGcMonitor, 'assertAllocationFlags').mockImplementation(() => {});
        vi.spyOn(PerformanceArtifacts, 'resolve').mockImplementation((spec) => {
            throw new PerformanceUnavailableError(`Artifact ${spec} is unavailable`);
        });

        const exitCode = await cli.main(args);
        const output = stderr.mock.calls.map(([chunk]) => String(chunk)).join('');

        expect(exitCode).toBe(2);
        expect(JSON.parse(output)).toMatchObject({ status: 'unavailable' });
    });

    it.each([AbCli, AllocCli, ColdCli, PipelineCli])('maps invalid arguments to exit code 1 in $name', async (cli) => {
        const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        vi.spyOn(NodeGcMonitor, 'assertAllocationFlags').mockImplementation(() => {});

        const exitCode = await cli.main(['--unknown', 'value']);
        const output = stderr.mock.calls.map(([chunk]) => String(chunk)).join('');

        expect(exitCode).toBe(1);
        expect(JSON.parse(output)).toEqual({
            status: 'failed',
            error: expect.stringMatching(/unknown option.*--unknown/i),
        });
    });

    it.each([
        ['a missing head', ['--base', 'dist'], /--head/],
        ['an empty base', ['--base', '', '--head', 'dist'], /requires a value/],
        ['a repeated option', ['--base', 'dist', '--head', 'dist', '--rounds', '2', '--rounds', '3'], /repeated/],
        ['an unsupported family', ['--base', 'dist', '--head', 'dist', '--families', 'css'], /unsupported families/i],
        ['a repeated list', ['--base', 'dist', '--head', 'dist', '--lists', 'ag-base,ag-base'], /duplicate lists/i],
        ['an extra argument', ['--base', 'dist', '--head', 'dist', 'extra'], /too many arguments/],
    ])('rejects A/B arguments with %s', (_name, argv, message) => {
        expect(() => AbCli.parseArgs(argv)).toThrow(message);
    });

    it.each([
        ['one path', ['a.json'], /missing required argument/],
        ['three paths', ['a.json', 'b.json', 'c.json'], /too many arguments/],
        ['an unknown format', ['a.json', 'b.json', '--format', 'html'], /json, md/],
        ['an unknown option', ['a.json', 'b.json', '--output', 'x'], /unknown option/],
    ])('rejects comparison arguments with %s', (_name, argv, message) => {
        expect(() => CompareCli.parseArgs(argv)).toThrow(message);
    });

    it('parses comparison paths and Markdown format', () => {
        expect(CompareCli.parseArgs(['a.json', 'b.json', '--format', 'md'])).toEqual({
            reference: 'a.json',
            head: 'b.json',
            format: 'md',
            againstMergeBase: false,
        });
    });

    it('maps a missing released alias to unavailable status and exit code 2', async () => {
        const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        vi.spyOn(PerformanceArtifacts, 'resolve').mockImplementation((spec, packageRoot) => (
            originalResolve(spec, packageRoot, {
                resolveAlias: (): string => {
                    throw new Error('Cannot find package agtree-v4');
                },
            })
        ));

        const exitCode = await AbCli.main(['--base', 'v4', '--head', 'dist/index.js']);
        const output = stderr.mock.calls.map(([chunk]) => String(chunk)).join('');
        const result = JSON.parse(output) as { status: string; error: string };

        expect(exitCode).toBe(2);
        expect(result.status).toBe('unavailable');
        expect(result.error).toMatch(/Artifact v4 is unavailable/);
    });
});
