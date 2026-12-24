/**
 * @file Every line reader splits a list into the same lines as AGTree.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterAll,
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';

import { FilterListPipeline } from '@adguard/agtree';

import { CosmeticOption } from '../../../src/engine/cosmetic-option';
import { Engine } from '../../../src/engine/engine';
import { FilterList } from '../../../src/filterlist/filter-list';
import { FilterRuleList } from '../../../src/filterlist/filter-rule-list';
import { BufferLineReader } from '../../../src/filterlist/reader/buffer-line-reader';
import { FileLineReader } from '../../../src/filterlist/reader/file-line-reader';
import { type ILineReader } from '../../../src/filterlist/reader/line-reader';
import { StringLineReader } from '../../../src/filterlist/reader/string-line-reader';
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
const readAll = (reader: ILineReader): [number, string][] => {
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

describe('line readers', () => {
    let directory: string;

    beforeAll(() => {
        directory = mkdtempSync(path.join(tmpdir(), 'line-policy-'));
    });

    afterAll(() => {
        rmSync(directory, { recursive: true });
    });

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
    ])('split %s like the parser', (_, text, expected) => {
        const parsed = new FilterListPipeline().parse(text, { isLocIncluded: true }).children
            .map(({ start, end }): [number, string] => [start!, text.slice(start, end)]);
        const byteLength = (part: string): number => new TextEncoder().encode(part).length;

        expect(parsed.map(([, line]) => line)).toEqual(expected);
        expect(readAll(new StringLineReader(text))).toEqual(parsed);

        const linesInBytes = parsed.map(([start, line]) => [byteLength(text.slice(0, start)), line]);
        expect(readAll(new BufferLineReader(new TextEncoder().encode(text)))).toEqual(linesInBytes);

        const file = path.join(directory, 'list.txt');
        writeFileSync(file, text);
        expect(readAll(new FileLineReader(file))).toEqual(linesInBytes);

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
    ])('have no position after the last line of %j', (text) => {
        const readers = [
            new StringLineReader(text),
            new BufferLineReader(new TextEncoder().encode(text)),
        ];

        for (const reader of readers) {
            text.split('\n').forEach(() => reader.readLine());
            expect(reader.getCurrentPos()).toBe(-1);
        }
    });

    it('find a line break as the parser does', () => {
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
