import { describe, expect, it } from 'vitest';

import { BenchmarkFamily, PerformanceDatasets } from '../../scripts/perf/datasets';

describe('minimal performance datasets', () => {
    it('selects ordinary comments and plain network rules', () => {
        const lines = [
            '! ordinary comment',
            '! Title: Example',
            '!#if adguard',
            '||example.com^',
            '||example.org^$third-party',
            '@@||example.net^',
            'example.com##.banner',
            '',
        ];

        expect(PerformanceDatasets.select(lines, BenchmarkFamily.Comment)).toEqual(['! ordinary comment']);
        expect(PerformanceDatasets.select(lines, BenchmarkFamily.NetworkPlain)).toEqual(['||example.com^']);
        expect(PerformanceDatasets.select(lines, BenchmarkFamily.All)).toEqual(lines);
    });

    it('refuses families that belong to the later dataset slice', () => {
        expect(() => PerformanceDatasets.select([], 'net.mod1' as BenchmarkFamily))
            .toThrow(/unavailable/i);
    });
});
