/**
 * @file The line reader splits a list into the same lines as AGTree.
 */

import { describe, expect, it } from 'vitest';

import { FilterListPipeline } from '@adguard/agtree';

import { CosmeticOption } from '../../../src/engine/cosmetic-option';
import { Engine } from '../../../src/engine/engine';
import { FilterList } from '../../../src/filterlist/filter-list';
import { FilterRuleList } from '../../../src/filterlist/filter-rule-list';
import { StringLineReader } from '../../../src/filterlist/reader/string-line-reader';
import { getRuleSourceText } from '../../../src/filterlist/source-map/utils';
import { StringRuleList } from '../../../src/filterlist/string-rule-list';
import { Request } from '../../../src/request';
import { RequestType } from '../../../src/request-type';
import { findNextLineBreakIndex } from '../../../src/utils/string-utils';

/**
 * Reads all lines.
 *
 * @param reader Reader to use.
 *
 * @returns Start position and text of every line.
 */
const readAll = (reader: StringLineReader): [number, string][] => {
    const lines: [number, string][] = [];
    let position = reader.getCurrentPos();
    let line = reader.readLine();

    while (line !== null) {
        lines.push([position, line]);
        position = reader.getCurrentPos();
        line = reader.readLine();
    }

    return lines;
};

describe('line reader', () => {
    it.each<[string, string, string[]]>([
        ['an empty text', '', []],
        ['only a byte order mark', '\uFEFF', []],
        ['a lone CR', '||a^\r||b^', ['||a^', '||b^']],
        ['CR after LF', '||a^\n\r||b^', ['||a^', '', '||b^']],
        ['mixed line breaks', '||a^\r\n\r\n! ő\r||c^\n\n', ['||a^', '', '! ő', '||c^', '']],
        ['CR at the end', '||a^\r', ['||a^']],
        ['a byte order mark before a rule', '\uFEFF||a^\n||b^', ['||a^', '||b^']],
        ['a byte order mark after the start', '||a^\n\uFEFF\n||b^\n\uFEFF', ['||a^', '\uFEFF', '||b^', '\uFEFF']],
        ['a line of white space', '||a^\n \t\n||b^', ['||a^', ' \t', '||b^']],
        ['a form feed', '##.a\f##.b\n||b^', ['##.a\f##.b', '||b^']],
        ['a line separator', '! a\u2028! b', ['! a\u2028! b']],
    ])('splits %s like the parser', (_, text, expected) => {
        const parsed = new FilterListPipeline().parse(text, { isLocIncluded: true }).children
            .map(({ start, end }): [number, string] => [start!, text.slice(start, end)]);

        expect(parsed.map(([, line]) => line)).toEqual(expected);
        expect(readAll(new StringLineReader(text))).toEqual(parsed);

        const list = new StringRuleList(1, text);
        const filterRuleList = new FilterRuleList(1, new FilterList(text, 1));
        for (const [start, line] of parsed) {
            // A line without a rule has no rule text
            const ruleText = line.trim() || null;
            expect(list.retrieveRuleText(start)).toBe(ruleText);
            expect(filterRuleList.retrieveRuleText(start)).toBe(ruleText);
        }
    });

    it.each([
        '||a^',
        '||a^\n||b^',
    ])('has no position after the last line of %j', (text) => {
        const reader = new StringLineReader(text);
        text.split('\n').forEach(() => reader.readLine());

        expect(reader.getCurrentPos()).toBe(-1);
    });

    it('keeps the white space around a rule only in a filter rule list', () => {
        const text = '||a^\n  ||b^ \t\n||c^';

        expect(new FilterRuleList(1, new FilterList(text, 1)).retrieveRuleText(5)).toBe('  ||b^ \t');
        expect(new StringRuleList(1, text).retrieveRuleText(5)).toBe('||b^');
    });

    it('finds the text of a source rule in the same lines', () => {
        const text = '||a^\f||b^\n\n \t\n! c';

        expect(getRuleSourceText(0, text)).toBe('||a^\f||b^');
        expect(getRuleSourceText(10, text)).toBeNull();
        expect(getRuleSourceText(11, text)).toBe(' \t');
        expect(getRuleSourceText(14, text)).toBe('! c');
        expect(getRuleSourceText(17, text)).toBeNull();
        expect(getRuleSourceText(18, text)).toBeNull();
    });

    it('finds no rule text in a list that has only a byte order mark', () => {
        expect(new FilterRuleList(1, new FilterList('\uFEFF', 1)).retrieveRuleText(0)).toBeNull();
        expect(new StringRuleList(1, '\uFEFF').retrieveRuleText(0)).toBeNull();
    });

    it('finds a line break as the parser does', () => {
        expect(findNextLineBreakIndex('a\fb\r\nc')).toEqual([3, 2]);
        expect(findNextLineBreakIndex('a\rb')).toEqual([1, 1]);
        expect(findNextLineBreakIndex('a\nb', 2)).toEqual([3, 0]);
    });
});

/**
 * Finds the rules that apply to a page.
 *
 * @param content Filter list text.
 * @param host Host of the page.
 *
 * @returns Index of every network and element hiding rule that applies.
 */
const getAppliedIndexes = (content: string, host: string): number[] => {
    const engine = Engine.createSync({ filters: [{ id: 1, content }] });
    const page = new Request(`https://${host}/`, null, RequestType.Document);
    const { elementHiding } = engine.getCosmeticResult(page, CosmeticOption.CosmeticOptionAll);
    const networkRule = engine.matchRequest(page).getBasicResult();

    return [...(networkRule ? [networkRule] : []), ...elementHiding.generic, ...elementHiding.specific]
        .map((rule) => rule.getIndex());
};

describe('engine', () => {
    it.each<[string, string, [number, number, number]]>([
        ['lone CR line breaks', '||a.com^\rexample.com##.ad\r||b.com^', [0, 9, 26]],
        ['a byte order mark at the start', '\uFEFF||a.com^\nexample.com##.ad\n||b.com^', [1, 10, 27]],
        ['byte order marks in the middle', '||a.com^\n\uFEFFexample.com##.ad\n\uFEFF||b.com^', [0, 9, 27]],
    ])('applies every rule of a list with %s', (_, content, [first, second, third]) => {
        expect(getAppliedIndexes(content, 'a.com')).toEqual([first]);
        expect(getAppliedIndexes(content, 'example.com')).toEqual([second]);
        expect(getAppliedIndexes(content, 'b.com')).toEqual([third]);
    });

    it('finds a rule after a byte order mark by the index 0 too', () => {
        const content = '\uFEFF||a.com^$from=example.org';
        const engine = Engine.createSync({ filters: [{ id: 1, content }] });

        for (const index of [0, 1]) {
            expect(engine.retrieveRuleText(1, index)).toBe('||a.com^$domain=example.org');
            expect(engine.retrieveOriginalRuleText(1, index)).toBe('||a.com^$from=example.org');
            expect(new StringRuleList(1, content).retrieveRuleText(index)).toBe('||a.com^$from=example.org');
        }
    });

    describe.each([
        ['a space', ' '],
        ['a byte order mark', '\uFEFF'],
        ['a no-break space', '\u00A0'],
        ['a form feed', '\f'],
    ])('applies a rule with %s around it', (_, whiteSpace) => {
        it.each([
            '||example.com^',
            '||example.com^$document',
            '/example\\.com/',
            '*$document,to=example.com',
            '@@||example.com^',
            'example.com##.ad',
            '##.ad',
            '[$domain=example.com]##.ad',
        ])('%s', (rule) => {
            // The line before the rule can be skipped, or it can be a rule too
            for (const line of ['! comment', '||example.org^']) {
                expect(getAppliedIndexes(`${line}\n${whiteSpace}${rule}${whiteSpace}`, 'example.com'))
                    .toEqual([line.length + 1]);
            }
        });
    });
});
