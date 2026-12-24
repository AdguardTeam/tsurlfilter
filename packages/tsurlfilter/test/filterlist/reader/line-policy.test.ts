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
        const text = '||a^\f||b^\n\n||c^';

        expect(getRuleSourceText(0, text)).toBe('||a^\f||b^');
        expect(getRuleSourceText(10, text)).toBeNull();
        expect(getRuleSourceText(11, text)).toBe('||c^');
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

describe('engine', () => {
    it.each([
        ['CR', '||a.com^\rexample.com##.ad\r||b.com^'],
        ['a byte order mark', '\uFEFF||a.com^\nexample.com##.ad\n||b.com^'],
    ])('loads every rule of a list with %s', (_, content) => {
        const engine = Engine.createSync({ filters: [{ id: 1, content }] });

        for (const host of ['a.com', 'b.com']) {
            const request = new Request(`https://${host}/`, null, RequestType.Document);
            expect(engine.matchRequest(request).getBasicResult()).not.toBeNull();
        }

        const page = new Request('https://example.com/', null, RequestType.Document);
        expect(engine.getCosmeticResult(page, CosmeticOption.CosmeticOptionAll).elementHiding.specific).toHaveLength(1);
    });
});
