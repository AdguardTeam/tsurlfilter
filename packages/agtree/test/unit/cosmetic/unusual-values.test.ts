/**
 * @file Quotes, brackets and backslashes in scriptlet arguments, paths and selectors.
 */

/* eslint-disable max-len */
import { describe, expect, it } from 'vitest';

import { outlineRule } from '../../helpers/outline';
import { generateRule, parseAst } from '../../helpers/parse';

describe('unusual values in cosmetic rules', () => {
    it.each<[string, unknown, string?]>([
        ['##+js(\\)', { type: 'ScriptletInjectionRule', body: [['\\']] }],
        ['##+js(a, b\\)', { type: 'ScriptletInjectionRule', body: [['a', 'b\\']] }],
        ['##+js(a\\ , b)', { type: 'ScriptletInjectionRule', body: [['a\\', 'b']] }],
        ['#$#log a\\\\', { type: 'ScriptletInjectionRule', body: [['log', 'a\\\\']] }],
        ['#$#log \\ ', { type: 'ScriptletInjectionRule', body: [['log', '\\']] }, '#$#log \\'],
        ['##+js(`,`)', { type: 'ScriptletInjectionRule', body: [['`,`']] }],
        ['##+js(\'",\')', { type: 'ScriptletInjectionRule', body: [['\'",\'']] }],
        ['##+js("b",)', { type: 'ScriptletInjectionRule', body: [['"b"', null]] }, '##+js("b", )'],
        ["##+js(',)", { type: 'ScriptletInjectionRule', body: [["'", null]] }, "##+js(', )"],
        ["##+js(',/)", { type: 'ScriptletInjectionRule', body: [["'", '/']] }, "##+js(', /)"],
        ['##+js(")', { type: 'ScriptletInjectionRule', body: [['"']] }],
        ['##+js(a,`, `, )', { type: 'ScriptletInjectionRule', body: [['a', '`, `', null]] }, '##+js(a, `, `, )'],
        ["##+js(a, 'b'c, d)", { type: 'ScriptletInjectionRule', body: [['a', "'b'c", 'd']] }],
        ["##+js(a, 'b , c)", { type: 'ScriptletInjectionRule', body: [['a', "'b", 'c']] }, "##+js(a, 'b, c)"],
        ["##+js(a, ')", { type: 'ScriptletInjectionRule', body: [['a', "'"]] }],
        ['##.ad:matches-path(/[(/)', { type: 'ElementHidingRule', modifiers: ['matches-path=/[(/'], body: { selectorList: '.ad' } }, '##:matches-path(/[(/) .ad'],
        ['##.ad:matches-path(/([/)', { type: 'ElementHidingRule', body: { selectorList: '.ad:matches-path(/([/)' } }],
        ['##.ad:matches-path(/[()', { type: 'ElementHidingRule', body: { selectorList: '.ad:matches-path(/[()' } }],
        ['##.ad:matches-path(/[)/)', { type: 'ElementHidingRule', modifiers: ['matches-path=/['], body: { selectorList: '.ad/)' } }, '##:matches-path(/[) .ad/)'],
        ['##.ad:matches-path(/[:not($/):contains(/]/)', { type: 'ElementHidingRule', modifiers: ['matches-path=/[:not($/'], body: { selectorList: '.ad:contains(/]/)' } }, '##:matches-path(/[:not($/) .ad:contains(/]/)'],
        ['##.ad:matches-path(/a,[\\):contains(/]/)', { type: 'ElementHidingRule', modifiers: ['matches-path=/a,[\\):contains(/]/'], body: { selectorList: '.ad' } }, '##:matches-path(/a,[\\):contains(/]/) .ad'],
        ['##.ad:matches-path(/:[( [/)', { type: 'ElementHidingRule', modifiers: ['matches-path=/:[( [/'], body: { selectorList: '.ad' } }, '##:matches-path(/:[( [/) .ad'],
        ['##.ad:matches-path(/^[//a|():contains(])', { type: 'ElementHidingRule', body: { selectorList: '.ad:matches-path(/^[//a|():contains(])' } }],
        ['example.com$$div[a^=', { type: 'HtmlFilteringRule', domains: ['example.com'], body: 'div[a^=' }],
        ['example.com$$div[a^="b"]', { type: 'HtmlFilteringRule', domains: ['example.com'], body: 'div[a^="b"]' }],
        ['$$div[a^', { type: 'HtmlFilteringRule', body: 'div[a^' }],
    ])('reads %s', (rule, expected, generated = rule) => {
        expect(outlineRule(rule)).toEqual(expected);
        if (typeof expected !== 'string') {
            expect(generateRule(parseAst(rule))).toBe(generated);
        }
    });
});
