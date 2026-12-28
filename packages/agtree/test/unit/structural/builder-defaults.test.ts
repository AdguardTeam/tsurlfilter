import { describe, expect, it } from 'vitest';

import { CssInjectionAstBuilder } from '../../../src/ast-builder/cosmetic/css-injection';
import { JsInjectionAstBuilder } from '../../../src/ast-builder/cosmetic/js-injection';
import { ScriptletInjectionAstBuilder } from '../../../src/ast-builder/cosmetic/scriptlet-injection';
import { NetworkRuleAstBuilder } from '../../../src/ast-builder/network/network-rule';
import { ProductCode } from '../../../src/compatibility-tables/platform';
import { CosmeticRuleType, NetworkRuleType } from '../../../src/nodes';
import { RuleClassifier } from '../../../src/structural/classifier';
import { createParserContext, initParserContext } from '../../../src/structural/context';
import { parseCommonCosmeticHeader } from '../../../src/structural/cosmetic/cosmetic-common';
import { StructuralRuleParser } from '../../../src/structural/rule';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);
const ctx = createParserContext();

/**
 * Tokenizes a rule into the shared context.
 *
 * @param source Rule text.
 */
function load(source: string): void {
    tokenizer.setSource(source);
    initParserContext(ctx, source, tokenizer);
}

/**
 * Writes the record of one rule to the shared context.
 *
 * @param source Rule text.
 */
function parse(source: string): void {
    load(source);
    StructuralRuleParser.parse(ctx, 0, ctx.tokenCount, 0);
}

describe('rule builder default options', () => {
    it('builds a network rule without locations', () => {
        const source = '@@||example.org^$~third-party';
        parse(source);

        const rule = NetworkRuleAstBuilder.parse(source, ctx.data);
        expect(rule).toMatchObject({
            type: NetworkRuleType.NetworkRule,
            exception: true,
            pattern: { value: '||example.org^' },
            modifiers: { children: [{ name: { value: 'third-party' }, exception: true }] },
        });
        expect(rule).not.toHaveProperty('start');
    });

    it('builds a CSS injection rule without locations', () => {
        const source = 'example.com#$#body { padding: 0; }';
        parse(source);

        const rule = CssInjectionAstBuilder.parse(source, ctx.data, 0, ctx.maxMods, ctx.maxDomains);
        expect(rule).toMatchObject({
            type: CosmeticRuleType.CssInjectionRule,
            body: { selectorList: { value: 'body' }, declarationList: { value: 'padding: 0;' } },
        });
        expect(rule).not.toHaveProperty('start');
    });

    it('builds a JS injection rule without locations', () => {
        const source = 'example.com#%#var a = 1;';
        parse(source);

        const rule = JsInjectionAstBuilder.parse(source, ctx.data, 0, ctx.maxMods);
        expect(rule).toMatchObject({ type: CosmeticRuleType.JsInjectionRule, body: { value: 'var a = 1;' } });
        expect(rule).not.toHaveProperty('start');
    });

    it('builds a scriptlet rule without locations', () => {
        const source = "example.com#%#//scriptlet('foo', 'bar')";
        parse(source);

        const rule = ScriptletInjectionAstBuilder.parse(
            source,
            ctx.data,
            0,
            ctx.maxMods,
            ctx.maxDomains,
            ProductCode.Adg,
        );
        expect(rule.type).toBe(CosmeticRuleType.ScriptletInjectionRule);
        expect(rule).not.toHaveProperty('start');
    });

    it('reads a cosmetic header over the whole token range', () => {
        load('example.com#$#body { padding: 0; }');
        const classified = RuleClassifier.classify(ctx, 0, ctx.tokenCount);

        expect(() => parseCommonCosmeticHeader(ctx, classified, 'CSS injection')).not.toThrow();

        load('example.com#$#');
        const empty = RuleClassifier.classify(ctx, 0, ctx.tokenCount);
        expect(() => parseCommonCosmeticHeader(ctx, empty, 'CSS injection')).toThrow();
    });
});
