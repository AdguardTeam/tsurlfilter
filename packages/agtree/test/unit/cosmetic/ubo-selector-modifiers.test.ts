import { describe, expect, it } from 'vitest';

import { RuleConverter } from '../../../src/converter';
import { RuleGenerator } from '../../../src/generator';
import { CosmeticRuleType, NodeType } from '../../../src/nodes';
import { DialectConfiguration } from '../../cases/_schema';
import { listSourceRanges, parseAst } from '../../helpers/parse';

describe('uBO selector modifiers of element hiding rules', () => {
    it.each<[string, string, string[] | undefined]>([
        ['##:matches-path(/page) .ad', '.ad', ['matches-path=/page']],
        ['example.com##:matches-path(/page) .ad', '.ad', ['matches-path=/page']],
        ['##.ad:matches-path(/page)', '.ad', ['matches-path=/page']],
        ['##:matches-path(/\\/(sub1|sub2)\\/page/) .ad', '.ad', ['matches-path=/\\/(sub1|sub2)\\/page/']],
        ['##:matches-media((min-width: 1024px)) .ad', '.ad', ['matches-media=(min-width: 1024px)']],
        ['##:not(:matches-path(/exclude)) .foo', '.foo', ['~matches-path=/exclude']],
        ['##:not(:not(:matches-path(/path))) .foo', '.foo', ['matches-path=/path']],
        ['##:not(:not(:not(:matches-path(/path)))) .foo', '.foo', ['~matches-path=/path']],
        ['##:not(:matches-media((min-width: 1024px))) .ad', '.ad', ['~matches-media=(min-width: 1024px)']],
        ['##:not(:not(:matches-media((min-width: 1024px)))) .ad', '.ad', ['matches-media=(min-width: 1024px)']],
        [
            '##:not(:not(:not(:matches-media((min-width: 1024px))))) .ad',
            '.ad',
            ['~matches-media=(min-width: 1024px)'],
        ],
        [
            '##:matches-path(/page):matches-media((min-width: 1024px)) .ad',
            '.ad',
            ['matches-path=/page', 'matches-media=(min-width: 1024px)'],
        ],
        // An escaped space and a no-break space belong to the name
        ['##.ad\\ :matches-path(/a)', '.ad\\ ', ['matches-path=/a']],
        ['##.ad\\\\ :matches-path(/a)', '.ad\\\\', ['matches-path=/a']],
        ['##.ad\u00a0:matches-path(/a)', '.ad\u00a0', ['matches-path=/a']],
        ['example.com##div:has-text(advertisement)', 'div:has-text(advertisement)', undefined],
        ['example.com##div:matches-css(display: block)', 'div:matches-css(display: block)', undefined],
    ])('lifts the modifiers of %s out of the selector', (input, selector, modifiers) => {
        const rule = parseAst(input);
        if (rule.type !== CosmeticRuleType.ElementHidingRule) {
            throw new Error(`Expected an element hiding rule, got ${rule.type}`);
        }

        expect(rule.modifiers?.children.map(({ name, value, exception }) => (
            `${exception ? '~' : ''}${name.value}=${value?.value}`
        ))).toEqual(modifiers);
        expect(rule.body.selectorList).toMatchObject({
            type: NodeType.Raw,
            value: selector,
            // The original text stays available when a modifier was cut out.
            ...(modifiers && { raw: input.slice(input.indexOf('##') + 2) }),
        });
    });

    it('sets no exception flag on a modifier without :not()', () => {
        expect(parseAst('##:matches-path(/page) .ad')).toHaveProperty('modifiers.children', [{
            type: NodeType.Modifier,
            name: { type: NodeType.Value, value: 'matches-path' },
            value: { type: NodeType.Value, value: '/page' },
        }]);
    });

    it('locates the modifier and the whole original selector', () => {
        const input = '##:matches-path(/page) .ad';
        const rule = parseAst(input, { locations: true });

        expect(rule).toMatchObject({ body: { selectorList: { raw: ':matches-path(/page) .ad', start: 2, end: 26 } } });
        expect(listSourceRanges(input, rule)).toEqual([
            ['ElementHidingRule', '##:matches-path(/page) .ad', 0, 26],
            ['ModifierList', ':matches-path(/page)', 2, 22],
            ['Modifier', ':matches-path(/page)', 2, 22],
            ['Value', 'matches-path', 3, 15],
            ['Value', '/page', 16, 21],
            ['Value', '##', 0, 2],
            ['ElementHidingRuleBody', ':matches-path(/page) .ad', 2, 26],
            ['Raw', ':matches-path(/page) .ad', 2, 26],
        ]);
    });

    it.each([
        ['##:any(:matches-media((min-width: 1024px))):style(color: red)', 'can only be nested inside :not()'],
        ['##:matches-path(/a):matches-path(/b) .ad', 'Duplicate uBO modifier'],
        [
            'example.com##.ads:style(display:none) div',
            ':style() and :remove() can only be used at the end of the selector',
        ],
    ])('rejects %s', (input, message) => {
        expect(() => parseAst(input)).toThrow(message);
    });

    // The parser removes the whitespace at the end of a rule
    it.each([
        ['##.ad\\ :matches-path(/a)', '##:matches-path(/a) .ad\\20', '[$path=/a]##.ad\\20'],
        ['##.ad\\\t:matches-path(/a)', '##:matches-path(/a) .ad\\9', '[$path=/a]##.ad\\9'],
        ['##.ad\u00a0:matches-path(/a)', '##:matches-path(/a) .ad\\a0', '[$path=/a]##.ad\\a0'],
        ['##.ad\\\\ :matches-path(/a)', '##:matches-path(/a) .ad\\\\', '[$path=/a]##.ad\\\\'],
    ])('writes the space at the end of the selector as an escape: %j', (input, generated, converted) => {
        const rule = parseAst(input);

        expect(RuleGenerator.generate(rule)).toBe(generated);
        expect(RuleGenerator.generate(parseAst(generated))).toBe(generated);
        expect(RuleConverter.convertToAdg(rule).result.map(RuleGenerator.generate)).toEqual([converted]);
    });

    it('rejects a modifier when uBO rules are disabled', () => {
        expect(() => parseAst('##:matches-path(/page) .ad', {}, DialectConfiguration.AdGuardAbp))
            .toThrow(/uBO-specific rules is disabled/);
    });
});
