import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { platformsConfig } from '@adguard/filters-compiler';
import { FiltersDownloader } from '@adguard/filters-downloader';

import { LineSplitter } from '../../scripts/shared/lines';
import {
    AdGuardBaseProvider,
    type AdGuardFilterMetadata,
    type AdGuardFilterRevision,
    AdGuardPlatformResolver,
    AdGuardProviderRegistry,
} from '../../scripts/shared/providers';
import { OperationStatus } from '../../scripts/shared/status';

const readFixture = (name: string): string => readFileSync(
    new URL(`fixtures/${name}`, import.meta.url),
    'utf8',
);

const intermediate = readFixture('adguard-base-intermediate.txt');
const reference = readFixture('adguard-base-windows.txt');
const metadata = JSON.parse(readFixture('adguard-base-metadata.json')) as AdGuardFilterMetadata;
const revision = JSON.parse(readFixture('adguard-base-revision.json')) as AdGuardFilterRevision;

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
            reference: diffReference,
        });

        expect(verification.status).toBe(OperationStatus.Passed);
        expect(verification.text).toBe(diffReference);
        expect(verification.lines).toBe(13);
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
