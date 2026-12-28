import { describe, expect, it } from 'vitest';

import {
    CosmeticRuleType,
    ListItemNodeType,
    ListNodeType,
    NodeType,
    RuleCategory,
    ValueKind,
} from '../../../src/nodes';
import { SYNTAX_ALL } from '../../../src/vocabulary/syntax-flags';
import { listSourceRanges, type NodeRange, parseAst } from '../../helpers/parse';

describe('element hiding rule', () => {
    it.each([
        ['example.com##.ads', '##', '.ads'],
        ['example.com#@#.ads', '#@#', '.ads'],
        ['example.com,~example.org##.banner', '##', '.banner'],
        ['##.popup', '##', '.popup'],
        ['example.com#?#div:has(> .ad)', '#?#', 'div:has(> .ad)'],
        ['example.com#@?#div:has(> .ad)', '#@?#', 'div:has(> .ad)'],
        ['example.com## .ads', '##', '.ads'],
        ['example.com##div[id="foo,bar"]', '##', 'div[id="foo,bar"]'],
        ['example.com##.class1,.class2', '##', '.class1,.class2'],
        ['example.com##.ads   ', '##', '.ads'],
        ['example.com##.класс', '##', '.класс'],
        ['/example\\.com/,test.com##.ads', '##', '.ads'],
        ['example.com#?#.ads', '#?#', '.ads'],
        ['example.com#@?#.ads', '#@?#', '.ads'],
        ['example.com##.banner', '##', '.banner'],
        ['example.com##.ad-banner', '##', '.ad-banner'],
        ['example.com##+jsnotascriptlet', '##', '+jsnotascriptlet'],
    ])('splits %j at the separator', (input, separator, selector) => {
        const rule = parseAst(input);

        expect(rule).toMatchObject({
            type: CosmeticRuleType.ElementHidingRule,
            separator: { value: separator },
            body: {
                type: NodeType.ElementHidingRuleBody,
                selectorList: { type: NodeType.Raw, value: selector, kind: ValueKind.CssSelector },
            },
        });
        expect(rule).not.toHaveProperty('modifiers');
    });

    it.each<[string, NodeRange[]]>([
        [
            'example.com##.ads',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['ElementHidingRuleBody', '.ads', 13, 17],
                ['Raw', '.ads', 13, 17],
            ],
        ],
        [
            'example.com#@#.ads',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '#@#', 11, 14],
                ['ElementHidingRuleBody', '.ads', 14, 18],
                ['Raw', '.ads', 14, 18],
            ],
        ],
        [
            'example.com,~example.org##.banner',
            [
                ['DomainList', 'example.com,~example.org', 0, 24],
                ['Domain', 'example.com', 0, 11],
                ['Domain', 'example.org', 13, 24],
                ['Value', '##', 24, 26],
                ['ElementHidingRuleBody', '.banner', 26, 33],
                ['Raw', '.banner', 26, 33],
            ],
        ],
        [
            '##.popup',
            [['Value', '##', 0, 2], ['ElementHidingRuleBody', '.popup', 2, 8], ['Raw', '.popup', 2, 8]],
        ],
        [
            'example.com#?#div:has(> .ad)',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '#?#', 11, 14],
                ['ElementHidingRuleBody', 'div:has(> .ad)', 14, 28],
                ['Raw', 'div:has(> .ad)', 14, 28],
            ],
        ],
        [
            'example.com#@?#div:has(> .ad)',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '#@?#', 11, 15],
                ['ElementHidingRuleBody', 'div:has(> .ad)', 15, 29],
                ['Raw', 'div:has(> .ad)', 15, 29],
            ],
        ],
        [
            'example.com## .ads',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['ElementHidingRuleBody', '.ads', 14, 18],
                ['Raw', '.ads', 14, 18],
            ],
        ],
        [
            'example.com##div[id="foo,bar"]',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['ElementHidingRuleBody', 'div[id="foo,bar"]', 13, 30],
                ['Raw', 'div[id="foo,bar"]', 13, 30],
            ],
        ],
        [
            'example.com##.class1,.class2',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['ElementHidingRuleBody', '.class1,.class2', 13, 28],
                ['Raw', '.class1,.class2', 13, 28],
            ],
        ],
        [
            'example.com##.ads   ',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['ElementHidingRuleBody', '.ads', 13, 17],
                ['Raw', '.ads', 13, 17],
            ],
        ],
    ])('locates the parts of %j', (input, expected) => {
        const rule = parseAst(input, { locations: true });
        const [ruleRange, ...parts] = listSourceRanges(input, rule);

        expect(ruleRange).toEqual([rule.type, input, 0, input.length]);
        expect(parts).toEqual(expected);
    });

    it('adds no locations by default', () => {
        expect(parseAst('example.com##.ads')).toEqual({
            type: CosmeticRuleType.ElementHidingRule,
            category: RuleCategory.Cosmetic,
            syntax: SYNTAX_ALL,
            exception: false,
            domains: {
                type: ListNodeType.DomainList,
                separator: ',',
                children: [{ type: ListItemNodeType.Domain, value: 'example.com', exception: false }],
            },
            separator: { type: NodeType.Value, value: '##' },
            body: {
                type: NodeType.ElementHidingRuleBody,
                selectorList: { type: NodeType.Raw, value: '.ads', kind: ValueKind.CssSelector },
            },
        });
    });

    it.each(['example.com##', 'example.com##   '])('rejects the empty body of %j', (input) => {
        expect(() => parseAst(input)).toThrow('Element hiding rule has empty body');
    });
});
