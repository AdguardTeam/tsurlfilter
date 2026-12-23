import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { AbCli } from '../../scripts/perf/ab-cli';
import { PerformanceArtifacts } from '../../scripts/perf/artifacts';
import { CompareCli } from '../../scripts/perf/compare-cli';
import { BenchmarkFamily, BenchmarkList } from '../../scripts/perf/datasets';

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
    });

    it('rejects invalid process counts and unknown options', () => {
        expect(() => AbCli.parseArgs(['--base', 'dist', '--head', 'dist', '--processes', '0']))
            .toThrow(/processes/i);
        expect(() => AbCli.parseArgs(['--base', 'dist', '--head', 'dist', '--unknown', 'value']))
            .toThrow(/unknown option/i);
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
