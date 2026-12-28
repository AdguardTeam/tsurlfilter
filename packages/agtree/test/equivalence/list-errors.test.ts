import { describe, expect, it } from 'vitest';

import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
import { type AnyRule, NodeType } from '../../src/nodes';
import { ERROR_CODES, Grammar } from '../api/error-codes';
import {
    ALL_BODIES,
    type CaseParseOptions,
    parseAst,
    parseList,
} from '../helpers/parse';

const OPTIONS: CaseParseOptions = {
    locations: true,
    bodies: ALL_BODIES,
};

const FIRST_LINE = '||a.com^\n';

const RULES = Object.values(ERROR_CODES)
    .flatMap(({ examples }) => examples)
    .filter(([grammar, input]) => grammar === Grammar.Rule && !/[\r\n]/.test(input))
    .map(([, input]) => input);

/**
 * Range of a syntax error.
 */
type ErrorRange = [start: number | undefined, end: number | undefined];

/**
 * Parses a single rule.
 *
 * @param rule Rule text.
 *
 * @returns Range of its syntax error, or `null` for a valid rule.
 */
function getRange(rule: string): ErrorRange | null {
    try {
        parseAst(rule, OPTIONS);
        return null;
    } catch (error) {
        if (error instanceof AdblockSyntaxError) {
            return [error.start, error.end];
        }
        throw error;
    }
}

/**
 * Reads the error range of a rule from a list.
 *
 * @param rule Rule of the list.
 *
 * @returns Range, or `null` for a valid rule.
 */
function getRangeOfNode(rule: AnyRule): ErrorRange | null {
    return rule.type === NodeType.InvalidRule ? [rule.error.start, rule.error.end] : null;
}

describe('errors of the rules in a list', () => {
    // A check inside of `it.fails` below would have no effect
    it('are compared for some rules', () => {
        expect(RULES.filter((rule) => getRange(rule) !== null)).not.toHaveLength(0);
    });

    it.fails('[v6-architecture] the range covers the problem, not the line — remove `fails` if this passes', () => {
        const list = parseList(`${FIRST_LINE}||example.com^$~`, OPTIONS, true);

        expect(getRangeOfNode(list.children[1])).toEqual([24, 25]);
    });

    it.fails('[v6-architecture] the range is the one of the single rule — remove `fails` if this passes', () => {
        const invalid = RULES.filter((rule) => getRange(rule) !== null);
        const list = parseList(FIRST_LINE + invalid.join('\n'), OPTIONS, true);
        let start = FIRST_LINE.length;
        const expected = invalid.map((rule) => {
            const range = getRange(rule)?.map((offset) => (offset ?? NaN) + start);
            start += rule.length + 1;
            return range;
        });

        expect(list.children.slice(1).map(getRangeOfNode)).toEqual(expected);
    });

    it('a single rule has the exact range', () => {
        expect(getRange('||example.com^$~')).toEqual([15, 16]);
    });
});
