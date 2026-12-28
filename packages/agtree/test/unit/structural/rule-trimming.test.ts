/**
 * @file Tests for the part of a line that belongs to a rule.
 *
 * Every entry point removes the same padding, and a single rule cannot contain
 * a line break.
 */

import { describe, expect, it } from 'vitest';

import type { ParserCapacity } from '../../../src/ast-builder/capacity';
import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { FilterListScanner } from '../../../src/cursor/filter-list-scanner';
import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { MAX_TOKEN_CAPACITY } from '../../../src/limits';
import { FilterListPipeline } from '../../../src/parser/filter-list-parser';
import { findRuleEnd, findRuleStart, isBlankLine } from '../../../src/shared/rule-range';

const lineTypes = (list: string): string[] => (
    new FilterListPipeline().parse(list).children.map((child) => child.type)
);

describe('rule range', () => {
    it('removes exactly what String.prototype.trim() removes', () => {
        const differences: number[] = [];
        for (let code = 0; code <= 0xffff; code += 1) {
            const text = `${String.fromCharCode(code)}a${String.fromCharCode(code)}`;
            const start = findRuleStart(text, 0, text.length);
            const end = findRuleEnd(text, start, text.length);
            if (text.slice(start, end) !== text.trim()) {
                differences.push(code);
            }
        }
        expect(differences).toEqual([]);
    });

    it.each(['', ' ', '\u00a0', '\v', '\f', '\r', '\ufeff', ' \t\u3000'])('sees %j as blank', (text) => {
        expect(isBlankLine(text)).toBe(true);
    });

    it('does not look outside of the given line', () => {
        expect(findRuleStart('a  b', 1, 3)).toBe(3);
        expect(findRuleEnd('a  b', 1, 3)).toBe(1);
        expect(isBlankLine('a  b', 1, 3)).toBe(true);
        expect(isBlankLine('a  b', 1)).toBe(false);
    });
});

describe('line break inside a single rule', () => {
    it.each([
        ['||a^\n||b^', 4, 5],
        ['||a^\r||b^', 4, 5],
        ['||a^\r\n||b^', 4, 6],
        [' ||a^\n||b^\n', 5, 6],
        ['##div\n.foo:style(color:red)', 5, 6],
        ['##div\r\n.foo:style(color:red)', 5, 7],
        ['! comment\n! comment', 9, 10],
    ])('rejects %j over the line break', (input, start, end) => {
        for (const run of [
            (): unknown => new RuleParserPipeline().parse(input),
            (): unknown => new RuleParserPipeline().parseStructural(input),
        ]) {
            let thrown: unknown;
            try {
                run();
            } catch (error) {
                thrown = error;
            }
            expect(thrown).toBeInstanceOf(AdblockSyntaxError);
            expect(thrown).toMatchObject({ message: 'A rule cannot contain a line break', start, end });
        }
    });

    it.each<[string, ParserCapacity]>([
        ['more tokens than the hard cap', {}],
        ['more tokens than a buffer that cannot grow', { tokenCapacity: 4, grow: false }],
    ])('reports the line break of a text with %s', (_, capacity) => {
        const input = `||a.b^\n${'.'.repeat(MAX_TOKEN_CAPACITY)}`;
        const parser = new RuleParserPipeline(capacity);

        expect(() => parser.parse(input)).toThrow(AdblockSyntaxError);
        expect(() => parser.parse(input)).toThrow('A rule cannot contain a line break');
    });

    it.each(['\n||a^', '||a^\n', '||a^\r\n'])('accepts the padding of %j', (input) => {
        expect(new RuleParserPipeline().parse(input).type).toBe('NetworkRule');
    });
});

describe('padding in a filter list', () => {
    it('reads a list with a byte order mark and a blank line', () => {
        expect(lineTypes('\ufeff[Adblock Plus 2.0]\n! Title: x\n \n')).toEqual([
            'AgentCommentRule',
            'MetadataCommentRule',
            'EmptyRule',
        ]);
    });

    it.each(['\u00a0', '\v', '\ufeff', '\u2028'])('creates the same empty rule from %j on both paths', (line) => {
        const [first] = new FilterListPipeline().parse(`${line}\n||a^`).children;
        expect({ ...first, raws: undefined }).toEqual({
            ...new RuleParserPipeline().parse(line),
            raws: undefined,
        });
        expect(first.type).toBe('EmptyRule');
    });

    it('reports the whole line to the scanner callbacks', () => {
        const ranges: [string, number, number][] = [];
        new FilterListScanner().scan(
            ' ||a^ \r\n \u00a0\n##.b\t',
            (_kind, start, end) => ranges.push(['rule', start, end]),
            (start, end) => ranges.push(['empty', start, end]),
        );
        expect(ranges).toEqual([
            ['rule', 0, 6],
            ['empty', 8, 10],
            ['rule', 11, 16],
        ]);
    });

    it('splits a lone carriage return and does not join continued lines', () => {
        expect(lineTypes('||a^\r||b^')).toEqual(['NetworkRule', 'NetworkRule']);
        expect(lineTypes('a \\\n  b')).toEqual(['NetworkRule', 'NetworkRule']);
    });
});
