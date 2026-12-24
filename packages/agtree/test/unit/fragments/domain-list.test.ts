import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import {
    type DomainListSeparator,
    ListItemNodeType,
    ListNodeType,
    RuleCategory,
} from '../../../src/nodes';
import { parseAst, parseDomainComponent } from '../../helpers/parse';

/**
 * Expected domain as value, start offset of the value, and exception flag.
 */
type ExpectedDomain = [value: string, start: number, exception?: boolean];

/**
 * Checks the domains and their ranges.
 *
 * @param input Domain list source.
 * @param separator Domain separator.
 * @param expected Expected domains.
 */
const expectDomains = (input: string, separator: DomainListSeparator, expected: ExpectedDomain[]): void => {
    const children = expected.map(([value, start, exception = false]) => ({
        type: ListItemNodeType.Domain,
        value,
        exception,
        start,
        end: start + value.length,
    }));

    expect(parseDomainComponent(input, 0, separator)).toEqual({
        type: ListNodeType.DomainList,
        separator,
        children,
        start: children.length > 0 ? children[0].start : 0,
        end: children.length > 0 ? children[children.length - 1].end : 0,
    });
};

describe('domain list parsing', () => {
    test.each<[string, DomainListSeparator, ExpectedDomain[]]>([
        ['example.com', ',', [['example.com', 0]]],
        ['example.com,test.org,foo.net', ',', [['example.com', 0], ['test.org', 12], ['foo.net', 21]]],
        ['example.com|test.org', '|', [['example.com', 0], ['test.org', 12]]],
        ['пример.рф,test.com', ',', [['пример.рф', 0], ['test.com', 10]]],
    ])('splits the domains of "%s" at "%s"', (input, separator, expected) => {
        expectDomains(input, separator, expected);
    });

    test.each<[string, DomainListSeparator, ExpectedDomain[]]>([
        ['example.com,~test.org,foo.net', ',', [['example.com', 0], ['test.org', 13, true], ['foo.net', 22]]],
        ['example.com|~example.org', '|', [['example.com', 0], ['example.org', 13, true]]],
        ['~example.com,~test.org', ',', [['example.com', 1, true], ['test.org', 14, true]]],
    ])('excludes the exception marker from the domains of %s', (input, separator, expected) => {
        expectDomains(input, separator, expected);
    });

    test('returns no domains for an empty source', () => {
        expectDomains('', ',', []);
    });

    test('omits the locations of a rule domain list when they are disabled', () => {
        const rule = parseAst('example.com,~test.org##.ad', { locations: false });

        expect(rule.category).toBe(RuleCategory.Cosmetic);
        expect(rule).toHaveProperty('domains', {
            type: ListNodeType.DomainList,
            separator: ',',
            children: [
                { type: ListItemNodeType.Domain, value: 'example.com', exception: false },
                { type: ListItemNodeType.Domain, value: 'test.org', exception: true },
            ],
        });
    });

    describe('regular expressions', () => {
        test.each<[string, DomainListSeparator, ExpectedDomain[]]>([
            [String.raw`/example\.com/`, ',', [[String.raw`/example\.com/`, 0]]],
            [String.raw`/example\.(com|org)/,test.net`, ',', [
                [String.raw`/example\.(com|org)/`, 0],
                ['test.net', 21],
            ]],
            [String.raw`/example\.(com|org|net)$/,test.io`, ',', [
                [String.raw`/example\.(com|org|net)$/`, 0],
                ['test.io', 26],
            ]],
            [String.raw`example.com,/test\d+\.org/,~foo.net`, ',', [
                ['example.com', 0],
                [String.raw`/test\d+\.org/`, 12],
                ['foo.net', 28, true],
            ]],
            // An even number of backslashes does not escape the closing slash.
            [String.raw`/a\\/|example.org`, '|', [[String.raw`/a\\/`, 0], ['example.org', 6]]],
            [String.raw`example.org|/a\\/|example.com`, '|', [
                ['example.org', 0],
                [String.raw`/a\\/`, 12],
                ['example.com', 18],
            ]],
            // The separator inside a group belongs to the expression.
            ['/a(||)/i|b.com', '|', [['/a(||)/i', 0], ['b.com', 9]]],
            [String.raw`/examp[lp]e\.(com|org)/`, '|', [[String.raw`/examp[lp]e\.(com|org)/`, 0]]],
        ])('are single domains in %s, split at "%s"', (input, separator, expected) => {
            expectDomains(input, separator, expected);
        });

        test.each<[string, ExpectedDomain[]]>([
            [String.raw`example.org|/a\/`, [['example.org', 0], [String.raw`/a\/`, 12]]],
            [String.raw`/a\|b`, [[String.raw`/a\|b`, 0]]],
            ['/a[|]b', [['/a[|]b', 0]]],
            ['/a(b|c)', [['/a(b|c)', 0]]],
            ['/a(||)', [['/a(||)', 0]]],
            ['/a{||}', [['/a{||}', 0]]],
            ['/a[||]', [['/a[||]', 0]]],
            ['/a[||](b', [['/a[||](b', 0]]],
            ['/a(||)b(c', [['/a(||)b(c', 0]]],
            ['/a(b|example.org', [['/a(b|example.org', 0]]],
        ])('without a closing slash stay opaque as the last item: %s', (input, expected) => {
            expectDomains(input, '|', expected);
        });

        test('extend to a later closing slash when the first one is escaped', () => {
            expectDomains(
                String.raw`~/a\/|example.org|/b/`,
                '|',
                [[String.raw`/a\/|example.org|/b/`, 1, true]],
            );
        });

        test.each<[string, number]>([
            [String.raw`~/a\/|example.org`, 1],
            [String.raw`/a\/|example.org`, 0],
            ['~/|example.org', 1],
            [String.raw`/a\|b|example.org`, 0],
            ['/a[|]b|example.org', 0],
            ['/a(b|c)|example.org', 0],
            ['/a/x|example.org', 0],
        ])('must be closed before another item: %s', (input, start) => {
            expect(() => parseDomainComponent(input)).toThrow(AdblockSyntaxError);
            expect(() => parseDomainComponent(input)).toThrow(expect.objectContaining({
                message: 'Unclosed regexp literal, no closing delimiter found',
                start,
                end: input.length,
            }));
        });
    });
});
