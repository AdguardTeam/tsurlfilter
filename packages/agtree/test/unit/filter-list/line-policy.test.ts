import { describe, expect, it } from 'vitest';

import { FilterListConverter } from '../../../src/converter/filter-list';
import { RawFilterListConverter } from '../../../src/converter/raw-filter-list';
import { FilterListPipeline } from '../../../src/filter-list/pipeline';
import { FilterListScanner } from '../../../src/filter-list/scanner';
import { FilterListGenerator } from '../../../src/generator/filterlist-generator';
import { findLineEnd } from '../../../src/utils/lines/find-line-end';
import { firstLineStart } from '../../../src/utils/lines/first-line-start';
import { skipLineBreak } from '../../../src/utils/lines/skip-line-break';
import { PositionProvider } from '../../../src/utils/position-provider';

/**
 * Splits a text with the exported line helpers.
 *
 * @param source Source text.
 *
 * @returns Start and end offset of every line.
 */
function linesOf(source: string): [number, number][] {
    const lines: [number, number][] = [];
    let start = firstLineStart(source);
    while (start < source.length) {
        const end = findLineEnd(source, start);
        lines.push([start, end]);
        start = skipLineBreak(source, end);
    }
    return lines;
}

/**
 * Collects the line ranges which the scanner reports.
 *
 * @param source Source text.
 *
 * @returns Start and end offset of every line.
 */
function scannedLinesOf(source: string): [number, number][] {
    const lines: [number, number][] = [];
    const add = (start: number, end: number): void => {
        lines.push([start, end]);
    };
    new FilterListScanner().scan(
        source,
        (_, start, end) => add(start, end),
        add,
        (_, start, end) => add(start, end),
    );
    return lines;
}

const NETWORK = '||a.com^';

describe('line policy', () => {
    it.each<[string, string, string[]]>([
        ['an empty text', '', []],
        ['a text with only a byte order mark', '\uFEFF', []],
        ['a byte order mark and CRLF', '\uFEFF\r\n', ['']],
        ['a lone CR', '\r', ['']],
        ['LF', `${NETWORK}\n! b`, [NETWORK, '! b']],
        ['CRLF', `${NETWORK}\r\n! b`, [NETWORK, '! b']],
        ['CR', `${NETWORK}\r! b`, [NETWORK, '! b']],
        ['LF before CR', `${NETWORK}\n\r! b`, [NETWORK, '', '! b']],
        ['mixed line breaks', `${NETWORK}\r\n\r\n! b\r! c\n`, [NETWORK, '', '! b', '! c']],
        ['a line break at the end', `${NETWORK}\n`, [NETWORK]],
        ['two line breaks at the end', `${NETWORK}\n\n`, [NETWORK, '']],
        ['a byte order mark before a rule', `\uFEFF${NETWORK}`, [NETWORK]],
        ['a byte order mark on the second line', `${NETWORK}\n\uFEFF! b`, [NETWORK, '\uFEFF! b']],
        ['a form feed', 'example.com##.a\fexample.org##.b', ['example.com##.a\fexample.org##.b']],
        ['a form feed at rule ends', `\f${NETWORK}\f`, [`\f${NETWORK}\f`]],
        ['a vertical tab', '! a\v! b', ['! a\v! b']],
        ['NEL', '! a\u0085! b', ['! a\u0085! b']],
        ['a line separator', '! a\u2028! b', ['! a\u2028! b']],
        ['a line separator at the end', `${NETWORK}\u2028`, [`${NETWORK}\u2028`]],
        ['a paragraph separator', '! a\u2029! b', ['! a\u2029! b']],
        ['an invalid rule', `#%#//scriptlet(\n${NETWORK}\n`, ['#%#//scriptlet(', NETWORK]],
    ])('gives the same lines on every path for %s', (_, source, expected) => {
        const lines = linesOf(source);
        const list = new FilterListPipeline().parse(source, { isLocIncluded: true, tolerant: true });

        expect(lines.map(([start, end]) => source.slice(start, end))).toEqual(expected);
        expect(scannedLinesOf(source)).toEqual(lines);
        expect(list.children.map(({ start, end }) => [start, end])).toEqual(lines);

        const positions = new PositionProvider(source);
        expect(lines.map(([start]) => positions.convertOffsetToPosition(start)?.line))
            .toEqual(expected.map((__, index) => index + 1));

        const raw = RawFilterListConverter.convertToAdg(source);
        expect(raw.converted).toBe(source);
        expect(raw.getOriginalContent()).toBe(source);
    });

    it.each(['\n', '\r\n', '\r'])('converts every line of a list with a byte order mark and %j', (lineBreak) => {
        const rules = ['a.com##+js(nowoif)', '||b.com^$1p', '! c'];
        const source = `\uFEFF${rules.join(lineBreak)}${lineBreak}`;
        const result = RawFilterListConverter.convertToAdg(source);
        const lines = linesOf(result.converted);

        expect(lines).toHaveLength(3);
        expect(result.converted.startsWith('\uFEFF')).toBe(true);
        expect(lines.map(([start]) => result.getOriginalRuleText(start))).toEqual(rules);
        // The first line can also be asked for by the start of the text
        expect(result.getOriginalRuleText(0)).toBe(rules[0]);
        expect(result.getRuleText(0)).toBe(result.converted.slice(...lines[0]));
        expect(result.getOriginalContent()).toBe(source);
    });

    it.each([
        ['with', 'a.com##+js(nowoif)\n||b.com^\n'],
        ['without', 'a.com##+js(nowoif)\n||b.com^'],
    ])('gives the same text from both converters %s a line break at the end', (_, source) => {
        const converted = FilterListConverter.convertToAdg(new FilterListPipeline().parse(source)).result;

        expect(FilterListGenerator.generate(converted)).toBe(RawFilterListConverter.convertToAdg(source).converted);
    });

    it('converts a scriptlet rule with a form feed as one line', () => {
        const source = 'a.com##+js(nowoif)\fb.com##+js(nowoif)';
        const list = new FilterListPipeline().parse(source, { tolerant: true });

        expect(list.children).toHaveLength(1);
        expect(linesOf(RawFilterListConverter.convertToAdg(source).converted)).toHaveLength(1);
        expect(FilterListConverter.convertToAdg(list).result.children).toHaveLength(1);
    });

    it('stays at an offset where no line break starts', () => {
        expect(skipLineBreak('ab', 1)).toBe(1);
        expect(skipLineBreak('ab', 2)).toBe(2);
        expect(skipLineBreak('\f\n', 0)).toBe(0);
    });
});
