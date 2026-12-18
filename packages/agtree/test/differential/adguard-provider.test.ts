import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { platformsConfig } from '@adguard/filters-compiler';
import { FiltersDownloader } from '@adguard/filters-downloader';

import { ConditionBranch, LineSplitter } from '../../scripts/shared/lines';
import {
    AdGuardBaseProvider,
    type AdGuardFilterMetadata,
    type AdGuardFilterRevision,
    AdGuardPlatformResolver,
    AdGuardProviderRegistry,
} from '../../scripts/shared/providers';
import { OperationStatus } from '../../scripts/shared/status';

import { generateWithPinnedCompiler } from './fixtures/adguard-compiler-oracle';

const readFixture = (name: string): string => readFileSync(
    new URL(`fixtures/${name}`, import.meta.url),
    'utf8',
);

const intermediate = readFixture('adguard-base-intermediate.txt');
const reference = readFixture('adguard-base-windows.txt');
const metadata = JSON.parse(readFixture('adguard-base-metadata.json')) as AdGuardFilterMetadata;
const revision = JSON.parse(readFixture('adguard-base-revision.json')) as AdGuardFilterRevision;
const DIFF_PATH = '! Diff-Path: ../patches/2/2-s-0-3600.patch';

describe('AdGuard Base windows provider', () => {
    it('matches the FiltersDownloader condition stage', () => {
        const records = LineSplitter.withProvenance('filter_2_Base', intermediate);
        const actual = AdGuardPlatformResolver.resolveConditions(
            records,
            platformsConfig.WINDOWS.defines,
        ).map((record) => record.text);
        const expected = FiltersDownloader.resolveConditions(
            LineSplitter.split(intermediate),
            platformsConfig.WINDOWS.defines,
        );

        expect(actual).toEqual(expected);
    });

    it('generates the complete platform output byte for byte', () => {
        const generated = AdGuardBaseProvider.generate({ intermediate, metadata, revision });

        expect(generated.text.startsWith('! Checksum: ')).toBe(true);
        expect(generated.text).toBe(reference);
        expect(Buffer.from(generated.text).equals(Buffer.from(reference))).toBe(true);
        expect(generated.records.map((record) => record.out)).toEqual([
            '!+ PLATFORM(corelibs)',
            '||example.com^',
            '!+ NOT_PLATFORM(mac)',
            'example.org##.banner',
            '||example.com^',
            '! Comment',
        ]);
        expect(generated.records[1].appliedHint).toBe('!+ PLATFORM(corelibs)');
    });

    it('verifies the header, body, line endings, and final bytes together', () => {
        const verification = AdGuardBaseProvider.verify({
            intermediate,
            metadata,
            revision,
            reference,
        });
        const changedHeader = reference.replace('! Version: 1.2.3', '! Version: 9.9.9');
        const failed = AdGuardBaseProvider.verify({
            intermediate,
            metadata,
            revision,
            reference: changedHeader,
        });

        expect(verification.status).toBe(OperationStatus.Passed);
        expect(verification.bytes).toBe(Buffer.byteLength(reference));
        expect(verification.lines).toBe(12);
        expect(verification.firstDifference).toBeNull();
        expect(failed.status).toBe(OperationStatus.Failed);
        expect(failed.firstDifference).not.toBeNull();
    });

    it('includes a pinned post-build Diff-Path in the full output and checksum', () => {
        const diffReference = readFixture('adguard-base-windows-diff.txt');
        const verification = AdGuardBaseProvider.verify({
            intermediate,
            metadata,
            revision,
            diffPath: DIFF_PATH,
            reference: diffReference,
        });

        expect(verification.status).toBe(OperationStatus.Passed);
        expect(verification.text).toBe(diffReference);
        expect(verification.lines).toBe(13);
    });

    it('rejects a changed Diff-Path even when its checksum is updated', () => {
        const changedReference = readFixture('adguard-base-windows-changed-diff.txt');
        const verification = AdGuardBaseProvider.verify({
            intermediate,
            metadata,
            revision,
            diffPath: DIFF_PATH,
            reference: changedReference,
        });

        expect(verification.status).toBe(OperationStatus.Failed);
        expect(verification.firstDifference).not.toBeNull();
    });

    it.each([
        ['CRLF to LF', reference.replace(/\r\n/g, '\n'), reference.indexOf('\r')],
        ['final terminator addition', `${reference}\r\n`, Buffer.byteLength(reference)],
        ['final LF removal', `${reference}\r`, Buffer.byteLength(reference)],
        ['final body byte removal', reference.slice(0, -1), Buffer.byteLength(reference) - 1],
        ['final body byte change', `${reference.slice(0, -1)}X`, Buffer.byteLength(reference) - 1],
    ])('reports the first difference for %s', (_name, changedReference, expectedDifference) => {
        const verification = AdGuardBaseProvider.verify({
            intermediate,
            metadata,
            revision,
            reference: changedReference,
        });

        expect(verification.status).toBe(OperationStatus.Failed);
        expect(verification.firstDifference).toBe(expectedDifference);
    });

    it('expands locked includes before cleanup and keeps their file provenance', () => {
        const rootPath = 'filters/filter_2_Base/filter.txt';
        const firstPath = 'filters/filter_2_Base/parts/first.txt';
        const secondPath = 'filters/filter_2_Base/parts/second.txt';
        const records = LineSplitter.withProvenance(rootPath, [
            '!#include parts/first.txt',
            '||example.com^',
            '!#include parts/second.txt',
            '!#if false',
            '!#include parts/missing.txt',
            '!#endif',
        ].join('\n'));
        const configuration = {
            ...platformsConfig.WINDOWS,
            configuration: {
                ignoreRuleHints: false,
                removeRulePatterns: ['^drop\\.example\\.org$'],
                replacements: [{ from: 'replacement\\.example\\.com', to: 'replacement.example.org' }],
            },
        };

        const resolved = AdGuardPlatformResolver.resolve(records, configuration, {
            [firstPath]: [
                '!+ PLATFORM(corelibs)',
                'example.org##.hinted',
                '||example.com^',
            ].join('\n'),
            [secondPath]: [
                'drop.example.org',
                '||replacement.example.com^',
            ].join('\n'),
        });

        expect(resolved.map((record) => record.out)).toEqual([
            '!+ PLATFORM(corelibs)',
            'example.org##.hinted',
            '||example.com^',
            '||replacement.example.org^',
        ]);
        expect(resolved[1]).toMatchObject({ file: firstPath, line: 2 });
        expect(resolved[3]).toMatchObject({ file: secondPath, line: 2 });
    });

    it('matches pinned compiler normalization for include-bearing outputs', async () => {
        const includeIntermediate = [
            '!#include parts/extra.txt',
            '||root.example.com^',
        ].join('\r\n');
        const fragment = [
            '!+PLATFORM(windows)',
            '||conversion.example.com^$third-party',
            'example.org##+js(set-constant, foo, bar)',
            'example.net##.ad > div:has-text(ad)',
            "example.org#%#//scriptlet('trusted-set-cookie', 'x', 'y')",
            '#%#//scriptlet(\'set-constant\', \'x\', \'y\')',
            '||trusted.example.org^$replace=/foo/bar/',
            '||excluded.example.org^',
            'example.org##[',
            '||invalid-regex.example.com^$regex=/[/',
        ].join('\n');
        const includeMetadata = { ...metadata, trustLevel: 'low' };
        const sources = {
            'filters/filter_2_Base/parts/extra.txt': fragment,
            'filters/filter_2_Base/exclude.txt': 'excluded.example.org\n',
        };
        const oracle = await generateWithPinnedCompiler({
            intermediate: includeIntermediate,
            metadata: includeMetadata,
            revision,
            sources,
        });

        const generated = AdGuardBaseProvider.generate({
            intermediate: includeIntermediate,
            metadata: includeMetadata,
            revision: oracle.revision,
            sources,
        });

        expect(generated.text).toBe(oracle.text);
        expect(generated.records.map((record) => record.out)).toEqual([
            '!+ PLATFORM(windows)',
            '||conversion.example.com^$third-party',
            'example.net#?#.ad > div:contains(ad)',
            '||root.example.com^',
        ]);
        expect(generated.text).not.toContain('trusted.example.org');
        expect(generated.text).not.toContain('excluded.example.org');
        expect(generated.text).not.toContain('invalid-regex.example.com');
        expect(generated.text).not.toContain('example.org##[');
        expect(generated.records[2]).toMatchObject({
            file: 'filters/filter_2_Base/parts/extra.txt',
            line: 4,
        });
    });

    it('matches pinned compiler preprocessing for a Diff-Path include line', async () => {
        const includeIntermediate = [
            '!#include parts/extra.txt',
            '||root.example.com^',
        ].join('\r\n');
        const includePath = 'filters/filter_2_Base/parts/extra.txt';
        const includeMetadata = { ...metadata, trustLevel: 'low' };
        const sources = {
            [includePath]: [
                '! Diff-Path: ../patches/2/2-s-1.patch',
                '||one.example.org^',
            ].join('\n'),
        };
        const oracle = await generateWithPinnedCompiler({
            intermediate: includeIntermediate,
            metadata: includeMetadata,
            revision,
            sources,
        });

        const generated = AdGuardBaseProvider.generate({
            intermediate: includeIntermediate,
            metadata: includeMetadata,
            revision: oracle.revision,
            sources,
        });

        expect(generated.text).toBe(oracle.text);
        expect(generated.text).not.toContain('! Diff-Path:');
        expect(generated.records.map((record) => record.out)).toEqual([
            '||one.example.org^',
            '||root.example.com^',
        ]);
        expect(generated.records[0]).toMatchObject({ file: includePath, line: 2 });
    });

    it('matches pinned compiler preprocessing for a blank line between hint and rule', async () => {
        const includeIntermediate = [
            '!#include parts/extra.txt',
            '||root.example.com^',
        ].join('\r\n');
        const includePath = 'filters/filter_2_Base/parts/extra.txt';
        const includeMetadata = { ...metadata, trustLevel: 'low' };
        const sources = {
            [includePath]: [
                '!+ NOT_CONVERT',
                '',
                '||example.org^',
            ].join('\n'),
        };
        const oracle = await generateWithPinnedCompiler({
            intermediate: includeIntermediate,
            metadata: includeMetadata,
            revision,
            sources,
        });

        const generated = AdGuardBaseProvider.generate({
            intermediate: includeIntermediate,
            metadata: includeMetadata,
            revision: oracle.revision,
            sources,
        });

        expect(generated.text).toBe(oracle.text);
        expect(generated.records.map((record) => record.out)).toEqual([
            '!+ NOT_CONVERT',
            '||example.org^',
            '||root.example.com^',
        ]);
        expect(generated.records[0]).toMatchObject({ file: includePath, line: 1 });
        expect(generated.records[1]).toMatchObject({ file: includePath, line: 3 });
    });

    it('matches pinned compiler preprocessing for a leading-space condition', async () => {
        const includeIntermediate = [
            '!#include parts/extra.txt',
            '||root.example.com^',
        ].join('\r\n');
        const includePath = 'filters/filter_2_Base/parts/extra.txt';
        const includeMetadata = { ...metadata, trustLevel: 'low' };
        const sources = {
            [includePath]: [
                '  !#if false',
                '||hidden.example.org^',
                '!#endif',
                '||kept.example.org^',
            ].join('\n'),
        };
        const oracle = await generateWithPinnedCompiler({
            intermediate: includeIntermediate,
            metadata: includeMetadata,
            revision,
            sources,
        });

        const generated = AdGuardBaseProvider.generate({
            intermediate: includeIntermediate,
            metadata: includeMetadata,
            revision: oracle.revision,
            sources,
        });

        expect(generated.text).toBe(oracle.text);
        expect(generated.records.map((record) => record.out)).toEqual([
            '||kept.example.org^',
            '||root.example.com^',
        ]);
        expect(generated.records[0]).toMatchObject({ file: includePath, line: 4 });
    });

    it('refuses an active include that has no locked input', () => {
        const records = LineSplitter.withProvenance(
            'filters/filter_2_Base/filter.txt',
            '!#include parts/missing.txt',
        );

        expect(() => AdGuardPlatformResolver.resolve(records, platformsConfig.WINDOWS, {}))
            .toThrow(/include.*locked|locked.*include/i);
    });

    it('expands nested Base includes with deepest provenance and ordered conditions', () => {
        const firstPath = 'filters/filter_2_Base/parts/first.txt';
        const secondPath = 'filters/filter_2_Base/parts/nested/second.txt';
        const generated = AdGuardBaseProvider.generate({
            intermediate: [
                '!#if adguard',
                '!#include parts/first.txt',
                '!#endif',
            ].join('\n'),
            metadata,
            revision,
            sources: {
                [firstPath]: [
                    '!#if cap_html_filtering',
                    '!#include nested/second.txt',
                    '!#endif',
                ].join('\n'),
                [secondPath]: [
                    '!#if adguard_app_windows',
                    '||example.com^',
                    '!#endif',
                ].join('\n'),
            },
        });

        expect(generated.records).toHaveLength(1);
        expect(generated.records[0]).toMatchObject({
            file: secondPath,
            line: 2,
            out: '||example.com^',
            cond: [
                { expr: 'adguard', branch: ConditionBranch.If },
                { expr: 'cap_html_filtering', branch: ConditionBranch.If },
                { expr: 'adguard_app_windows', branch: ConditionBranch.If },
            ],
        });
    });

    it('rejects a self-include cycle through the Base provider', () => {
        const selfPath = 'filters/filter_2_Base/parts/self.txt';

        expect(() => AdGuardBaseProvider.generate({
            intermediate: '!#include parts/self.txt',
            metadata,
            revision,
            sources: { [selfPath]: '!#include self.txt' },
        })).toThrow(/include cycle/i);
    });

    it('rejects a two-file include cycle through the Base provider', () => {
        const firstPath = 'filters/filter_2_Base/parts/first.txt';
        const secondPath = 'filters/filter_2_Base/parts/second.txt';

        expect(() => AdGuardBaseProvider.generate({
            intermediate: '!#include parts/first.txt',
            metadata,
            revision,
            sources: {
                [firstPath]: '!#include second.txt',
                [secondPath]: '!#include first.txt',
            },
        })).toThrow(/include cycle/i);
    });

    it('keeps duplicates that are not adjacent, like FiltersCompiler', () => {
        const records = LineSplitter.withProvenance('mini.txt', [
            '||example.com^',
            '||example.org^',
            '||example.com^',
        ].join('\n'));

        const resolved = AdGuardPlatformResolver.resolve(records, platformsConfig.WINDOWS);

        expect(resolved.map((record) => record.out)).toEqual([
            '||example.com^',
            '||example.org^',
            '||example.com^',
        ]);
    });

    it('applies removals and replacements after adjacent duplicate removal', () => {
        const records = LineSplitter.withProvenance('mini.txt', [
            '||example.com^',
            '||example.com^',
            '!+ PLATFORM(corelibs)',
            'drop.example.org',
        ].join('\n'));
        const configuration = {
            ...platformsConfig.WINDOWS,
            configuration: {
                ignoreRuleHints: false,
                removeRulePatterns: ['^drop\\.example\\.org$'],
                replacements: [{ from: 'example\\.com', to: 'example.org' }],
            },
        };

        const resolved = AdGuardPlatformResolver.resolve(records, configuration);

        expect(resolved.map((record) => record.out)).toEqual(['||example.org^']);
    });

    it('registers only Base and windows in this slice', () => {
        expect(AdGuardProviderRegistry.get('filter_2_Base', 'windows')).toBe(AdGuardBaseProvider);
        expect(AdGuardBaseProvider.lockRequests.map((request) => request.path)).toEqual([
            'filters/filter_2_Base/filter.txt',
            'filters/filter_2_Base/metadata.json',
            'filters/filter_2_Base/revision.json',
            'platforms/windows/filters/2.txt',
        ]);
        expect(() => AdGuardProviderRegistry.get('filter_2_Base', 'mac')).toThrow(/not registered/i);
        expect(() => AdGuardProviderRegistry.get('filter_14_Annoyances', 'windows')).toThrow(/not registered/i);
    });
});
