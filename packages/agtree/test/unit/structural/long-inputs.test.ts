/**
 * @file Tests for parts of a rule with more tokens than the initial buffers hold.
 */

import { describe, expect, it } from 'vitest';

import { CosmeticRuleSeparatorUtils } from '../../../src/utils/cosmetic-rule-separator';
import { fromAst } from '../../cases/_facts';
import { generateRule, parseAst } from '../../helpers/parse';

describe('rules with more than 1,024 tokens', () => {
    it('keeps every hint parameter', () => {
        const names = Array.from({ length: 30 }, (_, index) => `${'ext_'.repeat(40)}${index}`);
        const rule = `!+ NOT_PLATFORM(${names.join(', ')})`;
        expect(generateRule(parseAst(rule))).toBe(rule);
    });

    it('keeps the whole selector and declaration list of a uBO CSS injection', () => {
        const selector = Array.from({ length: 700 }, (_, index) => `.a${index}`).join(' > ');
        const declarations = Array.from({ length: 700 }, (_, index) => `--a${index}: ${index}`).join('; ');
        const rule = `example.com##${selector}:style(${declarations})`;
        expect(generateRule(parseAst(rule))).toBe(rule);
        expect(generateRule(parseAst(rule, { bodies: { selectors: true, declarations: true } })))
            .toContain('--a699: 699');
    });

    it('finds a separator after many domains', () => {
        const domains = Array.from({ length: 1500 }, (_, index) => `a${index}.example`).join(',');
        expect(CosmeticRuleSeparatorUtils.find(`${domains}##.ad`)?.start).toBe(domains.length);
        expect(fromAst(parseAst(`${domains}##.ad`)).domains).toHaveLength(1500);
    });
});
