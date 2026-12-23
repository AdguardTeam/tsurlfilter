import { describe, expect, it } from 'vitest';

import { RuleConverter } from '../../../src/converter/rule';
import { type AnyRule, CosmeticRuleType } from '../../../src/nodes';
import { generateRule, parseAst, parseSelectorComponent } from '../../helpers/parse';

const BODIES = { bodies: { html: true, selectors: true } };

/**
 * Finds every pseudo-class name with an argument.
 */
const FUNCTION_NAME = /:-?[a-z][a-z-]*\(/g;

/**
 * Writes the pseudo-class names of a rule in upper case.
 *
 * @param rule Rule text.
 *
 * @returns Rule text with the changed names.
 */
function upperCaseNames(rule: string): string {
    return rule.replace(FUNCTION_NAME, (name) => name.toUpperCase());
}

/**
 * Converts a rule and generates the results.
 *
 * @param rule Rule text.
 * @param convert Conversion function.
 *
 * @returns Generated rules, or the name of the error.
 */
function convertText(rule: string, convert: (node: AnyRule) => { result: AnyRule[] }): string[] | string {
    try {
        return convert(parseAst(rule, BODIES)).result.map(generateRule);
    } catch (error) {
        return (error as Error).name;
    }
}

describe('letter case of Extended CSS pseudo-class names', () => {
    it.each([
        ['example.com$$div:contains(foo)', ['example.com##^div:has-text(foo)']],
        ['example.com$$div:has-text(foo)', ['example.com##^div:HAS-TEXT(foo)']],
        ['example.com$$div:min-text-length(5)', 'RuleConversionError'],
        ['example.com#?#div:contains(foo)', ["example.com##div:has-text('foo')"]],
        ['example.com#?#div:-abp-contains(foo)', ["example.com##div:has-text('foo')"]],
    ])('converts %s to uBlock Origin in upper case', (rule, expected) => {
        const convert = (node: AnyRule) => RuleConverter.convertToUbo(node);

        expect(convertText(upperCaseNames(rule), convert)).toEqual(expected);
    });

    it.each([
        ['##^script:has-text(foo)', ['$$script:contains(/foo/i)']],
        [
            '##^script:has-text(foo):min-text-length(5)',
            ['$$script:contains(/^(?=[\\s\\S]{5,}$)(?=[\\s\\S]*?foo)/i)'],
        ],
        ['##div:has-text(foo)', ['#?#div:contains(foo)']],
        ['##div:-abp-has(a)', ['#?#div:has(a)']],
        ['##div:matches-css-before(content: a)', ['#?#div:matches-css(before,content: a)']],
        ['##div:upward(1)', ['#?#div:UPWARD(1)']],
    ])('converts %s to AdGuard in upper case', (rule, expected) => {
        const convert = (node: AnyRule) => RuleConverter.convertToAdg(node);

        expect(convertText(upperCaseNames(rule), convert)).toEqual(expected);
    });

    it.each([
        'example.com$$script:contains((function(g)',
        'example.com$$script:has-text((function(g)',
        'example.com$$script:-abp-contains((function(g)',
    ])('parses an unbalanced argument in upper case: %s', (rule) => {
        const upperCase = upperCaseNames(rule);
        const node = parseAst(upperCase, BODIES);

        expect(node.type).toBe(CosmeticRuleType.HtmlFilteringRule);
        expect(generateRule(node)).toBe(upperCase);
    });

    it('keeps an AdGuard rule that is not a valid selector in the conversion', () => {
        for (const rule of ['$$a[:contains(b)', '$$a[:CONTAINS(b)']) {
            expect(RuleConverter.convertToAdg(parseAst(rule)).result.map(generateRule)).toEqual([rule]);
        }
    });

    it('keeps the whitespace around a raw argument', () => {
        for (const name of ['contains', 'CONTAINS']) {
            expect(parseSelectorComponent(`div:${name}( foo )`)).toMatchObject({
                children: [{ children: [{ type: 'TypeSelector' }, { argument: { value: ' foo ' } }] }],
            });
        }
    });
});
