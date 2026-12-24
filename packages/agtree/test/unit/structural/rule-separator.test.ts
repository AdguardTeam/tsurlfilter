/**
 * @file The rule classifier and `CosmeticRuleSeparatorUtils.find()` find the
 * same separator.
 */

import { describe, expect, test } from 'vitest';

import { RuleCategory } from '../../../src/nodes';
import { CosmeticRuleSeparatorUtils } from '../../../src/utils/cosmetic-rule-separator';
import { parseAst } from '../../helpers/parse';

/**
 * Rule, its separator, and the start of the separator.
 */
type Row = [rule: string, separator: string, start: number];

describe('rule separator', () => {
    test.each<Row>([
        ['##.ad', '##', 0],
        ['  ##.ad', '##', 2],
        ['example.com##.ad', '##', 11],
        ['example.com##.a##.b', '##', 11],
        ['||example.com##.advert', '##', 13],
        ['||example.com/path##anchor', '##', 18],
        ['/a##b/##.ad', '##', 6],
        ['/a##b/,example.com##.ad', '##', 18],
        ['~/a##b/##.ad', '##', 7],
        ['example.com,/a#$#b/#@#.ad', '#@#', 19],
        ['example.com/a/##.ad', '##', 14],
        ['/a[/,##b]/##.ad', '##', 10],
        ['example.com,/a[/##]b/,/c##[d]/##.ad', '##', 30],
        ['/a[/,/b##[c/##.ad', '##', 12],
        // As in the products, a rule that has only this text is a cosmetic rule
        ['/a##b/', '##', 2],
        ['[$path=/a##b/]example.com##.ad', '##', 25],
        ['[$path=/a]b/]example.com##.ad', '##', 24],
        [String.raw`[$path=/\[a\]##/]example.com##.ad`, '##', 28],
        [String.raw`[$app=\]app]example.com##.ad`, '##', 23],
        ['[$path=/page]##.ad[href="/a]"]', '##', 13],
        ['[$path=/[[]/]example.com##.ad', '##', 24],
        // `\\\[` is a plain bracket, `\\\\\[` is a backslash and the start of a class
        [String.raw`[$path=/a\\\[/]example.com##.ad:contains(/]/)`, '##', 26],
        [String.raw`[$path=/\[a\\\]/##\]/]example.com##.ad`, '##', 33],
        [String.raw`[$path=/a\\\\\[/]##\]/]example.com##.ad`, '##', 34],
        // A failed search does not change how the later values are read
        ['[$path=/[/],domain=/[/]]example.com##.ad', '##', 35],
        ['[$path=/a[/]x|/a[/]x/]example.com##.ad', '##', 33],
        ['[$path=/[/|/[/]/,header=x:/[/]/]example.com##.ad', '##', 43],
        ['[$path=/[##]/|/a]/]example.com##.ad', '##', 30],
        [String.raw`[$path=/\[a/\]##/]example.com##.ad`, '##', 29],
        ['[$domain=/a]/ | /b]c/]##.ad', '##', 22],
        ['[$header=x:/a]b/]example.com##.ad', '##', 28],
        ['[$requestheader=x:/a]b/,path=/p]example.com##.ad', '##', 43],
        ['[$urlskip=?u /a]b/ +https]example.com##.ad', '##', 37],
        ['[$replace=/a]b/c]d/]example.com##.ad', '##', 31],
        ['[$path=/a]b/c]d/]example.com##.ad', '##', 28],
        ['[$path=/page]/a##b/##.ad', '##', 19],
        // A separator in a value does not end the value
        ['[$replace=/a/x##y]/]example.com##.ad', '##', 31],
        ['[$header=x:/a]b##c/]example.com##.ad', '##', 31],
        ['[$path=/a]b##c/]example.com,~*.example.org##.ad', '##', 42],
        ['[$path=/a]b##c/,domain=/d]e$$f/]##.ad', '##', 32],
        ['[$path=/a]b##c]d##e/]example.com#$#a { b: c }', '#$#', 32],
        // But a `/` in the body does not belong to a value
        ['[$path=/a]example.com##a[href=/b/]', '##', 21],
        ['[$path=/a]example.com##a[href=/b/],c', '##', 21],
        ["[$path=/a]example.com#%#//scriptlet('a', '[b=/c/]', '##d')", '#%#', 21],
        ['[$domain=example.com|/a##b/]##.ad', '##', 28],
    ])('finds the separator of %s', (rule, separator, start) => {
        expect(CosmeticRuleSeparatorUtils.find(rule)).toEqual({ separator, start, end: start + separator.length });
        expect(parseAst(rule)).toMatchObject({
            category: RuleCategory.Cosmetic,
            separator: { value: separator },
        });
    });

    test.each<[rule: string, values: Record<string, string>, domains: string[]]>([
        ['[$path=/[[]/]example.com##.ad', { path: '/[[]/' }, ['example.com']],
        ['[$path=/[/],domain=/[/]]example.com##.ad', { path: '/[/]', domain: '/[/]' }, ['example.com']],
        ['[$path=/a[/]x|/a[/]x/]example.com##.ad', { path: '/a[/]x|/a[/]x/' }, ['example.com']],
        [
            '[$path=/[/|/[/]/,header=x:/[/]/]example.com##.ad',
            { path: '/[/|/[/]/', header: 'x:/[/]/' },
            ['example.com'],
        ],
        ['[$path=/[##]/|/a]/]example.com##.ad', { path: '/[##]/|/a]/' }, ['example.com']],
        ['[$domain=/a]/ | /b]c/]##.ad', { domain: '/a]/ | /b]c/' }, []],
        ['[$replace=/a/x##y]/]example.com##.ad', { replace: '/a/x##y]/' }, ['example.com']],
        ['[$header=x:/a]b##c/]example.com##.ad', { header: 'x:/a]b##c/' }, ['example.com']],
        ['[$path=/a]b##c/]example.com,~*.example.org##.ad', { path: '/a]b##c/' }, ['example.com', '*.example.org']],
        [
            '[$path=/a]b##c/,domain=/d]e$$f/]##.ad',
            { path: '/a]b##c/', domain: '/d]e$$f/' },
            [],
        ],
        ['[$path=/a]example.com##a[href=/b/],c', { path: '/a' }, ['example.com']],
    ])('reads the modifiers and the domains of %s', (rule, values, domains) => {
        const node = parseAst(rule);
        if (node.category !== RuleCategory.Cosmetic) {
            throw new Error('Not a cosmetic rule');
        }

        expect(Object.fromEntries(node.modifiers?.children.map(
            ({ name, value }) => [name.value, value?.value],
        ) ?? [])).toEqual(values);
        expect(node.domains.children.map(({ value }) => value)).toEqual(domains);
    });

    test('does not depend on the previous calls', () => {
        const long = `${'a.'.repeat(5000)}com##.ad`;

        expect(CosmeticRuleSeparatorUtils.find(long)?.start).toBe(10_003);
        expect(CosmeticRuleSeparatorUtils.find('||example.com^')).toBeNull();
        expect(CosmeticRuleSeparatorUtils.find('example.com##.ad')?.start).toBe(11);
    });

    test.each([
        '||example.com^$removeparam=/a##b/',
        '||example.com^$removeparam=/a#$#b/',
        '||example.com^$removeparam=/^a$$/',
        '||example.com^$replace=/price/$$5/',
        '||example.com^$replace=/a##b/c##d/g,script',
        '||example.com^$script,domain=/a##b/',
        'example.com#.ad',
        '||example.com^',
    ])('finds no separator in %s', (rule) => {
        expect(CosmeticRuleSeparatorUtils.find(rule)).toBeNull();
        expect(parseAst(rule)).toMatchObject({ category: RuleCategory.Network });
    });
});
