import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { CapacityOverflowError } from '../../src/errors/capacity-overflow-error';
import { MAX_TOKEN_CAPACITY } from '../../src/limits';
import { CosmeticRuleSeparator } from '../../src/nodes';
import { EMPTY, SPACE } from '../../src/shared/constants';
import {
    type CosmeticRuleSeparatorFinderResult,
    CosmeticRuleSeparatorUtils,
} from '../../src/utils/cosmetic-rule-separator';

describe('CosmeticRuleSeparator', () => {
    describe('isException', () => {
        test.each([
            // [separator, is exception]
            [CosmeticRuleSeparator.AbpSnippet, false],
            [CosmeticRuleSeparator.AbpSnippetException, true],
            [CosmeticRuleSeparator.AdgCssInjection, false],
            [CosmeticRuleSeparator.AdgCssInjectionException, true],
            [CosmeticRuleSeparator.AdgExtendedCssInjection, false],
            [CosmeticRuleSeparator.AdgExtendedCssInjectionException, true],
            [CosmeticRuleSeparator.AdgHtmlFiltering, false],
            [CosmeticRuleSeparator.AdgHtmlFilteringException, true],
            [CosmeticRuleSeparator.AdgJsInjection, false],
            [CosmeticRuleSeparator.AdgJsInjectionException, true],
            [CosmeticRuleSeparator.ElementHiding, false],
            [CosmeticRuleSeparator.ElementHidingException, true],
            [CosmeticRuleSeparator.ExtendedElementHiding, false],
            [CosmeticRuleSeparator.ExtendedElementHidingException, true],
        ])('%s should be %s', (separator, expected) => {
            expect(CosmeticRuleSeparatorUtils.isException(separator)).toBe(expected);
        });
    });

    describe('isExtendedCssMarker', () => {
        test.each([
            // [separator, is extended css marker]
            [CosmeticRuleSeparator.AbpSnippet, false],
            [CosmeticRuleSeparator.AbpSnippetException, false],
            [CosmeticRuleSeparator.AdgCssInjection, false],
            [CosmeticRuleSeparator.AdgCssInjectionException, false],
            [CosmeticRuleSeparator.AdgExtendedCssInjection, true],
            [CosmeticRuleSeparator.AdgExtendedCssInjectionException, true],
            [CosmeticRuleSeparator.AdgHtmlFiltering, false],
            [CosmeticRuleSeparator.AdgHtmlFilteringException, false],
            [CosmeticRuleSeparator.AdgJsInjection, false],
            [CosmeticRuleSeparator.AdgJsInjectionException, false],
            [CosmeticRuleSeparator.ElementHiding, false],
            [CosmeticRuleSeparator.ElementHidingException, false],
            [CosmeticRuleSeparator.ExtendedElementHiding, true],
            [CosmeticRuleSeparator.ExtendedElementHidingException, true],
        ])('%s should be %s', (separator, expected) => {
            expect(CosmeticRuleSeparatorUtils.isExtendedCssMarker(separator)).toBe(expected);
        });
    });

    test('find', () => {
        // Elemhide
        expect(CosmeticRuleSeparatorUtils.find('##.ad')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '##',
                start: 0,
                end: 2,
            },
        );

        expect(CosmeticRuleSeparatorUtils.find('example.com##.ad')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '##',
                start: 11,
                end: 13,
            },
        );

        expect(CosmeticRuleSeparatorUtils.find('example.com#@#.ad')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#@#',
                start: 11,
                end: 14,
            },
        );

        expect(CosmeticRuleSeparatorUtils.find('example.com,example.org#@#.ad')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#@#',
                start: 23,
                end: 26,
            },
        );

        expect(CosmeticRuleSeparatorUtils.find('example.com,example.org#?##ad:contains(ad)')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#?#',
                start: 23,
                end: 26,
            },
        );

        expect(CosmeticRuleSeparatorUtils.find('example.com,example.org#@?##ad:contains(ad)')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#@?#',
                start: 23,
                end: 27,
            },
        );

        // CSS inject
        expect(
            CosmeticRuleSeparatorUtils.find('example.com,example.org#$##ad { padding-top: 0px !important }'),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#$#',
                start: 23,
                end: 26,
            },
        );

        expect(
            CosmeticRuleSeparatorUtils.find('example.com,example.org#@$##ad { padding-top: 0px !important }'),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#@$#',
                start: 23,
                end: 27,
            },
        );

        // CSS inject with extended CSS selectors
        expect(
            CosmeticRuleSeparatorUtils.find(
                'example.com,example.org#$?##ad:has(>script) { padding-top: 0px !important }',
            ),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#$?#',
                start: 23,
                end: 27,
            },
        );

        expect(
            CosmeticRuleSeparatorUtils.find(
                'example.com,example.org#@$?##ad:has(>script) { padding-top: 0px !important }',
            ),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#@$?#',
                start: 23,
                end: 28,
            },
        );

        // ADG scriptlet
        expect(
            CosmeticRuleSeparatorUtils.find("example.com,example.org#%#//scriptlet('scriptlet', 'param0')"),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#%#',
                start: 23,
                end: 26,
            },
        );

        expect(
            CosmeticRuleSeparatorUtils.find("example.com,example.org#@%#//scriptlet('scriptlet', 'param0')"),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#@%#',
                start: 23,
                end: 27,
            },
        );

        // ADG HTML
        expect(
            CosmeticRuleSeparatorUtils.find('example.com,example.org$$script[tag-content="advert"]'),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '$$',
                start: 23,
                end: 25,
            },
        );

        expect(
            CosmeticRuleSeparatorUtils.find('example.com,example.org$@$script[tag-content="advert"]'),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '$@$',
                start: 23,
                end: 26,
            },
        );

        // ADG JS
        expect(
            CosmeticRuleSeparatorUtils.find('example.com,example.org#%#var a = 1;'),
        ).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#%#',
                start: 23,
                end: 26,
            },
        );

        expect(CosmeticRuleSeparatorUtils.find('example.com,example.org#@%#var a = 1;')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '#@%#',
                start: 23,
                end: 27,
            },
        );

        // Handle conflicts
        expect(CosmeticRuleSeparatorUtils.find('example.com$$script[tag-content="#example"]')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '$$',
                start: 11,
                end: 13,
            },
        );

        // Invalid rules
        expect(CosmeticRuleSeparatorUtils.find(EMPTY)).toBeNull();
        expect(CosmeticRuleSeparatorUtils.find(SPACE)).toBeNull();

        expect(CosmeticRuleSeparatorUtils.find('#')).toBeNull();
        expect(CosmeticRuleSeparatorUtils.find('$')).toBeNull();
        expect(CosmeticRuleSeparatorUtils.find('$ $')).toBeNull();

        expect(
            CosmeticRuleSeparatorUtils.find("example.com,example.org# @%#//scriptlet('scriptlet', 'param0')"),
        ).toBeNull();

        expect(
            CosmeticRuleSeparatorUtils.find("example.com,example.org#!@%#//scriptlet('scriptlet', 'param0')"),
        ).toBeNull();

        expect(CosmeticRuleSeparatorUtils.find('example.com#.ad')).toBeNull();

        expect(CosmeticRuleSeparatorUtils.find('example.com#{}#.ad')).toBeNull();

        // Only `parseHostRules` makes this line a host rule with a comment
        expect(CosmeticRuleSeparatorUtils.find('127.0.0.1 localhost ## comment')).toMatchObject(
            <CosmeticRuleSeparatorFinderResult>{
                separator: '##',
                start: 20,
                end: 22,
            },
        );
    });

    test('find reads a rule that has too many tokens for the parser', () => {
        const rule = `example.com##${'a-'.repeat(MAX_TOKEN_CAPACITY)}`;

        expect(() => new RuleParserPipeline().parse(rule)).toThrow(CapacityOverflowError);
        expect(CosmeticRuleSeparatorUtils.find(rule)).toEqual({ separator: '##', start: 11, end: 13 });
        expect(CosmeticRuleSeparatorUtils.find('a-'.repeat(MAX_TOKEN_CAPACITY))).toBeNull();
    });

    describe('findModifierListEnd', () => {
        test.each([
            ['[$path=/page]example.com##.ad', 12],
            ['  [$path=/page]##.ad', 14],
            ['[$path=/a]b]example.com##.ad', 11],
            ['[$path=/page]/[ab]/##.ad', 12],
            ['[$~path=/a]b##/]##.ad', 10],
            ['[$path=/a]b.com,(=##.ad', 9],
            // Only the regexp of a replacement goes on after its second `/`
            ['[$replace=/]##a]##.ad', 11],
            ['[$app=/[,replace=/]##a]##.ad', 18],
            ['[$app=/p]/i]/##.ad', 8],
            ['[$app=/p]/]x/,/a/,/b##.ad', 8],
            ['[$path=/page', -1],
            // The rule ends before a separator
            ['[$path=/page]/[ab', -1],
            ['[$path=/page][::1', -1],
            ['[path=/page]##.ad', -1],
            ['a$path=/page]##.ad', -1],
            ['example.com##.ad[href="]"]', -1],
            ['', -1],
        ])('finds the end of the modifier list of %j', (rule, expected) => {
            expect(CosmeticRuleSeparatorUtils.findModifierListEnd(rule)).toBe(expected);
        });
    });
});
