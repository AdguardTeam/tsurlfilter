import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import {
    type CssBlock,
    type CssRule,
    NodeType,
    type SelectorList,
} from '../../../src/nodes';
import { parseCssRuleFragment } from '../../helpers/parse';

/**
 * Expected declaration as property, value, and the `!important` flag.
 */
type ExpectedDeclaration = [property: string, value: string, important?: boolean];

/**
 * Expected parts of one CSS rule.
 */
interface ExpectedRule {
    /**
     * Source of the trimmed selector list.
     */
    prelude: string;

    /**
     * Sources of the complex selectors.
     */
    selectors: string[];

    /**
     * Source of the trimmed block body.
     */
    body: string;
    declarations: ExpectedDeclaration[];
}

/**
 * Returns the selector list of a rule.
 *
 * @param rule CSS rule.
 *
 * @returns Parsed selector list.
 */
const selectorListOf = (rule: CssRule): SelectorList => {
    if (rule.prelude.type !== NodeType.SelectorList) {
        throw new Error('The rule prelude is not parsed');
    }
    return rule.prelude;
};

/**
 * Returns the block of a rule.
 *
 * @param rule CSS rule.
 *
 * @returns Parsed block.
 */
const blockOf = (rule: CssRule): CssBlock => {
    if (rule.block.type !== NodeType.CssBlock) {
        throw new Error('The rule block is not parsed');
    }
    return rule.block;
};

describe('CSS rule parsing', () => {
    test.each<[string, ExpectedRule]>([
        ['div { color: red; }', {
            prelude: 'div', selectors: ['div'], body: 'color: red;', declarations: [['color', 'red']],
        }],
        ['.banner{display:none!important;}', {
            prelude: '.banner',
            selectors: ['.banner'],
            body: 'display:none!important;',
            declarations: [['display', 'none', true]],
        }],
        ['.banner { display: none !important; }', {
            prelude: '.banner',
            selectors: ['.banner'],
            body: 'display: none !important;',
            declarations: [['display', 'none', true]],
        }],
        ['.x{display:none}', {
            prelude: '.x', selectors: ['.x'], body: 'display:none', declarations: [['display', 'none']],
        }],
        ['div { }', {
            prelude: 'div', selectors: ['div'], body: '', declarations: [],
        }],
        ['p > a, .foo:hover { color: blue; text-decoration: underline; }', {
            prelude: 'p > a, .foo:hover',
            selectors: ['p > a', '.foo:hover'],
            body: 'color: blue; text-decoration: underline;',
            declarations: [['color', 'blue'], ['text-decoration', 'underline']],
        }],
        ['h1, h2 { color: blue; font-size: 2em; }', {
            prelude: 'h1, h2',
            selectors: ['h1', 'h2'],
            body: 'color: blue; font-size: 2em;',
            declarations: [['color', 'blue'], ['font-size', '2em']],
        }],
        ['h1 { font-size: 2em; }', {
            prelude: 'h1', selectors: ['h1'], body: 'font-size: 2em;', declarations: [['font-size', '2em']],
        }],
        ['.foo, .bar { display: none; }', {
            prelude: '.foo, .bar',
            selectors: ['.foo', '.bar'],
            body: 'display: none;',
            declarations: [['display', 'none']],
        }],
        [String.raw`p:contains(/\d{0,3}/) { color: red; }`, {
            prelude: String.raw`p:contains(/\d{0,3}/)`,
            selectors: [String.raw`p:contains(/\d{0,3}/)`],
            body: 'color: red;',
            declarations: [['color', 'red']],
        }],
        ['head > style:contains(body{background: #410e13) { display: none; }', {
            prelude: 'head > style:contains(body{background: #410e13)',
            selectors: ['head > style:contains(body{background: #410e13)'],
            body: 'display: none;',
            declarations: [['display', 'none']],
        }],
        [String.raw`p:contains(/(foo|bar)\d{0,3}/) { color: red; }`, {
            prelude: String.raw`p:contains(/(foo|bar)\d{0,3}/)`,
            selectors: [String.raw`p:contains(/(foo|bar)\d{0,3}/)`],
            body: 'color: red;',
            declarations: [['color', 'red']],
        }],
        ['div { content: "}"; }', {
            prelude: 'div', selectors: ['div'], body: 'content: "}";', declarations: [['content', '"}"']],
        }],
        ['div { content: "}"; color: red; }', {
            prelude: 'div',
            selectors: ['div'],
            body: 'content: "}"; color: red;',
            declarations: [['content', '"}"'], ['color', 'red']],
        }],
        ['div { content: "{"; color: red; }', {
            prelude: 'div',
            selectors: ['div'],
            body: 'content: "{"; color: red;',
            declarations: [['content', '"{"'], ['color', 'red']],
        }],
        ['div { content: "{ }"; color: red; }', {
            prelude: 'div',
            selectors: ['div'],
            body: 'content: "{ }"; color: red;',
            declarations: [['content', '"{ }"'], ['color', 'red']],
        }],
        ["div { content: '{ }'; color: red; }", {
            prelude: 'div',
            selectors: ['div'],
            body: "content: '{ }'; color: red;",
            declarations: [['content', "'{ }'"], ['color', 'red']],
        }],
        ['  div  {  color: red;  }  ', {
            prelude: 'div', selectors: ['div'], body: 'color: red;', declarations: [['color', 'red']],
        }],
        ['#consent-modal { display: none !important }', {
            prelude: '#consent-modal',
            selectors: ['#consent-modal'],
            body: 'display: none !important',
            declarations: [['display', 'none', true]],
        }],
    ])('splits "%s" into selectors and declarations', (input, expected) => {
        const rule = parseCssRuleFragment(input);
        const selectorList = selectorListOf(rule);
        const block = blockOf(rule);
        const { declarationList } = block;

        expect(rule.type).toBe(NodeType.CssRule);
        expect([rule.start, rule.end]).toEqual([0, input.length]);

        expect(input.slice(selectorList.start, selectorList.end)).toBe(expected.prelude);
        expect(selectorList.children.map(({ start, end }) => input.slice(start, end))).toEqual(expected.selectors);

        // The block range includes its braces.
        const blockSource = input.slice(block.start, block.end);
        expect([blockSource.at(0), blockSource.at(-1)]).toEqual(['{', '}']);
        expect(blockSource.slice(1, -1).trim()).toBe(expected.body);

        expect(declarationList.type).toBe(NodeType.CssDeclarationList);
        expect(input.slice(declarationList.start, declarationList.end)).toBe(expected.body);
        expect(declarationList.children.map(({ property, value, important }) => [
            property.value,
            value.value,
            important,
        ])).toEqual(expected.declarations.map(([property, value, important = false]) => [property, value, important]));
    });

    describe('locations', () => {
        test.each([0, 100])('shift every container node by the base offset %d', (baseOffset) => {
            const rule = parseCssRuleFragment('div { color: red; }', {}, baseOffset);
            const block = blockOf(rule);

            expect([rule, rule.prelude, block, block.declarationList].map(({ start, end }) => [
                start! - baseOffset,
                end! - baseOffset,
            ])).toEqual([[0, 19], [0, 3], [4, 19], [6, 17]]);
            expect(block.declarationList.children).toMatchObject([
                { property: { value: 'color' }, value: { value: 'red' } },
            ]);
        });

        test('are omitted when they are disabled', () => {
            const rule = parseCssRuleFragment('div { color: red; }', { isLocIncluded: false });

            [rule, rule.prelude, rule.block].forEach((node) => {
                expect(node.start).toBeUndefined();
                expect(node.end).toBeUndefined();
            });
        });
    });

    describe('parse options', () => {
        test('parsePrelude: false keeps the selector list as raw text', () => {
            const { prelude } = parseCssRuleFragment('div, p { color: red; }', { parsePrelude: false });

            expect(prelude).toEqual({
                type: NodeType.Raw, value: 'div, p', start: 0, end: 6,
            });
        });

        test('parseBlock: false keeps the block body as raw text', () => {
            const { block } = parseCssRuleFragment('div { color: red; }', { parseBlock: false });

            expect(block).toEqual({
                type: NodeType.Raw, value: 'color: red;', start: 6, end: 17,
            });
        });
    });

    describe('syntax errors', () => {
        test.each<[string, string, string, number, number]>([
            ['a missing block', 'div color: red;', 'Expected closing "}" in CSS rule', 0, 15],
            ['an unclosed block', 'div { color: red;', 'Expected closing "}" in CSS rule', 0, 17],
            ['a source without braces', 'div color: red', 'Expected closing "}" in CSS rule', 0, 14],
            ['a missing selector list', '{ color: red; }', 'Empty selector list in CSS rule', 0, 1],
            ['a whitespace-only selector list', '   { color: red; }', 'Empty selector list in CSS rule', 0, 4],
        ])('rejects %s: "%s"', (_, input, message, start, end) => {
            expect(() => parseCssRuleFragment(input)).toThrow(AdblockSyntaxError);
            expect(() => parseCssRuleFragment(input)).toThrow(expect.objectContaining({ message, start, end }));
        });
    });
});
