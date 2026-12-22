import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { BenchmarkFamily, PerformanceDatasets } from '../../scripts/perf/datasets';
import { FrozenDatasetStore } from '../../scripts/perf/frozen-store';

import { writeFrozenFixture } from './frozen-fixture';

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

    it('requires the frozen corpus for families outside the committed fixture fallback', () => {
        expect(() => PerformanceDatasets.select([], BenchmarkFamily.NetworkModifier1))
            .toThrow(/frozen/i);
    });

    it('loads complete suites above the function argument limit', async () => {
        const packageRoot = await mkdtemp(path.join(tmpdir(), 'agtree-large-suite-'));
        try {
            const fixture = await writeFrozenFixture(packageRoot, '! ordinary comment\n'.repeat(600_000));
            const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

            expect(store.suite('small')).toHaveLength(600_000);
        } finally {
            await rm(packageRoot, { recursive: true, force: true });
        }
    });

    it('refuses unsupported families with the frozen dataset message', () => {
        expect(() => PerformanceDatasets.select([], 'net.mod1' as BenchmarkFamily))
            .toThrow(/frozen/i);
    });
});
