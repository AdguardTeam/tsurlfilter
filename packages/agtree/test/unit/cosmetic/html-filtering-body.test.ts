import { describe, expect, it } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import {
    type ComplexSelector,
    CosmeticRuleType,
    type HtmlFilteringRule,
    type Node,
    NodeType,
    type SelectorList,
} from '../../../src/nodes';
import { QuoteType } from '../../../src/utils/quotes';
import { DialectConfiguration } from '../../cases/_schema';
import {
    type CaseParseOptions,
    listSourceRanges,
    parseAst,
    type SourceRange,
} from '../../helpers/parse';

/**
 * Parses a complete HTML filtering rule.
 *
 * @param input Rule text.
 * @param options Parse options.
 *
 * @returns Parsed rule.
 */
function parseRule(input: string, options: CaseParseOptions = { bodies: { html: true } }): HtmlFilteringRule {
    const rule = parseAst(input, options);
    if (rule.type !== CosmeticRuleType.HtmlFilteringRule) {
        throw new Error(`Expected an HTML filtering rule, got ${rule.type}`);
    }
    return rule;
}

/**
 * Reads the complex selectors of a parsed HTML filtering body.
 *
 * @param rule Parsed rule.
 *
 * @returns Complex selectors.
 */
function complexSelectors(rule: HtmlFilteringRule): ComplexSelector[] {
    if (rule.body.type !== NodeType.HtmlFilteringRuleBody) {
        throw new Error('Expected a parsed HTML filtering body');
    }
    return (rule.body.selectorList as SelectorList).children;
}

/**
 * Reads the source text covered by a located node.
 *
 * @param input Rule text.
 * @param node Located node.
 *
 * @returns Source text.
 */
function textOf(input: string, node: Node | undefined): string {
    return input.slice(node?.start, node?.end);
}

const SCRIPT_BANNER = [
    { type: NodeType.TypeSelector, value: 'script' },
    {
        type: NodeType.AttributeSelector,
        name: { value: 'data-src' },
        operator: { value: '=' },
        value: { value: 'banner' },
    },
];

describe('AdGuard HTML filtering body', () => {
    it.each([
        ['example.org$$script[data-src="banner"]', '$$', false],
        ['example.org$@$script[data-src="banner"]', '$@$', true],
    ])('parses the selector of %s', (input, separator, exception) => {
        const rule = parseRule(input);

        expect(rule).toMatchObject({ exception, separator: { value: separator } });
        expect(rule.modifiers).toBeUndefined();
        expect(rule.domains.children).toMatchObject([{ value: 'example.org', exception: false }]);
        expect(complexSelectors(rule)).toMatchObject([{ children: SCRIPT_BANNER }]);
    });

    it('keeps the modifier list apart from the selector', () => {
        const rule = parseRule('[$domain=example.com]example.org$$script[data-src="banner"]');

        expect(rule.modifiers?.children).toMatchObject([
            { name: { value: 'domain' }, exception: false, value: { value: 'example.com' } },
        ]);
        expect(rule.domains.children).toMatchObject([{ value: 'example.org' }]);
        expect(complexSelectors(rule)).toMatchObject([{ children: SCRIPT_BANNER }]);
    });

    it.each([
        ['example.org$$[attr="value with "" quotes"]', 'value with "" quotes', 'value with " quotes'],
        ['example.org$$[attr=""" value with quotes"]', '"" value with quotes', '" value with quotes'],
        ['example.org$$[attr="value with quotes """]', 'value with quotes ""', 'value with quotes "'],
        ['example.org$$[attr="[attr=""test""]"]', '[attr=""test""]', '[attr="test"]'],
        // Doubled quotes escape nothing inside single quotes.
        ["example.org$$[attr='value with \"\" quotes']", 'value with "" quotes', 'value with "" quotes'],
    ])('reads the attribute value of %s', (input, source, value) => {
        const [{ children: [attribute] }] = complexSelectors(
            parseRule(input, { bodies: { html: true }, locations: true }),
        );
        if (attribute.type !== NodeType.AttributeSelector || !('value' in attribute)) {
            throw new Error('Expected an attribute selector with a value');
        }

        expect(attribute.name.value).toBe('attr');
        expect(attribute.value.value).toBe(value);
        expect(textOf(input, attribute.value)).toBe(source);
    });

    it.each([
        ['example.org$$div', [['div']]],
        ['example.org$$div > span + a ~ h1', [['div', '>', 'span', '+', 'a', '~', 'h1']]],
        ['example.org$$div > span, .class + #id', [['div', '>', 'span'], ['class', '+', 'id']]],
    ])('parses the selector list of %s', (input, expected) => {
        expect(complexSelectors(parseRule(input))).toMatchObject(
            expected.map((values) => ({ children: values.map((value) => ({ value })) })),
        );
    });

    it('parses a type selector and a value-less attribute', () => {
        const [{ children }] = complexSelectors(parseRule('example.org$$div[some_attr]'));

        expect(children).toEqual([
            { type: NodeType.TypeSelector, value: 'div' },
            { type: NodeType.AttributeSelector, name: { type: NodeType.Value, value: 'some_attr' } },
        ]);
    });

    it.each([
        ['example.org$$:contains((function(g,b,a,c,e,d))', []],
        [
            'example.org$$div > :contains((function(g,b,a,c,e,d))',
            [{ type: NodeType.TypeSelector, value: 'div' }, { type: NodeType.SelectorCombinator, value: '>' }],
        ],
        [
            'example.org$$div :contains((function(g,b,a,c,e,d))',
            [{ type: NodeType.TypeSelector, value: 'div' }, { type: NodeType.SelectorCombinator, value: ' ' }],
        ],
    ])('accepts unbalanced parentheses in %s', (input, prefix) => {
        expect(complexSelectors(parseRule(input))).toEqual([{
            type: NodeType.ComplexSelector,
            children: [...prefix, {
                type: NodeType.PseudoClassSelector,
                name: { type: NodeType.Value, value: 'contains' },
                argument: { type: NodeType.Value, value: '(function(g,b,a,c,e,d)' },
            }],
        }]);
    });
});

describe('uBO HTML filtering body', () => {
    it.each([
        ['example.com##^script:has-text(detect)', '##', false],
        ['example.com#@#^script:has-text(detect)', '#@#', true],
    ])('parses the selector of %s', (input, separator, exception) => {
        const rule = parseRule(input);

        expect(rule).toMatchObject({ exception, separator: { value: separator } });
        expect(complexSelectors(rule)).toMatchObject([{
            children: [
                { type: NodeType.TypeSelector, value: 'script' },
                { type: NodeType.PseudoClassSelector, name: { value: 'has-text' }, argument: { value: 'detect' } },
            ],
        }]);
    });

    it.each([
        ['example.com##^script:has-text(detect)', 'script:has-text(detect)'],
        ['example.com##^ script', 'script'],
        ['example.com##^div', 'div'],
    ])('starts the body of %s after the caret', (input, body) => {
        expect(textOf(input, parseRule(input, { bodies: { html: true }, locations: true }).body)).toBe(body);
    });

    it('parses a single type selector', () => {
        expect(complexSelectors(parseRule('example.com##^div'))).toEqual([{
            type: NodeType.ComplexSelector,
            children: [{ type: NodeType.TypeSelector, value: 'div' }],
        }]);
    });

    it('keeps the body raw when body parsing is off', () => {
        const input = 'example.com##^div';
        const rule = parseRule(input, { bodies: { html: false }, locations: true });

        expect(rule.body).toMatchObject({ type: NodeType.Raw, value: 'div' });
        expect(textOf(input, rule.body)).toBe('div');
    });

    it.each([
        'example.com##^responseheader(Test)',
        'example.com##^  responseheader(  Test  )  ',
    ])('parses the header name of %s', (input) => {
        expect(complexSelectors(parseRule(input))).toEqual([{
            type: NodeType.ComplexSelector,
            children: [{
                type: NodeType.PseudoClassSelector,
                name: { type: NodeType.Value, value: 'responseheader' },
                argument: { type: NodeType.Value, value: 'Test' },
            }],
        }]);
    });

    it.each([
        ['##^', 'Empty uBO HTML filtering rule body after ^'],
        ['example.com##^', 'Empty uBO HTML filtering rule body after ^'],
        ['example.com##^   ', 'Empty uBO HTML filtering rule body after ^'],
        ['example.com##^responseheader()', "Empty parameter for 'responseheader' function"],
        ['example.com##^responseheader(Test', "Expected '<)-token>', but got 'end of input'"],
        ['example.com##^responseheader(Test) unexpected', "Expected end of rule, but got 'unexpected'"],
        ['example.com##^responseheader(', "Expected '<)-token>', but got 'end of input'"],
    ])('rejects %j', (input, message) => {
        expect(() => parseRule(input)).toThrow(AdblockSyntaxError);
        expect(() => parseRule(input)).toThrow(message);
    });

    it('rejects the caret when uBO rules are disabled', () => {
        const parse = () => parseAst('example.com##^div', { bodies: { html: true } }, DialectConfiguration.AdGuardAbp);

        expect(parse).toThrow(AdblockSyntaxError);
        expect(parse).toThrow('Parsing uBO-specific rules is disabled');
    });
});

describe('raw HTML filtering body', () => {
    it.each([
        ['$$script[tag-content="adblock"]', '$$', 'script[tag-content="adblock"]'],
        ['$$div[custom_attr]', '$$', 'div[custom_attr]'],
        ['$@$script[tag-content="adblock"]', '$@$', 'script[tag-content="adblock"]'],
        ['example.com,~example.net$$script[tag-content="adblock"]', '$$', 'script[tag-content="adblock"]'],
        ['example.com,~example.net$@$script[tag-content="adblock"]', '$@$', 'script[tag-content="adblock"]'],
        ['##^script:has-text(adblock)', '##', 'script:has-text(adblock)'],
        ['#@#^script:has-text(adblock)', '#@#', 'script:has-text(adblock)'],
        ['example.com,~example.net##^script:has-text(adblock)', '##', 'script:has-text(adblock)'],
        ['example.com,~example.net#@#^script:has-text(adblock)', '#@#', 'script:has-text(adblock)'],
        ['##^responseheader(Test)', '##', 'responseheader(Test)'],
    ])('keeps the body of %s as text without locations', (input, separator, body) => {
        const rule = parseRule(input, {});

        expect(rule).toMatchObject({
            separator: { type: NodeType.Value, value: separator },
            body: { type: NodeType.Raw, value: body },
        });
        [rule, rule.separator, rule.body].forEach((node) => {
            expect(node).not.toHaveProperty('start');
            expect(node).not.toHaveProperty('end');
        });
    });

    it.each<[string, SourceRange[]]>([
        [
            '$$script[tag-content="adblock"]',
            [['Value', '$$', 0, 2], ['Raw', 'script[tag-content="adblock"]', 2, 31]],
        ],
        ['$$div[custom_attr]', [['Value', '$$', 0, 2], ['Raw', 'div[custom_attr]', 2, 18]]],
        [
            '$@$script[tag-content="adblock"]',
            [['Value', '$@$', 0, 3], ['Raw', 'script[tag-content="adblock"]', 3, 32]],
        ],
        [
            'example.com,~example.net$$script[tag-content="adblock"]',
            [
                ['DomainList', 'example.com,~example.net', 0, 24],
                ['Domain', 'example.com', 0, 11],
                ['Domain', 'example.net', 13, 24],
                ['Value', '$$', 24, 26],
                ['Raw', 'script[tag-content="adblock"]', 26, 55],
            ],
        ],
        [
            'example.com,~example.net$@$script[tag-content="adblock"]',
            [
                ['DomainList', 'example.com,~example.net', 0, 24],
                ['Domain', 'example.com', 0, 11],
                ['Domain', 'example.net', 13, 24],
                ['Value', '$@$', 24, 27],
                ['Raw', 'script[tag-content="adblock"]', 27, 56],
            ],
        ],
        ['##^script:has-text(adblock)', [['Value', '##', 0, 2], ['Raw', 'script:has-text(adblock)', 3, 27]]],
        ['#@#^script:has-text(adblock)', [['Value', '#@#', 0, 3], ['Raw', 'script:has-text(adblock)', 4, 28]]],
        [
            'example.com,~example.net##^script:has-text(adblock)',
            [
                ['DomainList', 'example.com,~example.net', 0, 24],
                ['Domain', 'example.com', 0, 11],
                ['Domain', 'example.net', 13, 24],
                ['Value', '##', 24, 26],
                ['Raw', 'script:has-text(adblock)', 27, 51],
            ],
        ],
        [
            'example.com,~example.net#@#^script:has-text(adblock)',
            [
                ['DomainList', 'example.com,~example.net', 0, 24],
                ['Domain', 'example.com', 0, 11],
                ['Domain', 'example.net', 13, 24],
                ['Value', '#@#', 24, 27],
                ['Raw', 'script:has-text(adblock)', 28, 52],
            ],
        ],
        ['##^responseheader(Test)', [['Value', '##', 0, 2], ['Raw', 'responseheader(Test)', 3, 23]]],
    ])('locates the parts of %s', (input, expected) => {
        const rule = parseRule(input, { locations: true });

        expect(listSourceRanges(input, rule)).toEqual([[rule.type, input, 0, input.length], ...expected]);
    });
});

const type = (value: string): object => ({ type: NodeType.TypeSelector, value });
const combinator = (value: string): object => ({ type: NodeType.SelectorCombinator, value });
const attribute = (name: string, value?: string, quoteType?: QuoteType): object => ({
    type: NodeType.AttributeSelector,
    name: { type: NodeType.Value, value: name },
    ...(value !== undefined && {
        operator: { type: NodeType.Value, value: '=' },
        value: { type: NodeType.Value, value },
    }),
    ...(quoteType && { quoteType }),
});
const pseudoClass = (name: string, argument: string): object => ({
    type: NodeType.PseudoClassSelector,
    name: { type: NodeType.Value, value: name },
    argument: { type: NodeType.Value, value: argument },
});

describe('parsed HTML filtering body', () => {
    it.each<[string, object[]]>([
        ['$$script[tag-content="adblock"]', [type('script'), attribute('tag-content', 'adblock')]],
        ['$$div[custom_attr]', [type('div'), attribute('custom_attr')]],
        ['example.com$$script[tag-content="adblock"]', [type('script'), attribute('tag-content', 'adblock')]],
        ['$$[attr="value with "" quotes"]', [attribute('attr', 'value with " quotes')]],
        ['$$[attr=\'value with "" quotes\']', [attribute('attr', 'value with "" quotes', QuoteType.Single)]],
        [
            '$$script:contains((function(g,b,a,c,e,d))',
            [type('script'), pseudoClass('contains', '(function(g,b,a,c,e,d)')],
        ],
        [
            '$$div[style="display: none !important;"]:contains(\'ed2k://)',
            [type('div'), attribute('style', 'display: none !important;'), pseudoClass('contains', "'ed2k://")],
        ],
        [
            '$$script:contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)',
            [type('script'), pseudoClass('contains', '/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/')],
        ],
        ['$$div :has-text(/foo[)]/)', [type('div'), combinator(' '), pseudoClass('has-text', '/foo[)]/')]],
        ['##^script:has-text(adblock)', [type('script'), pseudoClass('has-text', 'adblock')]],
        ['example.com##^script:has-text(adblock)', [type('script'), pseudoClass('has-text', 'adblock')]],
        ['#@#^script:has-text(adblock)', [type('script'), pseudoClass('has-text', 'adblock')]],
        ['##^responseheader(Test)', [pseudoClass('responseheader', 'Test')]],
        ['example.com##^responseheader(Test)', [pseudoClass('responseheader', 'Test')]],
        ['[$path=/x]example.com##^responseheader(foo)', [pseudoClass('responseheader', 'foo')]],
    ])('builds the selector nodes of %s', (input, selectors) => {
        expect(parseRule(input).body).toEqual({
            type: NodeType.HtmlFilteringRuleBody,
            selectorList: {
                type: NodeType.SelectorList,
                children: [{ type: NodeType.ComplexSelector, children: selectors }],
            },
        });
    });

    it.each<[string, SourceRange[]]>([
        [
            '$$script[tag-content="adblock"]',
            [
                ['Value', '$$', 0, 2],
                ['HtmlFilteringRuleBody', 'script[tag-content="adblock"]', 2, 31],
                ['SelectorList', 'script[tag-content="adblock"]', 2, 31],
                ['ComplexSelector', 'script[tag-content="adblock"]', 2, 31],
                ['TypeSelector', 'script', 2, 8],
                ['AttributeSelector', '[tag-content="adblock"]', 8, 31],
                ['Value', 'tag-content', 9, 20],
                ['Value', '=', 20, 21],
                ['Value', 'adblock', 22, 29],
            ],
        ],
        [
            '$$div[custom_attr]',
            [
                ['Value', '$$', 0, 2],
                ['HtmlFilteringRuleBody', 'div[custom_attr]', 2, 18],
                ['SelectorList', 'div[custom_attr]', 2, 18],
                ['ComplexSelector', 'div[custom_attr]', 2, 18],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[custom_attr]', 5, 18],
                ['Value', 'custom_attr', 6, 17],
            ],
        ],
        [
            'example.com$$script[tag-content="adblock"]',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '$$', 11, 13],
                ['HtmlFilteringRuleBody', 'script[tag-content="adblock"]', 13, 42],
                ['SelectorList', 'script[tag-content="adblock"]', 13, 42],
                ['ComplexSelector', 'script[tag-content="adblock"]', 13, 42],
                ['TypeSelector', 'script', 13, 19],
                ['AttributeSelector', '[tag-content="adblock"]', 19, 42],
                ['Value', 'tag-content', 20, 31],
                ['Value', '=', 31, 32],
                ['Value', 'adblock', 33, 40],
            ],
        ],
        [
            '$$[attr="value with "" quotes"]',
            [
                ['Value', '$$', 0, 2],
                ['HtmlFilteringRuleBody', '[attr="value with "" quotes"]', 2, 31],
                ['SelectorList', '[attr="value with "" quotes"]', 2, 31],
                ['ComplexSelector', '[attr="value with "" quotes"]', 2, 31],
                ['AttributeSelector', '[attr="value with "" quotes"]', 2, 31],
                ['Value', 'attr', 3, 7],
                ['Value', '=', 7, 8],
                ['Value', 'value with "" quotes', 9, 29],
            ],
        ],
        [
            '$$[attr=\'value with "" quotes\']',
            [
                ['Value', '$$', 0, 2],
                ['HtmlFilteringRuleBody', '[attr=\'value with "" quotes\']', 2, 31],
                ['SelectorList', '[attr=\'value with "" quotes\']', 2, 31],
                ['ComplexSelector', '[attr=\'value with "" quotes\']', 2, 31],
                ['AttributeSelector', '[attr=\'value with "" quotes\']', 2, 31],
                ['Value', 'attr', 3, 7],
                ['Value', '=', 7, 8],
                ['Value', 'value with "" quotes', 9, 29],
            ],
        ],
        [
            '$$script:contains((function(g,b,a,c,e,d))',
            [
                ['Value', '$$', 0, 2],
                ['HtmlFilteringRuleBody', 'script:contains((function(g,b,a,c,e,d))', 2, 41],
                ['SelectorList', 'script:contains((function(g,b,a,c,e,d))', 2, 41],
                ['ComplexSelector', 'script:contains((function(g,b,a,c,e,d))', 2, 41],
                ['TypeSelector', 'script', 2, 8],
                ['PseudoClassSelector', ':contains((function(g,b,a,c,e,d))', 8, 41],
                ['Value', 'contains', 9, 17],
                ['Value', '(function(g,b,a,c,e,d)', 18, 40],
            ],
        ],
        [
            '$$div[style="display: none !important;"]:contains(\'ed2k://)',
            [
                ['Value', '$$', 0, 2],
                ['HtmlFilteringRuleBody', 'div[style="display: none !important;"]:contains(\'ed2k://)', 2, 59],
                ['SelectorList', 'div[style="display: none !important;"]:contains(\'ed2k://)', 2, 59],
                ['ComplexSelector', 'div[style="display: none !important;"]:contains(\'ed2k://)', 2, 59],
                ['TypeSelector', 'div', 2, 5],
                ['AttributeSelector', '[style="display: none !important;"]', 5, 40],
                ['Value', 'style', 6, 11],
                ['Value', '=', 11, 12],
                ['Value', 'display: none !important;', 13, 38],
                ['PseudoClassSelector', ":contains('ed2k://)", 40, 59],
                ['Value', 'contains', 41, 49],
                ['Value', "'ed2k://", 50, 58],
            ],
        ],
        [
            '$$script:contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)',
            [
                ['Value', '$$', 0, 2],
                ['HtmlFilteringRuleBody', 'script:contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)', 2, 56],
                ['SelectorList', 'script:contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)', 2, 56],
                ['ComplexSelector', 'script:contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)', 2, 56],
                ['TypeSelector', 'script', 2, 8],
                ['PseudoClassSelector', ':contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)', 8, 56],
                ['Value', 'contains', 9, 17],
                ['Value', '/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/', 18, 55],
            ],
        ],
        [
            '$$div :has-text(/foo[)]/)',
            [
                ['Value', '$$', 0, 2],
                ['HtmlFilteringRuleBody', 'div :has-text(/foo[)]/)', 2, 25],
                ['SelectorList', 'div :has-text(/foo[)]/)', 2, 25],
                ['ComplexSelector', 'div :has-text(/foo[)]/)', 2, 25],
                ['TypeSelector', 'div', 2, 5],
                ['SelectorCombinator', ' ', 5, 6],
                ['PseudoClassSelector', ':has-text(/foo[)]/)', 6, 25],
                ['Value', 'has-text', 7, 15],
                ['Value', '/foo[)]/', 16, 24],
            ],
        ],
        [
            '##^script:has-text(adblock)',
            [
                ['Value', '##', 0, 2],
                ['HtmlFilteringRuleBody', 'script:has-text(adblock)', 3, 27],
                ['SelectorList', 'script:has-text(adblock)', 3, 27],
                ['ComplexSelector', 'script:has-text(adblock)', 3, 27],
                ['TypeSelector', 'script', 3, 9],
                ['PseudoClassSelector', ':has-text(adblock)', 9, 27],
                ['Value', 'has-text', 10, 18],
                ['Value', 'adblock', 19, 26],
            ],
        ],
        [
            'example.com##^script:has-text(adblock)',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['HtmlFilteringRuleBody', 'script:has-text(adblock)', 14, 38],
                ['SelectorList', 'script:has-text(adblock)', 14, 38],
                ['ComplexSelector', 'script:has-text(adblock)', 14, 38],
                ['TypeSelector', 'script', 14, 20],
                ['PseudoClassSelector', ':has-text(adblock)', 20, 38],
                ['Value', 'has-text', 21, 29],
                ['Value', 'adblock', 30, 37],
            ],
        ],
        [
            '#@#^script:has-text(adblock)',
            [
                ['Value', '#@#', 0, 3],
                ['HtmlFilteringRuleBody', 'script:has-text(adblock)', 4, 28],
                ['SelectorList', 'script:has-text(adblock)', 4, 28],
                ['ComplexSelector', 'script:has-text(adblock)', 4, 28],
                ['TypeSelector', 'script', 4, 10],
                ['PseudoClassSelector', ':has-text(adblock)', 10, 28],
                ['Value', 'has-text', 11, 19],
                ['Value', 'adblock', 20, 27],
            ],
        ],
        [
            '##^responseheader(Test)',
            [
                ['Value', '##', 0, 2],
                ['HtmlFilteringRuleBody', 'responseheader(Test)', 3, 23],
                ['SelectorList', 'responseheader(Test)', 3, 23],
                ['ComplexSelector', 'responseheader(Test)', 3, 23],
                ['PseudoClassSelector', 'responseheader(Test)', 3, 23],
                ['Value', 'responseheader', 3, 17],
                ['Value', 'Test', 18, 22],
            ],
        ],
        [
            'example.com##^responseheader(Test)',
            [
                ['DomainList', 'example.com', 0, 11],
                ['Domain', 'example.com', 0, 11],
                ['Value', '##', 11, 13],
                ['HtmlFilteringRuleBody', 'responseheader(Test)', 14, 34],
                ['SelectorList', 'responseheader(Test)', 14, 34],
                ['ComplexSelector', 'responseheader(Test)', 14, 34],
                ['PseudoClassSelector', 'responseheader(Test)', 14, 34],
                ['Value', 'responseheader', 14, 28],
                ['Value', 'Test', 29, 33],
            ],
        ],
    ])('locates the selector nodes of %s', (input, expected) => {
        const rule = parseRule(input, { bodies: { html: true }, locations: true });

        expect(listSourceRanges(input, rule)).toEqual([[rule.type, input, 0, input.length], ...expected]);
    });
});

describe('long HTML filtering rules', () => {
    // Long selectors must not overwrite the domains or the modifiers.
    const compounds = Array.from({ length: 20 }, (_, index) => `div.c${index}`).join(' ');
    const modifiers = Array.from({ length: 50 }, (_, index) => `m${index}=v${index}`).join(',');

    it.each([
        ['a uBO selector', `example.com,example.org##^${compounds}`, ['example.com', 'example.org'], undefined],
        [
            'an AdGuard selector with 38 attributes',
            `example.com,example.org$$div${'[tag-content="a"]'.repeat(38)}`,
            ['example.com', 'example.org'],
            undefined,
        ],
        ['50 modifiers and a selector', `[$${modifiers}]example.com##^${compounds}`, ['example.com'], 50],
    ])('keeps the domains and modifiers next to %s', (_, input, domains, modifierCount) => {
        const rule = parseRule(input);

        expect(rule.domains.children.map(({ value }) => value)).toEqual(domains);
        expect(rule.modifiers?.children.length).toBe(modifierCount);
        expect(rule.body.type).toBe(NodeType.HtmlFilteringRuleBody);
    });

    it('keeps the modifier list next to a responseheader body', () => {
        expect(parseRule('[$path=/x]example.com##^responseheader(foo)').modifiers).toMatchObject({
            children: [{ name: { value: 'path' }, value: { value: '/x' }, exception: false }],
        });
    });
});
