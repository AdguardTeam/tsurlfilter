import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import {
    AdgScriptletInjectionBodyGenerator,
} from '../../../src/generator/cosmetic/scriptlet-body/adg-scriptlet-injection-body-generator';
import {
    UboScriptletInjectionBodyGenerator,
} from '../../../src/generator/cosmetic/scriptlet-body/ubo-scriptlet-injection-body-generator';
import { CosmeticRuleType, NodeType, type ScriptletInjectionRuleBody } from '../../../src/nodes';
import { CosmeticRuleDataReader } from '../../../src/parser';
import { QuoteType } from '../../../src/shared/quotes';

/**
 * Creates a scriptlet rule body.
 *
 * @param calls Arguments of each scriptlet call.
 *
 * @returns Rule body.
 */
const body = (...calls: string[][]): ScriptletInjectionRuleBody => ({
    type: NodeType.ScriptletInjectionRuleBody,
    children: calls.map((values) => ({
        type: NodeType.ParameterList,
        children: values.map((value) => ({ type: NodeType.Parameter, value, quoteType: QuoteType.Single })),
    })),
    trailingSemicolon: false,
});

describe.each([
    ['ADG', AdgScriptletInjectionBodyGenerator, '//scriptlet'],
    ['uBO', UboScriptletInjectionBodyGenerator, '+js'],
])('scriptlet body generator of %s', (syntax, generator, mask) => {
    it('generates the call with its arguments', () => {
        expect(generator.generate(body(['log', 'a']))).toBe(`${mask}('log', 'a')`);
    });

    it('generates an empty call', () => {
        expect(generator.generate(body())).toBe(`${mask}()`);
        expect(generator.generate(body([]))).toBe(`${mask}()`);
    });

    it('rejects two calls in one rule', () => {
        expect(() => generator.generate(body(['log'], ['log']))).toThrow(
            new Error(`${syntax} syntax does not support multiple scriptlet calls in one rule`),
        );
    });
});

describe('generateFromRawParams', () => {
    it.each([
        ["#%#//scriptlet('log')", "//scriptlet('log')"],
        ["#%#//scriptlet('set-constant','a',  'b')", "//scriptlet('set-constant', 'a', 'b')"],
        [String.raw`#%#//scriptlet("log", "it's", "\"")`, String.raw`//scriptlet("log", "it's", "\"")`],
        ["#%#//scriptlet('log', '', 'a')", "//scriptlet('log', '', 'a')"],
        [String.raw`#%#//scriptlet('log', 'a\\')`, String.raw`//scriptlet('log', 'a\\')`],
        ['#@%#//scriptlet()', '//scriptlet()'],
    ])('generates the body of %s like its node', (text, expected) => {
        const parser = new RuleParserPipeline();
        const rule = parser.parse(text);
        if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
            throw new Error('Not a scriptlet rule');
        }
        const params = new CosmeticRuleDataReader(parser.parseStructural(text).ctx).getScriptletParams();

        expect(AdgScriptletInjectionBodyGenerator.generate(rule.body)).toBe(expected);
        expect(AdgScriptletInjectionBodyGenerator.generateFromRawParams(params)).toBe(expected);
    });
});
