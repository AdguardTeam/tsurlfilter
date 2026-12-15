import { describe, expect, it } from 'vitest';

import { platformsConfig } from '@adguard/filters-compiler';

import { LineSplitter } from '../../scripts/shared/lines';
import { CorpusFileRole } from '../../scripts/shared/lock';
import {
    AdGuardAuthoredProvider,
    AdGuardBaseProvider,
    AdGuardEnginePlatform,
    AdGuardEngineProvider,
    AdGuardProviderRegistry,
} from '../../scripts/shared/providers';

const metadata = {
    name: 'Test filter',
    description: 'Test description',
};

const revision = {
    version: '1.0.0.0',
    timeUpdated: Date.UTC(2026, 0, 1),
};

describe('AdGuard engine-equivalent provider', () => {
    it('describes the planned 43 unique output pairs', () => {
        const keys = AdGuardEngineProvider.pairs.map((pair) => `${pair.platform}/${pair.filterId}`);

        expect(AdGuardEngineProvider.pairs).toHaveLength(43);
        expect(new Set(keys).size).toBe(43);
        expect(AdGuardEngineProvider.lockRequests.length).toBeGreaterThan(AdGuardBaseProvider.lockRequests.length);
        expect(AdGuardEngineProvider.lockRequests.some((request) => (
            request.path.includes('filter_14_Annoyances/')
        ))).toBe(true);
        expect(AdGuardEngineProvider.lockRequests.some((request) => (
            /filter_(?:18|19|21|22)_/.test(request.path)
        ))).toBe(false);
    });

    it('uses independent platform configuration and keeps source provenance', () => {
        const pair = AdGuardEngineProvider.pairs.find((candidate) => (
            candidate.filterId === 2 && candidate.platform === AdGuardEnginePlatform.Chromium
        ))!;
        const generated = AdGuardEngineProvider.generate({
            pair,
            intermediate: [
                '!+ PLATFORM(ext_chromium)',
                '  ||example.com^  ',
                '!+ PLATFORM(windows)',
                '||inactive.example.org^',
            ].join('\n'),
            metadata,
            revision,
            diffPath: '! Diff-Path: ../patches/2/test.patch',
        });

        expect(generated.records).toHaveLength(2);
        expect(generated.records[1]).toMatchObject({
            file: pair.intermediatePath,
            line: 2,
            text: '  ||example.com^  ',
            out: '||example.com^',
            appliedHint: '!+ PLATFORM(ext_chromium)',
        });
        expect(generated.text).toContain('! Expires: 10 days (update frequency)');
        expect(generated.text).toContain('! Diff-Path: ../patches/2/test.patch');
        expect(generated.text).not.toContain('inactive.example.org');
    });

    it('registers every matrix pair while preserving the Base provider', () => {
        expect(AdGuardProviderRegistry.get('filter_2_Base', 'windows')).toBe(AdGuardBaseProvider);
        expect(AdGuardProviderRegistry.get('filter_14_Annoyances', 'windows')).toBe(AdGuardEngineProvider);
        expect(AdGuardProviderRegistry.get('filter_2_Base', 'firefox')).toBe(AdGuardEngineProvider);
        expect(() => AdGuardProviderRegistry.get('filter_2_Base', 'mac')).toThrow(/not registered/i);
    });

    it('requests source, revision, metadata, and output files for each selected pair', () => {
        const requests = AdGuardEngineProvider.lockRequests;
        const paths = new Set(requests.map((request) => request.path));

        expect(paths.has('filters/filter_2_Base/filter.txt')).toBe(true);
        expect(paths.has('filters/filter_2_Base/metadata.json')).toBe(true);
        expect(paths.has('filters/filter_2_Base/revision.json')).toBe(true);
        expect(paths.has('platforms/extension/chromium/filters/2.txt')).toBe(true);
        expect(requests.filter((request) => request.role === CorpusFileRole.AdGuardPlatform)).toHaveLength(35);
    });
});

describe('AdGuard authored and parser-only providers', () => {
    it('resolves windows hints without trimming text or expanding includes', () => {
        const records = AdGuardAuthoredProvider.resolve({
            file: 'EnglishFilter/sections/test.txt',
            text: [
                '!+ PLATFORM(windows)',
                '  ||example.com^  ',
                '!+ PLATFORM(mac)',
                '||inactive.example.org^',
                '!#include https://example.org/list.txt',
            ].join('\n'),
            configuration: platformsConfig.WINDOWS,
        });

        expect(records.map((record) => record.out)).toEqual([
            '  ||example.com^  ',
            '!#include https://example.org/list.txt',
        ]);
        expect(records[0]).toMatchObject({
            line: 2,
            appliedHint: '!+ PLATFORM(windows)',
        });
    });

    it('retains every line and inactive branch in parser-only mode', () => {
        const records = AdGuardAuthoredProvider.parserOnly('source.txt', [
            '\uFEFF!#if false',
            '||inactive.example.org^',
            '!#else',
            '||active.example.com^',
            '!#endif',
        ].join('\r\n'));

        expect(records).toHaveLength(5);
        expect(records.map((record) => record.text)).toEqual(LineSplitter.split([
            '!#if false',
            '||inactive.example.org^',
            '!#else',
            '||active.example.com^',
            '!#endif',
        ].join('\n')));
        expect(records[1].cond).toHaveLength(1);
    });
});
