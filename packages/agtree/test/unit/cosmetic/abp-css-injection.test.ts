import { describe, expect, it } from 'vitest';

import { CosmeticRuleType, NodeType, ValueKind } from '../../../src/nodes';
import { SYNTAX_ABP } from '../../../src/utils/syntax-flags';
import { parseAst } from '../../helpers/parse';

describe('ABP CSS injection body', () => {
    it.each([
        ['##div[data-v="["] {color:red}', 'div[data-v="["]'],
        ['##div[data-v="]"] {color:red}', 'div[data-v="]"]'],
        ["##div[data-v='['] {color:red}", "div[data-v='[']"],
        ["##div[data-v=']'] {color:red}", "div[data-v=']']"],
        ['##div[data-v="a\\"[b"] {color:red}', 'div[data-v="a\\"[b"]'],
        ['##div[data-v="{"] {color:red}', 'div[data-v="{"]'],
        ["##div:has-text(It's) {color:red}", "div:has-text(It's)"],
        ['##div[data-v="x"] {color:red}', 'div[data-v="x"]'],
    ])('splits %s at the declaration block', (input, selector) => {
        expect(parseAst(input)).toMatchObject({
            type: CosmeticRuleType.CssInjectionRule,
            syntax: SYNTAX_ABP,
            separator: { value: '##' },
            body: {
                selectorList: { type: NodeType.Raw, value: selector, kind: ValueKind.CssSelector },
                declarationList: { type: NodeType.Raw, value: 'color:red', kind: ValueKind.CssDeclaration },
            },
        });
    });

    it.each([
        ['##div[data-v="{"]', 'div[data-v="{"]'],
        ['##div[data-v="{"] .ad', 'div[data-v="{"] .ad'],
    ])('keeps %s as an element hiding rule', (input, selector) => {
        expect(parseAst(input)).toMatchObject({
            type: CosmeticRuleType.ElementHidingRule,
            body: { selectorList: { type: NodeType.Raw, value: selector } },
        });
    });
});
