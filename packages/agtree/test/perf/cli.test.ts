import { describe, expect, it } from 'vitest';

import { AbCli } from '../../scripts/perf/ab-cli';
import { CompareCli } from '../../scripts/perf/compare-cli';
import { BenchmarkFamily, BenchmarkList } from '../../scripts/perf/datasets';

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

    it('parses comparison paths and Markdown format', () => {
        expect(CompareCli.parseArgs(['a.json', 'b.json', '--format', 'md'])).toEqual({
            reference: 'a.json',
            head: 'b.json',
            format: 'md',
            againstMergeBase: false,
        });
    });
});
