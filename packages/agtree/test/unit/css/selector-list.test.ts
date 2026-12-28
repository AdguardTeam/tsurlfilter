import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import {
    AttributeSelectorFlagValue,
    AttributeSelectorOperatorValue,
    NodeType,
    type SelectorCombinator,
    type SelectorCombinatorValue,
    type SimpleSelector,
} from '../../../src/nodes';
import { QuoteType } from '../../../src/shared/quotes';
import { parseSelectorFragment } from '../../helpers/parse';

type SelectorNode = SimpleSelector | SelectorCombinator;

/**
 * Expected selector: the node without locations and the source texts that its
 * located counterpart must cover.
 */
interface ExpectedSelector {
    node: SelectorNode;

    /**
     * Source of the whole node, followed by the sources of its located values.
     */
    sources: string[];
}

/**
 * Expected attribute selector fields.
 */
interface ExpectedAttribute {
    name: string;
    operator?: AttributeSelectorOperatorValue;
    value?: string;

    /**
     * Value text in the source when it differs from the parsed value.
     */
    rawValue?: string;
    flag?: AttributeSelectorFlagValue;
    quoteType?: QuoteType;
}

/**
 * Describes a type selector.
 *
 * @param value Element name.
 *
 * @returns Expected selector.
 */
const type = (value: string): ExpectedSelector => ({
    node: { type: NodeType.TypeSelector, value },
    sources: [value],
});

/**
 * Describes an ID selector.
 *
 * @param value ID without the hash mark.
 *
 * @returns Expected selector.
 */
const id = (value: string): ExpectedSelector => ({
    node: { type: NodeType.IdSelector, value },
    sources: [`#${value}`],
});

/**
 * Describes a class selector.
 *
 * @param value Class name without the dot.
 *
 * @returns Expected selector.
 */
const className = (value: string): ExpectedSelector => ({
    node: { type: NodeType.ClassSelector, value },
    sources: [`.${value}`],
});

/**
 * Describes a combinator.
 *
 * @param value Combinator.
 *
 * @returns Expected selector.
 */
const combinator = (value: SelectorCombinatorValue): ExpectedSelector => ({
    node: { type: NodeType.SelectorCombinator, value },
    sources: [value],
});

/**
 * Describes a pseudo-class selector.
 *
 * @param source Selector source.
 * @param name Pseudo-class name.
 * @param argument Argument, or undefined for a non-functional pseudo-class.
 *
 * @returns Expected selector.
 */
const pseudoClass = (source: string, name: string, argument?: string): ExpectedSelector => ({
    node: {
        type: NodeType.PseudoClassSelector,
        name: { type: NodeType.Value, value: name },
        ...(argument !== undefined && { argument: { type: NodeType.Value, value: argument } }),
    },
    sources: [source, name, ...(argument !== undefined ? [argument] : [])],
});

/**
 * Describes an attribute selector.
 *
 * @param source Selector source.
 * @param expected Expected fields.
 *
 * @returns Expected selector.
 */
const attribute = (source: string, expected: ExpectedAttribute): ExpectedSelector => {
    const name = { type: NodeType.Value, value: expected.name };
    if (expected.operator === undefined || expected.value === undefined) {
        return {
            node: { type: NodeType.AttributeSelector, name },
            sources: [source, expected.name],
        };
    }
    return {
        node: {
            type: NodeType.AttributeSelector,
            name,
            operator: { type: NodeType.Value, value: expected.operator },
            value: { type: NodeType.Value, value: expected.value },
            ...(expected.flag && { flag: { type: NodeType.Value, value: expected.flag } }),
            ...(expected.quoteType && { quoteType: expected.quoteType }),
        },
        sources: [
            source,
            expected.name,
            expected.operator,
            expected.rawValue ?? expected.value,
            ...(expected.flag ? [expected.flag] : []),
        ],
    };
};

/**
 * Reads the source of a located node and of its located values.
 *
 * @param input Selector list source.
 * @param node Located selector.
 *
 * @returns Source texts in the order used by {@link ExpectedSelector.sources}.
 */
const readSources = (input: string, node: SelectorNode): string[] => {
    const located: { start?: number; end?: number }[] = [node];
    if (node.type === NodeType.PseudoClassSelector) {
        located.push(node.name, ...(node.argument ? [node.argument] : []));
    } else if (node.type === NodeType.AttributeSelector) {
        located.push(node.name);
        if ('operator' in node) {
            located.push(node.operator, node.value, ...(node.flag ? [node.flag] : []));
        }
    }
    return located.map(({ start, end }) => input.slice(start, end));
};

/**
 * Checks the parsed nodes and the source range of every node.
 *
 * @param input Selector list source.
 * @param expected Expected selectors, grouped by complex selector.
 * @param adgEscapes Whether AdGuard quote escaping is enabled.
 */
const expectSelectors = (input: string, expected: ExpectedSelector[][], adgEscapes = false): void => {
    expect(parseSelectorFragment(input, false, adgEscapes)).toEqual({
        type: NodeType.SelectorList,
        children: expected.map((selectors) => ({
            type: NodeType.ComplexSelector,
            children: selectors.map(({ node }) => node),
        })),
    });

    const located = parseSelectorFragment(input, true, adgEscapes);
    expect(located.children.map(({ children }) => children.map((node) => readSources(input, node))))
        .toEqual(expected.map((selectors) => selectors.map(({ sources }) => sources)));
    located.children.forEach(({ start, end, children }) => {
        expect([start, end]).toEqual([children[0].start, children[children.length - 1].end]);
    });
};

const {
    Exact,
    Includes,
    DashMatch,
    Prefix,
    Suffix,
    Substring,
} = AttributeSelectorOperatorValue;
const { CaseInsensitive, CaseSensitive } = AttributeSelectorFlagValue;

describe('selector list parsing', () => {
    describe('simple selectors', () => {
        test.each<[string, ExpectedSelector]>([
            ['div', type('div')],
            ['*', type('*')],
            ['my-tag', type('my-tag')],
            ['my_tag', type('my_tag')],
            ['#my-id', id('my-id')],
            ['#id', id('id')],
            ['.class', className('class')],
            ['.my-class', className('my-class')],
            [':hover', pseudoClass(':hover', 'hover')],
            [':nth-child(2n+1)', pseudoClass(':nth-child(2n+1)', 'nth-child', '2n+1')],
            [':not(.class)', pseudoClass(':not(.class)', 'not', '.class')],
            [':not(.foo)', pseudoClass(':not(.foo)', 'not', '.foo')],
            ['#my_id', id('my_id')],
            ['#-myid', id('-myid')],
            ['.my_class', className('my_class')],
            ['.-myclass', className('-myclass')],
            [':pseudo(arg)', pseudoClass(':pseudo(arg)', 'pseudo', 'arg')],
            [':pseudo()', pseudoClass(':pseudo()', 'pseudo', '')],
            [':pseudo', pseudoClass(':pseudo', 'pseudo')],
            [':pseudo-class-name(arg)', pseudoClass(':pseudo-class-name(arg)', 'pseudo-class-name', 'arg')],
            [':pseudo_class_name(arg)', pseudoClass(':pseudo_class_name(arg)', 'pseudo_class_name', 'arg')],
            [':-pseudo(arg)', pseudoClass(':-pseudo(arg)', '-pseudo', 'arg')],
            [':not(div, span.class)', pseudoClass(':not(div, span.class)', 'not', 'div, span.class')],
        ])('parses %s as one selector', (input, expected) => {
            expectSelectors(input, [[expected]]);
        });

        test('ignores whitespace around the list', () => {
            expectSelectors('   div   ', [[type('div')]]);
        });
    });

    describe('attribute selectors', () => {
        test.each<[string, ExpectedAttribute]>([
            ['[attr]', { name: 'attr' }],
            ['[attr="value" i]', {
                name: 'attr', operator: Exact, value: 'value', flag: CaseInsensitive,
            }],
            ['[attr~="val"]', { name: 'attr', operator: Includes, value: 'val' }],
            ['[attr^="val" s]', {
                name: 'attr', operator: Prefix, value: 'val', flag: CaseSensitive,
            }],
            ['[attr=val]', { name: 'attr', operator: Exact, value: 'val' }],
            ['[lang|=en]', { name: 'lang', operator: DashMatch, value: 'en' }],
            ['[href$=".pdf"]', { name: 'href', operator: Suffix, value: '.pdf' }],
            ['[class*="foo"]', { name: 'class', operator: Substring, value: 'foo' }],
            ['[attr="value > and , more"]', { name: 'attr', operator: Exact, value: 'value > and , more' }],
            ["[attr='val']", {
                name: 'attr', operator: Exact, value: 'val', quoteType: QuoteType.Single,
            }],
            ['[attr="value"]', { name: 'attr', operator: Exact, value: 'value' }],
            ['[attr=value]', { name: 'attr', operator: Exact, value: 'value' }],
            ["[attr='value']", {
                name: 'attr', operator: Exact, value: 'value', quoteType: QuoteType.Single,
            }],
            ['[attr="value"i]', {
                name: 'attr', operator: Exact, value: 'value', flag: CaseInsensitive,
            }],
            ['[attr=value i]', {
                name: 'attr', operator: Exact, value: 'value', flag: CaseInsensitive,
            }],
            [
                "[attr='value' i]",
                {
                    name: 'attr', operator: Exact, value: 'value', flag: CaseInsensitive, quoteType: QuoteType.Single,
                },
            ],
            ['[attr~="value"]', { name: 'attr', operator: Includes, value: 'value' }],
            ['[attr^="value"]', { name: 'attr', operator: Prefix, value: 'value' }],
            ['[attr$="value"]', { name: 'attr', operator: Suffix, value: 'value' }],
            ['[attr*="value"]', { name: 'attr', operator: Substring, value: 'value' }],
            ['[attr|="value"]', { name: 'attr', operator: DashMatch, value: 'value' }],
            ['[data-test-value="x"]', { name: 'data-test-value', operator: Exact, value: 'x' }],
            ['[data_test_value="x"]', { name: 'data_test_value', operator: Exact, value: 'x' }],
            ['[-data="x"]', { name: '-data', operator: Exact, value: 'x' }],
            ['[attr=""]', { name: 'attr', operator: Exact, value: '' }],
            ['[  attr   =   "value"  ]', { name: 'attr', operator: Exact, value: 'value' }],
            ['[  attr   =   value  ]', { name: 'attr', operator: Exact, value: 'value' }],
            [
                '[attr="value with \\"escaped\\" quotes"]',
                { name: 'attr', operator: Exact, value: 'value with \\"escaped\\" quotes' },
            ],
            [
                "[attr='value with \\'escaped\\' quotes']",
                {
                    name: 'attr',
                    operator: Exact,
                    value: "value with \\'escaped\\' quotes",
                    quoteType: QuoteType.Single,
                },
            ],
            [
                '[attr="value with \'escaped\' quotes"]',
                { name: 'attr', operator: Exact, value: "value with 'escaped' quotes" },
            ],
            [
                '[attr=\'value with "escaped" quotes\']',
                {
                    name: 'attr', operator: Exact, value: 'value with "escaped" quotes', quoteType: QuoteType.Single,
                },
            ],
        ])('parses %s', (input, expected) => {
            expectSelectors(input, [[attribute(input, expected)]]);
        });
    });

    describe('compound selectors', () => {
        test.each<[string, ExpectedSelector[]]>([
            ['div#id.class', [type('div'), id('id'), className('class')]],
            ['[attr1="v1"][attr2]', [
                attribute('[attr1="v1"]', { name: 'attr1', operator: Exact, value: 'v1' }),
                attribute('[attr2]', { name: 'attr2' }),
            ]],
            ['div.class:hover[attr]', [
                type('div'),
                className('class'),
                pseudoClass(':hover', 'hover'),
                attribute('[attr]', { name: 'attr' }),
            ]],
            ['.foo#bar', [className('foo'), id('bar')]],
            [
                '[attr1="value1"][attr2^="value2"][attr3]',
                [
                    attribute('[attr1="value1"]', { name: 'attr1', operator: Exact, value: 'value1' }),
                    attribute('[attr2^="value2"]', { name: 'attr2', operator: Prefix, value: 'value2' }),
                    attribute('[attr3]', { name: 'attr3' }),
                ],
            ],
            [
                ':pseudo1(arg):pseudo2():pseudo3',
                [
                    pseudoClass(':pseudo1(arg)', 'pseudo1', 'arg'),
                    pseudoClass(':pseudo2()', 'pseudo2', ''),
                    pseudoClass(':pseudo3', 'pseudo3'),
                ],
            ],
            ['div:not([class])', [type('div'), pseudoClass(':not([class])', 'not', '[class]')]],
            [
                'a:not([href]):not([id])',
                [type('a'), pseudoClass(':not([href])', 'not', '[href]'), pseudoClass(':not([id])', 'not', '[id]')],
            ],
            [
                'span:has([data-value="test"])',
                [type('span'), pseudoClass(':has([data-value="test"])', 'has', '[data-value="test"]')],
            ],
            ['p:is([type="text"])', [type('p'), pseudoClass(':is([type="text"])', 'is', '[type="text"]')]],
            [
                'iframe[name]:not([class]):not([id]):not([src])[style="display:none"]',
                [
                    type('iframe'),
                    attribute('[name]', { name: 'name' }),
                    pseudoClass(':not([class])', 'not', '[class]'),
                    pseudoClass(':not([id])', 'not', '[id]'),
                    pseudoClass(':not([src])', 'not', '[src]'),
                    attribute('[style="display:none"]', { name: 'style', operator: Exact, value: 'display:none' }),
                ],
            ],
            [
                'div#id.class[attr~="value" i]:pseudo(arg)',
                [
                    type('div'),
                    id('id'),
                    className('class'),
                    attribute(
                        '[attr~="value" i]',
                        {
                            name: 'attr', operator: Includes, value: 'value', flag: CaseInsensitive,
                        },
                    ),
                    pseudoClass(':pseudo(arg)', 'pseudo', 'arg'),
                ],
            ],
        ])('splits %s into its simple selectors', (input, expected) => {
            expectSelectors(input, [expected]);
        });
    });

    describe('combinators', () => {
        test.each<[string, ExpectedSelector[]]>([
            ['div > span', [type('div'), combinator('>'), type('span')]],
            ['div span', [type('div'), combinator(' '), type('span')]],
            ['div + a', [type('div'), combinator('+'), type('a')]],
            ['div ~ h1', [type('div'), combinator('~'), type('h1')]],
            ['div > span + a ~ h1', [
                type('div'),
                combinator('>'),
                type('span'),
                combinator('+'),
                type('a'),
                combinator('~'),
                type('h1'),
            ]],
            ['.a > .b + .c ~ .d .e', [
                className('a'),
                combinator('>'),
                className('b'),
                combinator('+'),
                className('c'),
                combinator('~'),
                className('d'),
                combinator(' '),
                className('e'),
            ]],
            ['div + span', [type('div'), combinator('+'), type('span')]],
            ['div ~ span', [type('div'), combinator('~'), type('span')]],
        ])('parses the combinators of %s', (input, expected) => {
            expectSelectors(input, [expected]);
        });

        test.each([
            'div   >   span',
            'div   >    span',
        ])('does not treat whitespace around an explicit combinator as a descendant combinator: %s', (input) => {
            expectSelectors(input, [[type('div'), combinator('>'), type('span')]]);
        });
    });

    describe('comma-separated selectors', () => {
        test.each<[string, ExpectedSelector[][]]>([
            ['div, span', [[type('div')], [type('span')]]],
            ['div, .class, #id', [[type('div')], [className('class')], [id('id')]]],
            ['div span, .foo, :hover', [
                [type('div'), combinator(' '), type('span')],
                [className('foo')],
                [pseudoClass(':hover', 'hover')],
            ]],
            [
                'div, span[attr="value"]',
                [
                    [type('div')],
                    [type('span'), attribute('[attr="value"]', { name: 'attr', operator: Exact, value: 'value' })],
                ],
            ],
            [
                'div > span, .class + #id',
                [[type('div'), combinator('>'), type('span')], [className('class'), combinator('+'), id('id')]],
            ],
        ])('splits %s at commas', (input, expected) => {
            expectSelectors(input, expected);
        });

        test('locates every complex selector without the separators', () => {
            const { children } = parseSelectorFragment('div, span', true);

            expect(children.map(({ start, end }) => [start, end])).toEqual([[0, 3], [5, 9]]);
        });
    });

    describe('pseudo-class arguments', () => {
        test.each<[string, string, string]>([
            [':not(div, span)', 'not', 'div, span'],
            [':not([class])', 'not', '[class]'],
            [':pseudo(  arg with spaces  )', 'pseudo', 'arg with spaces'],
            [':has(> div)', 'has', '> div'],
            [':is(:hover, :focus)', 'is', ':hover, :focus'],
            [':not(:is(:hover))', 'not', ':is(:hover)'],
            [':custom-pseudo(arg)', 'custom-pseudo', 'arg'],
        ])('keeps the balanced and trimmed argument of %s', (input, name, argument) => {
            expectSelectors(input, [[pseudoClass(input, name, argument)]]);
        });

        test('skips brackets inside a string while balancing', () => {
            expectSelectors('div:not([attr="value with [brackets]"])', [[
                type('div'),
                pseudoClass(
                    ':not([attr="value with [brackets]"])',
                    'not',
                    '[attr="value with [brackets]"]',
                ),
            ]]);
        });
    });

    describe('Extended CSS text pseudo-classes', () => {
        test.each<[string, string, string]>([
            [':contains(some text)', 'contains', 'some text'],
            [':contains(text with (nested) parens)', 'contains', 'text with (nested) parens'],
            [String.raw`:contains(text \( escaped \))`, 'contains', String.raw`text \( escaped \)`],
            [':contains(a(b(c(d))))', 'contains', 'a(b(c(d)))'],
            [':contains(/regex(pattern)/)', 'contains', '/regex(pattern)/'],
            [":contains('quoted arg')", 'contains', "'quoted arg'"],
            [':contains("double quoted")', 'contains', '"double quoted"'],
            [':contains()', 'contains', ''],
            [':contains(   )', 'contains', '   '],
            [':has-text(/regex(pattern)/)', 'has-text', '/regex(pattern)/'],
            [':-abp-contains(something)', '-abp-contains', 'something'],
            [':has-text(  trimmed  )', 'has-text', '  trimmed  '],
        ])('keeps the raw argument of %s', (input, name, argument) => {
            expectSelectors(input, [[pseudoClass(input, name, argument)]]);
        });
    });

    describe('Extended CSS matching pseudo-classes', () => {
        test.each<[string, string, string]>([
            [
                String.raw`:matches-css(background-image: /^url\("data:image\/gif;base64.+/)`,
                'matches-css',
                String.raw`background-image: /^url\("data:image\/gif;base64.+/`,
            ],
            [':matches-css(width:720px)', 'matches-css', 'width:720px'],
            [':matches-css(background-image:url(data:*))', 'matches-css', 'background-image:url(data:*)'],
            [':matches-css-before(content:*)', 'matches-css-before', 'content:*'],
            [':matches-css-after(content:*)', 'matches-css-after', 'content:*'],
            [':matches-property(value)', 'matches-property', 'value'],
            [':matches-attr(value)', 'matches-attr', 'value'],
        ])('keeps the argument of %s', (input, name, argument) => {
            expectSelectors(input, [[pseudoClass(input, name, argument)]]);
        });
    });

    describe('Extended CSS :xpath()', () => {
        test.each<[string, string]>([
            [':xpath(//div)', '//div'],
            [':xpath(//div[@class="foo(bar)"])', '//div[@class="foo(bar)"]'],
            [":xpath(//div[@class='foo(bar)'])", "//div[@class='foo(bar)']"],
            [':xpath(//*[contains(text(),"()(cc")])', '//*[contains(text(),"()(cc")]'],
            [":xpath('//div')", "'//div'"],
            [':xpath(  //div  )', '//div'],
        ])('ignores parentheses inside XPath strings and trims the argument: %s', (input, argument) => {
            expectSelectors(input, [[pseudoClass(input, 'xpath', argument)]]);
        });
    });

    describe('Extended CSS pseudo-classes inside longer selectors', () => {
        test.each<[string, ExpectedSelector[]]>([
            ['div:contains(text) > p', [
                type('div'),
                pseudoClass(':contains(text)', 'contains', 'text'),
                combinator('>'),
                type('p'),
            ]],
            [':has-text(foo):matches-css(width:100px)', [
                pseudoClass(':has-text(foo)', 'has-text', 'foo'),
                pseudoClass(':matches-css(width:100px)', 'matches-css', 'width:100px'),
            ]],
        ])('parses %s', (input, expected) => {
            expectSelectors(input, [expected]);
        });
    });

    describe('AdGuard "" escaping in attribute values', () => {
        // The parsed value is unescaped, but its range covers the raw text.
        test.each<[string, ExpectedAttribute]>([
            ['[attr="value with "" quotes"]', {
                name: 'attr', operator: Exact, value: 'value with " quotes', rawValue: 'value with "" quotes',
            }],
            ['[attr=""" value with quotes"]', {
                name: 'attr', operator: Exact, value: '" value with quotes', rawValue: '"" value with quotes',
            }],
            ['[attr="value with quotes """]', {
                name: 'attr', operator: Exact, value: 'value with quotes "', rawValue: 'value with quotes ""',
            }],
            ['[attr="[attr=""test""]"]', {
                name: 'attr', operator: Exact, value: '[attr="test"]', rawValue: '[attr=""test""]',
            }],
            ["[attr='value with \"\" quotes']", {
                name: 'attr', operator: Exact, value: 'value with "" quotes', quoteType: QuoteType.Single,
            }],
            ['[attr="normal value"]', { name: 'attr', operator: Exact, value: 'normal value' }],
        ])('parses %s when the escape is enabled', (input, expected) => {
            expectSelectors(input, [[attribute(input, expected)]], true);
        });
    });

    describe('syntax errors', () => {
        test.each<[string, string, string, number, number]>([
            ['an empty source', '', 'Empty selector', 0, 0],
            ['a whitespace-only source', '   ', 'Empty selector', 0, 3],
            ['a leading child combinator', '>div', 'Combinator at the start of a selector', 0, 1],
            ['a leading next-sibling combinator', '+div', 'Combinator at the start of a selector', 0, 1],
            ['a leading subsequent-sibling combinator', '~div', 'Combinator at the start of a selector', 0, 1],
            ['a trailing combinator', 'div >', 'Trailing combinator at the end of selector', 4, 5],
            ['consecutive combinators', 'div > + span', 'Consecutive combinators in selector', 6, 7],
            ['an empty selector before a comma', ',div', 'Empty selector in selector list', 0, 1],
            ['an empty selector after a comma', 'div,', 'Empty selector after comma in selector list', 4, 4],
            ['an empty selector between commas', 'div,,span', 'Empty selector in selector list', 4, 5],
            ['an unterminated attribute selector', '[attr="value"', 'Missing ] in attribute selector', 0, 1],
            ['an unterminated argument', ':not(div', 'Missing ) in pseudo-class functional argument', 4, 5],
            ['an invalid attribute operator', '[attr?=val]', 'Invalid attribute selector operator', 5, 6],
            [
                'a word as an attribute flag',
                '[attr=value foo]',
                "Invalid attribute selector flag 'foo': expected i, I, s, or S",
                12,
                15,
            ],
            [
                'a two-letter attribute flag',
                '[attr=value is]',
                "Invalid attribute selector flag 'is': expected i, I, s, or S",
                12,
                14,
            ],
            ['a digit as an attribute flag', '[attr=value 1]', 'Expected ] or case flag after attribute value', 12, 13],
            [
                'an unknown attribute flag',
                '[attr=value x]',
                "Invalid attribute selector flag 'x': expected i, I, s, or S",
                12,
                13,
            ],
            ['a pseudo-element', '::before', 'Pseudo-element selectors (::) are not supported', 0, 2],
            [
                'a second type selector in a compound',
                'div*',
                'Type selector is already set for the compound selector',
                3,
                4,
            ],
            [
                'an unclosed :contains() argument',
                ':contains(unclosed',
                'Missing ) in pseudo-class functional argument',
                9,
                10,
            ],
            [
                'an unclosed :xpath() argument',
                ':xpath(//div[@class="foo(bar)"]',
                'Missing ) in pseudo-class functional argument',
                6,
                7,
            ],
            [
                'the AdGuard "" escape when it is disabled',
                '[attr="value with "" quotes"]',
                'Expected ] or case flag after attribute value',
                19,
                20,
            ],
            [
                'a type selector after an attribute',
                'div[attr="value"]span',
                'Type selector is already set for the compound selector',
                17,
                21,
            ],
            [
                'a type selector that is not first',
                '[attr="value"]div',
                'Type selector must be first in the compound selector',
                14,
                17,
            ],
            ['a quoted attribute name', '["attr"="value"]', 'Expected attribute name identifier', 1, 2],
            [
                'an attribute name that starts with a digit',
                '[1attr="value"]',
                'Expected attribute name identifier',
                1,
                2,
            ],
            [
                'an invalid character in an attribute name',
                '[at@tr="value"]',
                'Invalid attribute selector operator',
                3,
                4,
            ],
            ['an empty attribute selector', '[]', 'Expected attribute name identifier', 1, 2],
            ['an unclosed attribute string', '[attr="value]', 'Missing ] in attribute selector', 0, 1],
            ['a missing attribute operator', '[attr "value"]', 'Invalid attribute selector operator', 6, 7],
            ['the unknown != operator', '[attr!="value"]', 'Invalid attribute selector operator', 5, 6],
            ['an operator without an equals sign', '[attr~!"value"]', 'Invalid attribute selector operator', 5, 6],
            ['a missing attribute value', '[attr=]', 'Expected attribute selector value after operator', 6, 7],
            ['a quoted attribute flag', '[attr="value" "i"]', 'Expected ] or case flag after attribute value', 14, 15],
            ['an empty pseudo-class', ':', 'Empty pseudo-class: expected name after :', 0, 1],
            ['a quoted pseudo-class name', ':"pseudo"', 'Empty pseudo-class: expected identifier after :', 1, 2],
            ['an unclosed empty argument', ':pseudo(', 'Missing ) in pseudo-class functional argument', 7, 8],
            ['an unclosed argument', ':pseudo(arg', 'Missing ) in pseudo-class functional argument', 7, 8],
            ['a quoted class name', '."class"', 'Invalid class selector: expected identifier after .', 1, 2],
            ['a trailing combinator without whitespace', 'div+', 'Trailing combinator at the end of selector', 3, 4],
            ['an unknown symbol', 'div $ span', "Unexpected token in selector: '$'", 4, 5],
            ['whitespace between commas', 'div, ,span', 'Empty selector in selector list', 5, 6],
            ['a media query', '@media screen and (max-width: 600px)', "Unexpected token in selector: '@'", 0, 1],
            [
                'an unescaped double quote',
                '[attr="value with " quotes"]',
                "Invalid attribute selector flag 'quotes': expected i, I, s, or S",
                20,
                26,
            ],
            [
                'an unescaped single quote',
                "[attr='value with ' quotes']",
                "Invalid attribute selector flag 'quotes': expected i, I, s, or S",
                20,
                26,
            ],
        ])('rejects %s: "%s"', (_, input, message, start, end) => {
            expect(() => parseSelectorFragment(input)).toThrow(AdblockSyntaxError);
            expect(() => parseSelectorFragment(input)).toThrow(expect.objectContaining({ message, start, end }));
        });
    });
});
