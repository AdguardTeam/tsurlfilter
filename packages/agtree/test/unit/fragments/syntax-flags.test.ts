import { describe, expect, test } from 'vitest';

import { CommentRuleType } from '../../../src/nodes';
import {
    hasAllProducts,
    hasProduct,
    isUnknown,
    SYNTAX_ABP,
    SYNTAX_ADG,
    SYNTAX_ALL,
    SYNTAX_UBO,
    SYNTAX_UNKNOWN,
    type SyntaxFlags,
} from '../../../src/vocabulary/syntax-flags';
import { createAstParser } from '../../helpers/parse';

const SYNTAX_ADG_UBO = (SYNTAX_ADG | SYNTAX_UBO) as SyntaxFlags;

describe('syntax flag helpers', () => {
    test.each<[string, SyntaxFlags, boolean, boolean]>([
        ['no product', SYNTAX_UNKNOWN, true, false],
        ['AdGuard', SYNTAX_ADG, false, false],
        ['AdGuard and uBlock Origin', SYNTAX_ADG_UBO, false, false],
        ['every product', SYNTAX_ALL, false, true],
    ])('for %s', (_, flags, unknown, all) => {
        expect(isUnknown(flags)).toBe(unknown);
        expect(hasAllProducts(flags)).toBe(all);
    });

    test('hasProduct() checks one product', () => {
        const products = [SYNTAX_ADG, SYNTAX_UBO, SYNTAX_ABP];

        expect(products.map((product) => hasProduct(SYNTAX_ALL, product))).toEqual([true, true, true]);
        expect(products.map((product) => hasProduct(SYNTAX_ADG_UBO, product))).toEqual([true, true, false]);
        expect(products.map((product) => hasProduct(SYNTAX_ADG, product))).toEqual([true, false, false]);
    });
});

// The behavior cases report every combination of products as `Common`, so the
// exact flags are checked here.
describe('rule syntax detection', () => {
    const parser = createAstParser();

    test.each([
        '! Homepage: https://example.com',
        '! Title: My Filter List',
        '||example.org^',
        '||example.org^$important',
        '@@||example.org^$document',
        String.raw`/^https?:\/\/ads\./$third-party`,
        'example.com##.ads',
        'example.com#?#.ads:has(> .sponsored)',
        'example.com#@#.ads',
        'example.com#@?#.ads:has(> .sponsored)',
    ])('assigns every product to %s', (input) => {
        expect(parser.parse(input).syntax).toBe(SYNTAX_ALL);
    });

    test.each([
        '# comment line',
        '# Title: My Filter List',
        '!#if adguard',
        '!#else',
        '!#endif',
        '!#include ./other-list.txt',
    ])('assigns AdGuard and uBlock Origin to %s', (input) => {
        expect(parser.parse(input).syntax).toBe(SYNTAX_ADG_UBO);
    });

    test.each([
        '!#safari_cb_affinity(privacy)',
        '!+ PLATFORM(windows)',
        '!+ NOT_OPTIMIZED',
        'example.com#$#.ads { display: none !important; }',
        'example.com#%#//scriptlet("abort-on-property-read", "ads")',
        'example.com#%#AG_onLoad(function() { /* ... */ });',
        'example.com$$div[id="ad"]',
        'example.com#$?#.ads:has(> .sponsored) { display: none !important; }',
    ])('assigns AdGuard only to %s', (input) => {
        expect(parser.parse(input).syntax).toBe(SYNTAX_ADG);
    });

    test.each([
        'example.com##^script:has-text(ads)',
        'example.com##+js(set-constant, ads, true)',
        'example.com##.ads:remove()',
        'example.com##.ads:style(display: none !important;)',
    ])('assigns uBlock Origin only to %s', (input) => {
        expect(parser.parse(input).syntax).toBe(SYNTAX_UBO);
    });

    test.each([
        'example.com##.ads { display: none !important; }',
        'example.com##body .container { visibility: hidden; }',
        '##.banner { display: none; }',
        'example.com##div[class="ad"] { opacity: 0 !important; }',
        'example.com##.ad-wrapper { margin: 0; padding: 0; }',
        'example.com##a[href^="https://ads"] { color: transparent; }',
        'example.com#@#.ads { display: none !important; }',
        'example.com#$#abort-on-property-read ads',
    ])('assigns Adblock Plus only to %s', (input) => {
        expect(parser.parse(input).syntax).toBe(SYNTAX_ABP);
    });

    test.each<[string, SyntaxFlags]>([
        ['[AdGuard]', SYNTAX_ADG],
        ['[uBlock Origin]', SYNTAX_UBO],
        ['[Adblock Plus]', SYNTAX_ABP],
    ])('assigns every product to %s and one product to its agent', (input, syntax) => {
        const rule = parser.parse(input);

        expect(rule).toMatchObject({
            type: CommentRuleType.AgentCommentRule,
            syntax: SYNTAX_ALL,
            children: [{ syntax }],
        });
    });
});
