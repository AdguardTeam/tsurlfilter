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

const outcome = (resolve: () => string[]): { value?: string[]; error?: string } => {
    try {
        return { value: resolve() };
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
};

const expectConditionParity = (text: string): void => {
    const expected = outcome(() => resolveWithDownloader(text));
    const actual = outcome(() => resolveWithTool(text));
    if (expected.error !== undefined) {
        expect(actual.error).toBeDefined();
    } else {
        expect(actual).toEqual(expected);
    }
};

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

    it('matches the pinned downloader for a nested if without else before an outer else', () => {
        const matchedOuter = [
            '!#if adguard',
            '!#if cap_html_filtering',
            '||inner.example.org^',
            '!#endif',
            '!#else',
            '||outer.example.com^',
            '!#endif',
        ].join('\n');
        const unmatchedOuter = [
            '!#if false',
            '!#if cap_html_filtering',
            '||inner.example.org^',
            '!#endif',
            '!#else',
            '||outer.example.com^',
            '!#endif',
        ].join('\n');

        expect(outcome(() => resolveWithDownloader(matchedOuter)).error).toBeDefined();
        expectConditionParity(matchedOuter);
        expect(resolveWithDownloader(unmatchedOuter)).toEqual([]);
        expectConditionParity(unmatchedOuter);
    });

    it('matches the pinned downloader operand slicing for expressions with and without spaces', () => {
        const expressions = [
            'adguard&&cap_html_filtering',
            'adguard && cap_html_filtering',
            'adguard||cap_html_filtering',
            'adguard || cap_html_filtering',
            '!adguard&&cap_html_filtering',
            '( adguard )',
            'adguard && (cap_html_filtering || false)',
        ];

        for (const expression of expressions) {
            const text = `!#if ${expression}\n||example.com^\n!#endif`;
            expectConditionParity(text);
        }
        expect(resolveWithTool('!#if true&&true\n||example.com^\n!#endif')).toEqual([]);
        expect(resolveWithTool('!#if true && true\n||example.com^\n!#endif'))
            .toEqual(['||example.com^']);
        expect(resolveWithTool('!#if true||false\n||example.com^\n!#endif')).toEqual([]);
        expect(resolveWithTool('!#if true || false\n||example.com^\n!#endif'))
            .toEqual(['||example.com^']);
    });

    it.each([
        ['unterminated if', '!#if adguard\n||example.com^'],
        ['unexpected endif', '!#endif'],
        ['unexpected else', '!#else'],
        ['duplicate else in active branch', '!#if adguard\n!#else\n!#else\n!#endif'],
        ['duplicate else in inactive branch', '!#if false\n!#else\n!#else\n!#endif'],
        ['nested duplicate else', '!#if adguard\n!#if cap_html_filtering\n!#else\n!#else\n!#endif\n!#endif'],
        ['else suffix', '!#if adguard\n!#else unexpected\n!#endif'],
    ])('matches downloader outcome for %s', (_name, text) => {
        expectConditionParity(text);
    });
});
