import { describe, expect, test } from 'vitest';

import { CssAtRulePipeline } from '../../../src/ast-builder/cosmetic/atrule';
import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { type CssAtRule, type CssBlock, NodeType } from '../../../src/nodes';
import { parseCssAtRuleFragment } from '../../helpers/parse';

/**
 * Expected parts of one CSS at-rule.
 */
interface ExpectedAtRule {
    name: string;
    prelude: string | null;

    /**
     * Source of the block with its braces, or null for a statement at-rule.
     */
    block: string | null;

    /**
     * Declarations of the block as property and value.
     */
    declarations?: [property: string, value: string][];
}

/**
 * Returns the block of an at-rule.
 *
 * @param rule CSS at-rule.
 *
 * @returns Parsed block.
 */
const blockOf = (rule: CssAtRule): CssBlock => {
    if (rule.block?.type !== NodeType.CssBlock) {
        throw new Error('The at-rule has no parsed block');
    }
    return rule.block;
};

const MEDIA_RULE = '@media screen { div { color: red; } }';
const CHARSET_RULE = '@charset "UTF-8";';

describe('CSS at-rule parsing', () => {
    test.each<[string, ExpectedAtRule]>([
        ['@media (min-width: 400px) { div { padding: 0; } }', {
            name: 'media',
            prelude: '(min-width: 400px)',
            block: '{ div { padding: 0; } }',
            declarations: [['padding', '0']],
        }],
        ['@media (min-width: 400px) { div { color: red; } }', {
            name: 'media',
            prelude: '(min-width: 400px)',
            block: '{ div { color: red; } }',
            declarations: [['color', 'red']],
        }],
        ['@media (min-height: 1024px) and (max-height: 1920px) { body { padding: 0; } }', {
            name: 'media',
            prelude: '(min-height: 1024px) and (max-height: 1920px)',
            block: '{ body { padding: 0; } }',
            declarations: [['padding', '0']],
        }],
        [
            '@media ((min-width: 400px) and (max-width: 700px))'
            + ' { div:has(> section[advert]) { padding-top: 0 !important; padding-bottom: 0 !important; } }',
            {
                name: 'media',
                prelude: '((min-width: 400px) and (max-width: 700px))',
                block: '{ div:has(> section[advert]) { padding-top: 0 !important; padding-bottom: 0 !important; } }',
                declarations: [['padding-top', '0'], ['padding-bottom', '0']],
            },
        ],
        [
            '@media (min-width: 400px) and (max-width: 700px)'
            + ' { div:has(> section[advert]) { padding-top: 0 !important; padding-bottom: 0 !important; } }',
            {
                name: 'media',
                prelude: '(min-width: 400px) and (max-width: 700px)',
                block: '{ div:has(> section[advert]) { padding-top: 0 !important; padding-bottom: 0 !important; } }',
                declarations: [['padding-top', '0'], ['padding-bottom', '0']],
            },
        ],
        ['@media screen { .cls { color: red; } }', {
            name: 'media',
            prelude: 'screen',
            block: '{ .cls { color: red; } }',
            declarations: [['color', 'red']],
        }],
        ['@supports (display: grid) { div { display: grid; } }', {
            name: 'supports',
            prelude: '(display: grid)',
            block: '{ div { display: grid; } }',
            declarations: [['display', 'grid']],
        }],
        ['@media(min-width:0) { div { color: red; } }', {
            name: 'media',
            prelude: '(min-width:0)',
            block: '{ div { color: red; } }',
            declarations: [['color', 'red']],
        }],
        ['@media screen { div { content: "}"; color: red; } }', {
            name: 'media',
            prelude: 'screen',
            block: '{ div { content: "}"; color: red; } }',
            declarations: [['content', '"}"'], ['color', 'red']],
        }],
        ['@media   { div { color: red; } }', {
            name: 'media',
            prelude: null,
            block: '{ div { color: red; } }',
            declarations: [['color', 'red']],
        }],
        ['@media screen { }', {
            name: 'media', prelude: 'screen', block: '{ }', declarations: [],
        }],
        ['@font-face { font-family: MyFont; }', {
            name: 'font-face',
            prelude: null,
            block: '{ font-family: MyFont; }',
            declarations: [['font-family', 'MyFont']],
        }],
        // The declarations of several rules or of an unsupported selector are
        // not exposed, so only the block range is checked.
        ['@media screen { div { color: red; } p { margin: 0; } }', {
            name: 'media', prelude: 'screen', block: '{ div { color: red; } p { margin: 0; } }',
        }],
        ["@media not all and (hover: hover) { abbr::after { content: 'dummy'; } }", {
            name: 'media', prelude: 'not all and (hover: hover)', block: "{ abbr::after { content: 'dummy'; } }",
        }],
        [CHARSET_RULE, { name: 'charset', prelude: '"UTF-8"', block: null }],
        ['@import url("styles.css");', { name: 'import', prelude: 'url("styles.css")', block: null }],
        ['@foo;', { name: 'foo', prelude: null, block: null }],
    ])('splits %s into name, prelude, and block', (input, expected) => {
        const rule = parseCssAtRuleFragment(input);

        expect(rule).toMatchObject({
            type: NodeType.CssAtRule,
            name: {
                type: NodeType.Value, value: expected.name, start: 1, end: 1 + expected.name.length,
            },
            start: 0,
            end: input.length,
        });

        if (expected.prelude === null) {
            expect(rule.prelude).toBeNull();
        } else {
            expect(rule.prelude).toMatchObject({ type: NodeType.CssAtRulePrelude, value: expected.prelude });
            expect(input.slice(rule.prelude!.start, rule.prelude!.end)).toBe(expected.prelude);
        }

        if (expected.block === null) {
            expect(rule.block).toBeNull();
        } else {
            const block = blockOf(rule);
            expect(input.slice(block.start, block.end)).toBe(expected.block);
            if (expected.declarations) {
                expect(block.declarationList.children.map(({ property, value }) => [property.value, value.value]))
                    .toEqual(expected.declarations);
            }
        }
    });

    test('shifts the at-rule and name ranges by the base offset', () => {
        const rule = parseCssAtRuleFragment(MEDIA_RULE, {}, 100);

        expect([rule.start, rule.end]).toEqual([100, 100 + MEDIA_RULE.length]);
        expect([rule.name.start, rule.name.end]).toEqual([101, 106]);
    });

    describe('parse options', () => {
        test('parsePrelude: false keeps the prelude as raw text', () => {
            const { prelude } = parseCssAtRuleFragment(
                '@media (min-width: 400px) { div { color: red; } }',
                { parsePrelude: false },
            );

            expect(prelude).toEqual({
                type: NodeType.Raw, value: '(min-width: 400px)', start: 7, end: 25,
            });
        });

        test('parseBlock: false keeps everything between the braces as raw text', () => {
            const { block } = parseCssAtRuleFragment(MEDIA_RULE, { parseBlock: false });

            expect(block).toEqual({
                type: NodeType.Raw, value: ' div { color: red; } ', start: 15, end: 36,
            });
        });

        test('parseBlockRules: false keeps the trimmed block body as raw text', () => {
            const { block } = parseCssAtRuleFragment(MEDIA_RULE, { parseBlockRules: false });

            expect(block).toEqual({
                type: NodeType.Raw, value: 'div { color: red; }', start: 16, end: 35,
            });
        });

        test('parseBlockRules: false still returns a block for an empty body', () => {
            const { block } = parseCssAtRuleFragment('@media screen { }', { parseBlockRules: false });

            expect(block).toMatchObject({ type: NodeType.CssBlock, declarationList: { children: [] } });
        });

        test('parseBlock: true does not add a block to a statement at-rule', () => {
            expect(parseCssAtRuleFragment(CHARSET_RULE, { parseBlock: true }).block).toBeNull();
        });

        test('isLocIncluded: false omits the locations', () => {
            const rule = parseCssAtRuleFragment(MEDIA_RULE, { isLocIncluded: false });

            expect(rule.prelude).not.toBeNull();
            [rule, rule.name, rule.prelude!].forEach((node) => {
                expect(node.start).toBeUndefined();
                expect(node.end).toBeUndefined();
            });
        });
    });

    describe('syntax errors', () => {
        test.each<[string, string, string, number, number]>([
            ['a missing at sign', 'media screen { }', 'Expected "@" at the start of CSS at-rule', 0, 5],
            ['a missing name', '@ { }', 'Expected at-rule name after "@"', 0, 2],
            [
                'an unclosed block',
                '@media screen { div { padding: 0; }',
                'Unclosed block in CSS at-rule — expected "}"',
                14,
                35,
            ],
            ['a lone at sign', '@', 'Expected at-rule name after "@"', 0, 1],
        ])('rejects %s: "%s"', (_, input, message, start, end) => {
            expect(() => parseCssAtRuleFragment(input)).toThrow(AdblockSyntaxError);
            expect(() => parseCssAtRuleFragment(input)).toThrow(expect.objectContaining({ message, start, end }));
        });
    });
});

describe('CssAtRulePipeline', () => {
    const pipeline = new CssAtRulePipeline();

    test.each([
        '@media (min-width: 400px) { div { color: red; } }',
        MEDIA_RULE,
        CHARSET_RULE,
    ])('parse() returns the same tree as the separate parser and builder: %s', (input) => {
        expect(pipeline.parse(input)).toEqual(parseCssAtRuleFragment(input));
    });

    test('parse() passes the options to the builder', () => {
        expect(pipeline.parse(MEDIA_RULE, { isLocIncluded: false }))
            .toEqual(parseCssAtRuleFragment(MEDIA_RULE, { isLocIncluded: false }));
    });

    test('parse() leaves no state behind for the next call', () => {
        const media = pipeline.parse(MEDIA_RULE);
        const charset = pipeline.parse(CHARSET_RULE);

        expect(media).toEqual(parseCssAtRuleFragment(MEDIA_RULE));
        expect(charset).toMatchObject({ type: NodeType.CssAtRule, name: { value: 'charset' }, block: null });
    });
});
