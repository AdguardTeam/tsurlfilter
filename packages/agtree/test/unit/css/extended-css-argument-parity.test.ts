import {
    describe,
    expect,
    it,
    test,
} from 'vitest';

import { tokenizeExtended, TokenType } from '@adguard/css-tokenizer';

import { CosmeticRuleType, type CssInjectionRule } from '../../../src/nodes';
import { createAstParser, parseSelectorComponent } from '../../helpers/parse';

/**
 * Text after the pseudo-class. It parses only if the argument end is correct.
 */
const TAIL = '.tail';

/**
 * Pseudo-classes with a raw argument in `@adguard/css-tokenizer`.
 */
const NAMES = [
    '-abp-contains',
    'contains',
    'has-text',
    'matches-attr',
    'matches-css',
    'matches-css-after',
    'matches-css-before',
    'matches-property',
    'remove-attr',
    'remove-class',
    'xpath',
    'Contains',
    'HAS-TEXT',
    'XPath',
];

/**
 * Arguments that both packages must end at the same parenthesis.
 */
const ARGUMENTS = [
    'text',
    ' text ',
    'a(b)c',
    'a\\)b',
    'a[b',
    'a{b}',
    '"a)b"',
    "'a)b'",
    "'a' b",
    '/(a|b)/i',
    '/a\\)b/',
];

/**
 * Plain-text arguments with a quote or a character class. `:xpath()` uses
 * other rules for them.
 */
const TEXT_ARGUMENTS = [
    'say "x',
    "it's",
    "/it's/",
    '/[)]/',
];

/**
 * Finds the end of the first function with `@adguard/css-tokenizer`.
 *
 * @param source Selector source.
 *
 * @returns Offset after the closing parenthesis, or -1.
 */
function getReferenceEnd(source: string): number {
    let depth = 0;
    let result = -1;
    tokenizeExtended(source, (type, start, end) => {
        if (result >= 0) {
            return;
        }
        if (type === TokenType.Function || type === TokenType.OpenParenthesis) {
            depth += 1;
        } else if (type === TokenType.CloseParenthesis) {
            depth -= 1;
            if (depth === 0) {
                result = end;
            }
        }
    });
    return result;
}

const SELECTORS = NAMES.flatMap((name) => [
    ...ARGUMENTS,
    ...(name.toLowerCase() === 'xpath' ? [] : TEXT_ARGUMENTS),
].map((argument) => `:${name}(${argument})${TAIL}`));

describe('Extended CSS arguments', () => {
    it.each(SELECTORS)('ends the argument like css-tokenizer: %s', (source) => {
        const [compound] = parseSelectorComponent(source, true).children;
        const [pseudoClass] = compound.children;

        expect(getReferenceEnd(source)).toBe(source.length - TAIL.length);
        expect(pseudoClass.end).toBe(getReferenceEnd(source));
    });

    test.each([
        ["div:has-text(it's)", "color: red; content: 'x'"],
        ["div:Contains(it's)", "content: 'x'"],
        ["div:remove-attr(it's)", "content: 'x'"],
        ['div:has-text([)', 'color: red'],
        ['div:has-text(a]b)', 'color: red'],
        ['div:contains(a{b)', 'color: red'],
        ["div:contains(blockId: 'R-A)", 'color: red'],
        ["div:xpath(//a[text()='x)'])", 'color: red'],
    ])('finds the declaration block after %s', (selector, declarations) => {
        const block = `${selector} { ${declarations} }`;

        for (const rule of [`##${block}`, `#$#${block}`, `#$#@media screen { ${block} }`]) {
            const node = createAstParser().parse(rule) as CssInjectionRule;

            expect(node.type, rule).toBe(CosmeticRuleType.CssInjectionRule);
            expect(node.body.selectorList, rule).toMatchObject({ value: selector });
            expect(node.body.declarationList, rule).toMatchObject({ value: `${declarations}` });
        }
    });

    it.each([
        "div:has-text(it's {b})",
        'div:contains(a{b})',
    ])('keeps braces inside the argument in an element hiding rule: %s', (selector) => {
        expect(createAstParser().parse(`##${selector}`)?.type).toBe(CosmeticRuleType.ElementHidingRule);
    });
});
