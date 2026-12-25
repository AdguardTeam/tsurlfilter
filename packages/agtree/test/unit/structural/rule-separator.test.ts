/**
 * @file The rule classifier and `CosmeticRuleSeparatorUtils.find()` find the
 * same separator.
 */

import { describe, expect, test } from 'vitest';

import { RuleCategory } from '../../../src/nodes';
import { CosmeticRuleSeparatorUtils } from '../../../src/utils/cosmetic-rule-separator';
import { parseAst } from '../../helpers/parse';

const { raw } = String;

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
        ['example.com,/a##b/i##.ad', '##', 19],
        ['/a##b/iu,example.com##.ad', '##', 20],
        ['/a#$#b/i#@#.ad', '#@#', 8],
        // Other letters are not flags
        ['/a##b/x##.ad', '##', 2],
        ['/a##b$c=/##.d/', '##', 9],
        ['[$app=/a]/b##c|/##.d/', '##', 16],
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
        // An escaped bracket is a plain character of the regexp
        [String.raw`[$domain=/a\\\[/]##.ad:contains(/]/)`, '##', 17],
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
        ['[$header=x:/a]b##c/]example.com,~*.example.org##.ad', '##', 46],
        ['[$domain=/a]b##c/,app=/d]e$$f/]##.ad', '##', 31],
        ['[$header=x:/a]b##c]d##e/]example.com#$#a { b: c }', '#$#', 36],
        // But a `/` in the body does not belong to a value
        ['[$path=/a]example.com##a[href=/b/]', '##', 21],
        ['[$path=/a]example.com##a[href=/b/],c', '##', 21],
        ["[$path=/a]example.com#%#//scriptlet('a', '[b=/c/]', '##d')", '#%#', 21],
        ['[$domain=example.com|/a##b/]##.ad', '##', 28],
        ['||example.com^$replace=/a$$/b', '$$', 25],
    ])('finds the separator of %s', (rule, separator, start) => {
        expect(CosmeticRuleSeparatorUtils.find(rule)).toEqual({ separator, start, end: start + separator.length });
        expect(parseAst(rule)).toMatchObject({
            category: RuleCategory.Cosmetic,
            separator: { value: separator },
        });
    });

    test.each<Row>([
        ['example.com, ~ /a##b/##.ad', '##', 21],
        ['/a##b/ ##.ad', '##', 7],
        ['/a##b/iu ,example.com##.ad', '##', 21],
        ['[$path=/p]b]/a##b/ ,example.com##.ad', '##', 31],
        ['[$path=/a]b] x , y ##c]d##e', '##', 19],
        ['[$path=/a]b]x, ~/c[d]/ , y##.ad', '##', 26],
        ['[$path=/a]b]x, /c[d]/##.ad', '##', 21],
    ])('finds the separator of %s, which has white space in the domain list', (rule, separator, start) => {
        expect(CosmeticRuleSeparatorUtils.find(rule)).toEqual({ separator, start, end: start + separator.length });
        expect(() => parseAst(rule)).toThrow('White space is not allowed in the domain list');
    });

    /**
     * Rule, the values of its modifiers, and its domains.
     */
    type ListRow = [rule: string, values: string[], domains: string[]];

    /**
     * Checks the modifier list and the domains of a cosmetic rule.
     *
     * @param rule Rule text.
     * @param values Expected modifier values.
     * @param domains Expected domains.
     */
    const expectList = (rule: string, values: string[], domains: string[]): void => {
        const node = parseAst(rule);
        expect(node).toMatchObject({ category: RuleCategory.Cosmetic });
        if (node.category !== RuleCategory.Cosmetic) {
            return;
        }
        expect(node.modifiers?.children.map(({ value }) => value?.value)).toEqual(values);
        expect(node.domains.children.map(({ value }) => value)).toEqual(domains);
    };

    test.each<ListRow>([
        ['[$path=/[/],domain=/[/]]example.com##.ad', ['/[/]', '/[/]'], ['example.com']],
        ['[$path=/[/],url=/a[/]b/]example.com##.ad', ['/[/]', '/a[/]b/'], ['example.com']],
        ['[$path=/a[/]x|/a[/]x/]example.com##.ad', ['/a[/]x|/a[/]x/'], ['example.com']],
        ['[$path=/[/|/[/]/,header=x:/[/]/]example.com##.ad', ['/[/|/[/]/', 'x:/[/]/'], ['example.com']],
        ['[$path=/[##]/|/a]/]example.com##.ad', ['/[##]/|/a]/'], ['example.com']],
        ['[$path=/[[]/]example.com##.ad', ['/[[]/'], ['example.com']],
        ['[$path=/a]b/]example.com##.ad', ['/a]b/'], ['example.com']],
        ['[$path=/a|b##c/]example.com##.ad', ['/a|b##c/'], ['example.com']],
        ['[$domain=/a]/ | /b]c/]##.ad', ['/a]/ | /b]c/'], []],
        ['[$domain=/a]b##c/]##.ad', ['/a]b##c/'], []],
        ['[$header=x:/a]b##c/]example.com##.ad', ['x:/a]b##c/'], ['example.com']],
        ['[$replace=/a/x##y]/]example.com##.ad', ['/a/x##y]/'], ['example.com']],
        ['[$requestheader=x:/a]b/,path=/p]example.com##.ad', ['x:/a]b/', '/p'], ['example.com']],
        // A class directly before a `/`, and a regexp domain or a regexp in the body
        [raw`[$path=/page[0-9]/]/example\.(com|org)/##.ad`, ['/page[0-9]/'], [raw`/example\.(com|org)/`]],
        ["[$path=/page[0-9]/]b.com#%#a.split(/,/); $$('x')", ['/page[0-9]/'], ['b.com']],
        ['[$path=/a[0-9]/i]/b/##.ad', ['/a[0-9]/i'], ['/b/']],
        ['[$url=/[a]/]/b/##.ad', ['/[a]/'], ['/b/']],
        ['[$url=http://a.com/b[c]/]/d/##.ad', ['http://a.com/b[c]/'], ['/d/']],
        // A `]` in a regexp domain
        ['[$path=/p]/a]b/##.ad', ['/p'], ['/a]b/']],
        ['[$path=/p]/[a]##b/##.ad', ['/p'], ['/[a]##b/']],
        ["[$path=/p]/[a][b]/$$x[0].split(/,/); $$('y')", ['/p'], ['/[a][b]/']],
        // A plain value that starts with a `/`
        ["[$~path=/page]example.com#%#a.split('/')[0]; b='##'", ['/page'], ['example.com']],
        ['[$app=/page]/[ab]/##.ad', ['/page'], ['/[ab]/']],
        ['[$app=/p]example.com##a[b="/,"] > c[d="/i##"]', ['/p'], ['example.com']],
        // The list goes on after the class
        ['[$path=/a[0-9]/,domain=/a##b/]example.com##.ad', ['/a[0-9]/', '/a##b/'], ['example.com']],
        // A separator after a `]` in a path ends the list
        ['[$path=/[a]##b/]example.com##.ad', ['/[a'], []],
    ])('reads the modifier values and the domains of %s', expectList);

    test.each<ListRow>([
        ['[$path=/a]b##c/]example.com##.ad', ['/a'], ['b']],
        ['[$path=/a]b]example.com##c/]##.ad', ['/a]b'], ['example.com']],
        ['[$url=/a]b##c/]example.com##.ad', ['/a'], ['b']],
        ['[$path=/a]b/c]d/]example.com##.ad', ['/a]b/c]d/'], ['example.com']],
        [String.raw`[$path=/\[a]/b]example.com##.ad`, [String.raw`/\[a]/b`], ['example.com']],
        ['[$path=/page]example.com/a##.b[c]##d', ['/page'], ['example.com/a']],
        ['[$path=/a]##c/]example.com##.ad', ['/a'], []],
        ['[$path=/a[b]c]example.com,~*.example.org##d/,', ['/a[b]c'], ['example.com', '*.example.org']],
        ['[$path=/page]example.com#%#var a = b.split(/,/)[0], $$ = 1;', ['/page'], ['example.com']],
        ['[$path=/page]example.com#%#a.split(/,/); b[0], $$(".x");', ['/page'], ['example.com']],
        ['[$path=/page]example.com#%#a.split(/ |/); x = b[0],$$("a");', ['/page'], ['example.com']],
        [
            '[$domain=example.com|example.org,path=/page]#%#a.split(/,/); b[0], $$(".x");',
            ['example.com|example.org', '/page'],
            [],
        ],
        ['[$path=/page]example.com##.a:contains(/,)[b="c"] .d##e', ['/page'], ['example.com']],
        ['[$path=/page]example.com##.a[href=/]##.b', ['/page'], ['example.com']],
        ['[$path=/page]example.com#$?#.a[b=/] .c[d] $$ { color: red }', ['/page'], ['example.com']],
        ['[$path=/page]example.com#$#.a[b=/] .c { content: "[]$$" }', ['/page'], ['example.com']],
        [String.raw`[$path=/page]/s,b\.com/,example.org##.ad`, ['/page'], [String.raw`/s,b\.com/`, 'example.org']],
        ['[$path=/page]/i|m/##.ad', ['/page'], ['/i|m/']],
        ['[$path=/page][::1],example.com##.ad', ['/page'], ['[::1]', 'example.com']],
        ['[$path=/page]/[/,]a/##.ad', ['/page'], ['/[/,]a/']],
        ['[$path=/p]b]/a,b/i##.ad', ['/p]b'], ['/a,b/i']],
        ['[$path=/p]b]example.com,/a##b/iu,example.org##.ad', ['/p]b'], ['example.com', '/a##b/iu', 'example.org']],
        // A `/` that does not start a regexp is a part of a plain path
        ['[$path=/[/]example.com##.ad', ['/[/'], ['example.com']],
        ['[$path=/[/,path=/[/]]#@#.ad', ['/[/', '/[/]'], []],
        ['[$domain=x[y.org]##.ad', ['x[y.org'], []],
        // A separator ends the search, whatever stands before it
        ['[$path=/a]b]x_y##c]d##e', ['/a]b'], ['x_y']],
        ['[$path=/a]b[c##d]e##f', ['/a'], ['b[c']],
        ['[$path=/a]b]c$d##.ad', ['/a]b'], ['c$d']],
        ['[$path=/a]b$c]d##.ad', ['/a]b$c'], ['d']],
        // Only a domain can contain a `]`
        ['[$path=/a]b][::1]##.ad', ['/a]b'], ['[::1]']],
        ['[$path=/a]b]x,~[::ffff:1.2.3.4],y##.ad', ['/a]b'], ['x', '[::ffff:1.2.3.4]', 'y']],
        ['[$path=/a]b]/c[/]d/##.ad', ['/a]b'], ['/c[/]d/']],
        ['[$path=/a]b]x,/c[d]/##.ad', ['/a]b'], ['x', '/c[d]/']],
        ['[$path=/a]b] /c[d]/##.ad', ['/a]b'], ['/c[d]/']],
        ['[$path=/[a]/b]c/xy##.ad', ['/[a]/b'], ['c/xy']],
        ['[$path=/a]b[c]d##.ad', ['/a]b[c'], ['d']],
        ['[$path=/a]b][c]d]e##.ad', ['/a]b][c]d'], ['e']],
        ['[$path=/a][b-c]d##.ad', ['/a][b-c'], ['d']],
        ['[$path=/a]b/c]/##.ad', ['/a]b/c'], ['/']],
        ['[$path=/a]/b/,app=c]d##.ad', ['/a]/b/', 'c'], ['d']],
        // A regexp starts only at the start of a value or an item
        ['[$domain=b/c]d##e/]##.ad', ['b/c'], ['d']],
        ['[$domain=b|/c]d##e/]##.ad', ['b|/c]d##e/'], []],
        ['[$domain=~/a]b##c/]##.ad', ['~/a]b##c/'], []],
        // A `/` in a class does not end the regexp
        ['[$domain=/[/]b##c/]##.ad', ['/[/]b##c/'], []],
        ['[$domain=b | /c]d##e/]##.ad', ['b | /c]d##e/'], []],
        // A `/` in the body does not end a value
        ['[$app=/a]b##c]d##e/', ['/a'], ['b']],
        // Only the first `=` of a modifier ends its name
        ['[$path=/a?b=/c]d##e/]##.ad', ['/a?b=/c'], ['d']],
        ['[$path=x,app=/a]b##c/]##.ad', ['x', '/a]b##c/'], []],
    ])('ends the list at the first complete reading of %s', expectList);

    test('does not depend on the previous calls', () => {
        const long = `${'a.'.repeat(5000)}com##.ad`;

        expect(CosmeticRuleSeparatorUtils.find(long)?.start).toBe(10_003);
        expect(CosmeticRuleSeparatorUtils.find('||example.com^')).toBeNull();
        expect(CosmeticRuleSeparatorUtils.find('example.com##.ad')?.start).toBe(11);

        // The last possible end of both lists is at the same place
        expect(CosmeticRuleSeparatorUtils.find('[$domain=/[b]ccccc/]##.ad')?.start).toBe(20);
        expect(CosmeticRuleSeparatorUtils.find('[$domain=/[b]/]c##d]e##f')?.start).toBe(16);
        // The same for the closing `/` of both values
        expect(CosmeticRuleSeparatorUtils.find('[$app=/p]/i]/##.ad')?.start).toBe(13);
        expect(CosmeticRuleSeparatorUtils.find('[$app=/p]/i|b##c]##.ad')?.start).toBe(17);

        const domains = `${'a.'.repeat(5000)}com`;
        expect(CosmeticRuleSeparatorUtils.find(`[$domain=${domains}]b##c]d##e`)?.start).toBe(10_014);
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
