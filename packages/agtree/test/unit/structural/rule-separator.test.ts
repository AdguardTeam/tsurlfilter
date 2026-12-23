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
        ['[$path=/a##b/]example.com##.ad', '##', 25],
        ['[$path=/a]b/]example.com##.ad', '##', 24],
        [String.raw`[$path=/\[a\]##/]example.com##.ad`, '##', 28],
        [String.raw`[$app=\]app]example.com##.ad`, '##', 23],
        ['[$path=/page]##.ad[href="/a]"]', '##', 13],
        ['[$path=/page]/a##b/##.ad', '##', 19],
        ['[$domain=example.com|/a##b/]##.ad', '##', 28],
    ])('finds the separator of %s', (rule, separator, start) => {
        expect(CosmeticRuleSeparatorUtils.find(rule)).toEqual({ separator, start, end: start + separator.length });
        expect(parseAst(rule)).toMatchObject({
            category: RuleCategory.Cosmetic,
            separator: { value: separator },
        });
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
