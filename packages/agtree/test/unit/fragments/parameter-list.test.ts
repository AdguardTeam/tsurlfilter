import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { NodeType, type ParameterList } from '../../../src/nodes';
import { QuoteType } from '../../../src/shared/quotes';
import { PL_MAX_PARAMS } from '../../../src/structural/misc/parameter-list';
import { ParameterComponentDialect, parseParameterComponent } from '../../helpers/parse';

/**
 * Expected parameter as value and range, or null for an empty one.
 */
type ExpectedParameter = [value: string, start: number, end: number] | null;

/**
 * Parses a comma-separated list of unquoted or quoted parameters.
 *
 * @param input Parameter list source.
 * @param locations Whether to include locations.
 *
 * @returns Parsed parameter list.
 */
const parse = (input: string, locations = false): ParameterList => (
    parseParameterComponent(input, ParameterComponentDialect.Ubo, locations)
);

/**
 * Checks the parameters with and without locations.
 *
 * @param input Parameter list source.
 * @param expected Expected parameters.
 */
const expectParameters = (input: string, expected: ExpectedParameter[]): void => {
    expect(parse(input)).toEqual({
        type: NodeType.ParameterList,
        children: expected.map((parameter) => parameter && {
            type: NodeType.Parameter, quoteType: QuoteType.None, value: parameter[0],
        }),
    });
    expect(parse(input, true)).toEqual({
        type: NodeType.ParameterList,
        start: 0,
        end: input.length,
        children: expected.map((parameter) => parameter && {
            type: NodeType.Parameter,
            quoteType: QuoteType.None,
            value: parameter[0],
            start: parameter[1],
            end: parameter[2],
        }),
    });
};

describe('comma-separated parameter list parsing', () => {
    test.each<[string, ExpectedParameter[]]>([
        ['a', [['a', 0, 1]]],
        ['content_blockers', [['content_blockers', 0, 16]]],
        [' a ', [['a', 1, 2]]],
        ['a,b', [['a', 0, 1], ['b', 2, 3]]],
        ['a, b', [['a', 0, 1], ['b', 3, 4]]],
        [' a , b ', [['a', 1, 2], ['b', 5, 6]]],
        ['a,b,c', [['a', 0, 1], ['b', 2, 3], ['c', 4, 5]]],
    ])('splits and trims the parameters of "%s"', (input, expected) => {
        expectParameters(input, expected);
    });

    test.each<[string, ExpectedParameter[]]>([
        [',b', [null, ['b', 1, 2]]],
        ['a,', [['a', 0, 1], null]],
        [',', [null, null]],
    ])('represents the missing parameters of "%s" as null', (input, expected) => {
        expectParameters(input, expected);
    });

    test('returns no parameters for an empty source', () => {
        expectParameters('', []);
    });

    // An odd number of backslashes before a comma escapes it: the last
    // backslash is removed and the comma stays in the value. An even number
    // leaves the comma as a separator. This matches uBlock Origin.
    test.each<[string, ExpectedParameter[]]>([
        [String.raw`\,`, [[',', 0, 2]]],
        [String.raw`a\,b`, [['a,b', 0, 4]]],
        [String.raw`a\\,b`, [[String.raw`a\\`, 0, 3], ['b', 4, 5]]],
        [String.raw`a\\\,b`, [[String.raw`a\\,b`, 0, 6]]],
        [String.raw`a\\\\,b`, [[String.raw`a\\\\`, 0, 5], ['b', 6, 7]]],
        [String.raw`a\\\\\,b`, [[String.raw`a\\\\,b`, 0, 8]]],
        [String.raw`\\,`, [[String.raw`\\`, 0, 2], null]],
        [String.raw`a\,b\,c`, [['a,b,c', 0, 7]]],
        [String.raw`a\,b,c`, [['a,b', 0, 4], ['c', 5, 6]]],
        // A quote without a pair is a plain character
        [String.raw`'a\,b`, [["'a,b", 0, 5]]],
    ])('resolves the backslashes before the commas of %s', (input, expected) => {
        expectParameters(input, expected);
    });

    test('accepts the maximum number of parameters', () => {
        expect(parse(new Array(PL_MAX_PARAMS).fill('a').join(',')).children).toHaveLength(PL_MAX_PARAMS);
    });

    test('rejects more parameters than the maximum and reports the list range', () => {
        const input = new Array(PL_MAX_PARAMS + 1).fill('a').join(',');

        expect(() => parse(input)).toThrow(AdblockSyntaxError);
        expect(() => parse(input)).toThrow(expect.objectContaining({
            message: 'Parameter list exceeds the maximum of 32 parameters',
            start: 0,
            end: input.length,
        }));
    });
});
