import { describe, expect, it } from 'vitest';

import { FiltersDownloader } from '@adguard/filters-downloader';

import { ConditionBranch, LineSplitter } from '../../scripts/shared/lines';
import { AdGuardPlatformResolver } from '../../scripts/shared/providers';

const DEFINES = { adguard: true, cap_html_filtering: true };

const resolveWithTool = (text: string): string[] => AdGuardPlatformResolver.resolveConditions(
    LineSplitter.withProvenance('mini.txt', text),
    DEFINES,
).map((record) => record.text);

const resolveWithDownloader = (text: string): string[] => FiltersDownloader.resolveConditions(
    LineSplitter.split(text),
    DEFINES,
);

describe('shared line splitter', () => {
    it('splits LF and CRLF and drops only the final newline element', () => {
        expect(LineSplitter.split('first\r\nsecond\n\n')).toEqual(['first', 'second', '']);
        expect(LineSplitter.split('')).toEqual([]);
        expect(LineSplitter.split('\n')).toEqual(['']);
        expect(LineSplitter.split('without-newline')).toEqual(['without-newline']);
    });

    it('rejects lone CR instead of treating it as a line break', () => {
        expect(() => LineSplitter.split('first\rsecond')).toThrow(/lone CR/i);
        expect(() => LineSplitter.split('first\r\nsecond\r')).toThrow(/lone CR/i);
    });

    it('does not treat form feed as a line break', () => {
        expect(LineSplitter.split('first\fsecond\n')).toEqual(['first\fsecond']);
    });

    it('strips a leading BOM from the first line only', () => {
        const records = LineSplitter.withProvenance('mini.txt', '\uFEFFfirst\n\uFEFFsecond');

        expect(records.map((record) => record.text)).toEqual(['first', '\uFEFFsecond']);
        expect(records[0]).toMatchObject({ file: 'mini.txt', line: 1 });
    });

    it('keeps nested condition, hint, and affinity provenance', () => {
        const records = LineSplitter.withProvenance('filters/filter_2_Base/filter.txt', [
            '!#safari_cb_affinity(test)',
            '!#if adguard',
            '!+ PLATFORM(corelibs)',
            '||example.com^',
            '!#if cap_html_filtering',
            'example.org##.banner',
            '!#else',
            '||inactive.example.org^',
            '!#endif',
            '!#endif',
            '!#safari_cb_affinity',
            '||outside.example.com^',
        ].join('\r\n'));

        expect(records[3]).toMatchObject({
            line: 4,
            text: '||example.com^',
            hint: '!+ PLATFORM(corelibs)',
            affinity: 'test',
            cond: [{ expr: 'adguard', branch: ConditionBranch.If }],
        });
        expect(records[5].cond).toEqual([
            { expr: 'adguard', branch: ConditionBranch.If },
            { expr: 'cap_html_filtering', branch: ConditionBranch.If },
        ]);
        expect(records[6].cond).toEqual([
            { expr: 'adguard', branch: ConditionBranch.If },
        ]);
        expect(records[7].cond).toEqual([
            { expr: 'adguard', branch: ConditionBranch.If },
            { expr: 'cap_html_filtering', branch: ConditionBranch.Else },
        ]);
        expect(records[10].affinity).toBeNull();
        expect(records[10].cond).toEqual([]);
    });

    it('matches nested downloader conditions and column-zero recognition', () => {
        const text = [
            '!#if adguard',
            '||example.com^',
            '!#if cap_html_filtering',
            'example.org##.banner',
            '!#else',
            '||inactive.example.org^',
            '!#endif',
            '!#else',
            '||else.example.com^',
            '!#endif',
            '  !#if adguard',
            '  !#else',
            '  !#endif',
        ].join('\n');

        expect(resolveWithTool(text)).toEqual(resolveWithDownloader(text));
        expect(resolveWithTool(text).slice(-3)).toEqual([
            '  !#if adguard',
            '  !#else',
            '  !#endif',
        ]);
    });

    it.each([
        ['unterminated if', '!#if adguard\n||example.com^'],
        ['unexpected endif', '!#endif'],
        ['unexpected else', '!#else'],
        ['duplicate else', '!#if adguard\n!#else\n!#else\n!#endif'],
        ['nested duplicate else', '!#if adguard\n!#if cap_html_filtering\n!#else\n!#else\n!#endif\n!#endif'],
        ['else suffix', '!#if adguard\n!#else unexpected\n!#endif'],
    ])('matches downloader rejection for %s', (_name, text) => {
        expect(() => resolveWithDownloader(text)).toThrow();
        expect(() => resolveWithTool(text)).toThrow();
    });
});
