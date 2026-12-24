/**
 * @file Tests for parts of a rule with more tokens than the initial buffers hold.
 */

import { describe, expect, it } from 'vitest';

import { NodeType } from '../../../src/nodes';
import { CosmeticRuleSeparatorUtils } from '../../../src/utils/cosmetic-rule-separator';
import { fromAst } from '../../cases/_facts';
import { generateRule, parseAst } from '../../helpers/parse';

describe('rules with more than 1,024 tokens', () => {
    it('keeps every hint parameter', () => {
        const names = Array.from({ length: 30 }, (_, index) => `${'ext_'.repeat(40)}${index}`);
        const rule = `!+ NOT_PLATFORM(${names.join(', ')})`;
        expect(generateRule(parseAst(rule))).toBe(rule);
    });

    it.each([
        ['declaration value', 'example.com##.a:style(color: WORDS)'],
        ['attribute selector', 'example.com##[title="WORDS"]:style(color: red)'],
    ])('keeps and parses a long %s of a uBO CSS injection', (_, template) => {
        const words = Array.from({ length: 600 }, (__, index) => `v${index}`).join(' ');
        const rule = template.replace('WORDS', words);
        const ast = parseAst(rule, { bodies: { selectors: true, declarations: true } });

        expect(generateRule(parseAst(rule))).toBe(rule);
        expect(generateRule(ast)).toBe(rule);
        // A body that is kept as raw text would hide a cut
        expect(ast).toMatchObject({
            body: {
                selectorList: { type: NodeType.SelectorList },
                declarationList: { type: NodeType.CssDeclarationList },
            },
        });
    });

    it('finds a separator after many domains', () => {
        const domains = Array.from({ length: 1500 }, (_, index) => `a${index}.example`).join(',');
        expect(CosmeticRuleSeparatorUtils.find(`${domains}##.ad`)?.start).toBe(domains.length);
        expect(fromAst(parseAst(`${domains}##.ad`)).domains).toHaveLength(1500);
    });
});
