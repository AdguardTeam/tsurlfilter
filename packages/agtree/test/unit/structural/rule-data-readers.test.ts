import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import type { ParseOptions } from '../../../src/options/parse-options';
import * as parserApi from '../../../src/parser';
import {
    CosmeticRuleDataReader,
    CosmeticRuleSeparatorKind,
} from '../../../src/parser/cosmetic/cosmetic-rule-data-reader';
import { NetworkRuleDataReader } from '../../../src/parser/network/network-rule-data-reader';
import { RuleKind } from '../../../src/structural/classifier';
import { CTX_STATUS_OK } from '../../../src/structural/context';

const pipeline = new RuleParserPipeline();

describe('CosmeticRuleDataReader', () => {
    /**
     * Creates a reader for the records of a cosmetic rule.
     *
     * @param rule Rule text.
     *
     * @returns Reader.
     */
    const createReader = (rule: string): CosmeticRuleDataReader => {
        const { kind, ctx } = pipeline.parseStructural(rule);
        expect(kind).toBe(RuleKind.Cosmetic);
        return new CosmeticRuleDataReader(ctx, 0);
    };

    test('reads a rule without domains and modifiers', () => {
        const reader = createReader('##.banner');

        expect(reader.exception).toBe(false);
        expect(reader.hasModifiers).toBe(false);
        expect(reader.separatorKind).toBe(CosmeticRuleSeparatorKind.ElementHiding);
        expect(reader.getBody()).toBe('.banner');
        expect(reader.domainCount).toBe(0);
        expect(reader.getDomains()).toEqual([]);
    });

    test('reads included and excluded domains', () => {
        const reader = createReader('example.org,~sub.example.org##banner');

        expect(reader.getBody()).toBe('banner');
        expect(reader.getDomains()).toEqual([
            { value: 'example.org', exception: false },
            { value: 'sub.example.org', exception: true },
        ]);
    });

    test('reads the exception flag', () => {
        const reader = createReader('example.com#@#.ad');

        expect(reader.exception).toBe(true);
        expect(reader.getBody()).toBe('.ad');
    });

    test('reports an AdGuard modifier list', () => {
        expect(createReader('[$path=/foo]example.com##.ad').hasModifiers).toBe(true);
    });

    test('reads AdGuard scriptlet parameters with their quotes', () => {
        const reader = createReader("#%#//scriptlet('abp-abort-current-inline-script', 'a')");

        expect(reader.isScriptlet).toBe(true);
        expect(reader.getScriptletParams()).toEqual(["'abp-abort-current-inline-script'", "'a'"]);
    });

    test('reports the AdGuard JavaScript separator of a scriptlet', () => {
        expect(createReader("#%#//scriptlet('x')").separatorKind).toBe(CosmeticRuleSeparatorKind.AdgJs);
    });

    test('keeps empty uBO scriptlet arguments', () => {
        expect(createReader('example.org##+js(set-constant, , true)').getScriptletParams())
            .toEqual(['set-constant', '', 'true']);
    });
});

describe('NetworkRuleDataReader', () => {
    /**
     * Creates a reader for the records of a network rule.
     *
     * @param rule Rule text.
     *
     * @returns Reader.
     */
    const createReader = (rule: string): NetworkRuleDataReader => {
        const { kind, ctx } = pipeline.parseStructural(rule);
        expect(kind).toBe(RuleKind.Network);
        return new NetworkRuleDataReader(ctx, 0);
    };

    test('reads an exception rule without modifiers', () => {
        const reader = createReader('@@||example.org^');

        expect(reader.exception).toBe(true);
        expect(reader.getPattern()).toBe('||example.org^');
        expect(reader.modifierCount).toBe(0);
    });

    test('reads a regular expression pattern', () => {
        expect(createReader(String.raw`/ads?\./`).getPattern()).toBe(String.raw`/ads?\./`);
    });

    test('reads modifier names, values, and negation', () => {
        const reader = createReader('||a.com^$third-party,domain=x.com|~y.com,~script');

        expect(reader.modifierCount).toBe(3);
        expect([0, 1, 2].map((index) => [
            reader.getModifierName(index),
            reader.getModifierValue(index),
            reader.isModifierNegated(index),
        ])).toEqual([
            ['third-party', null, false],
            ['domain', 'x.com|~y.com', false],
            ['script', null, true],
        ]);
    });
});

describe('RuleParserPipeline.parseStructural()', () => {
    test.each<[string, RuleKind, boolean]>([
        ['||example.org^', RuleKind.Network, false],
        ['##.ad', RuleKind.Cosmetic, false],
        ['! comment', RuleKind.Comment, false],
        ['127.0.0.1 example.com', RuleKind.Network, true],
    ])('classifies %s', (rule, kind, isHostCandidate) => {
        expect(pipeline.parseStructural(rule)).toMatchObject({ kind, isHostCandidate });
    });

    test('returns the context that holds the rule', () => {
        const { ctx } = pipeline.parseStructural('||a.com^$third-party');

        expect(ctx.status).toBe(CTX_STATUS_OK);
        expect(ctx.source).toBe('||a.com^$third-party');
    });

    test.each([
        '||example.org^$third-party,domain=x.com|~y.com',
        'example.com##.ad',
        'example.com#@#.ad',
        "example.com#%#//scriptlet('set-constant', 'a', 'true')",
        '127.0.0.1 example.com',
    ])('lets parseFromCurrentCtx() build the same tree as parse(): %s', (rule) => {
        const { kind, ctx } = pipeline.parseStructural(rule);
        const fromContext = pipeline.parseFromCurrentCtx(rule, kind);

        expect(ctx.status).toBe(CTX_STATUS_OK);
        expect(fromContext).toEqual(pipeline.parse(rule));
    });

    test.each<ParseOptions>([
        { isLocIncluded: true },
        { parseCssSelectorList: true },
        { parseCssDeclarationList: true },
        { ignoreNetwork: true },
        { ignoreCosmetic: true },
    ])('needs %o only in parseFromCurrentCtx()', (options) => {
        const rules = ['||a.com^$script', '##.a:matches-path(/x) b', '##.a:style(top: 0)', '#$#.a { top: 0 }'];
        for (const rule of rules) {
            const { kind } = pipeline.parseStructural(rule);

            expect(pipeline.parseFromCurrentCtx(rule, kind, options), rule)
                .toEqual(new RuleParserPipeline().parse(rule, options));
        }
    });

    test.each([
        '$$div[a="b"]',
        '##^script:has-text(a)',
    ])('needs parseHtmlFilteringRuleBodies in both methods: %s', (rule) => {
        const withBody = { parseHtmlFilteringRuleBodies: true };
        const { kind } = pipeline.parseStructural(rule, withBody);

        expect(pipeline.parseFromCurrentCtx(rule, kind, withBody))
            .toEqual(new RuleParserPipeline().parse(rule, withBody));
        expect(pipeline.parseFromCurrentCtx(rule, kind)).toEqual(new RuleParserPipeline().parse(rule));
    });

    test.each([
        ['example.com#$#log a', { parseAbpSpecificRules: false }, 'ABP snippet rules are disabled'],
        ['example.com##+js(a)', { parseUboSpecificRules: false }, 'uBO scriptlet rules are disabled'],
    ])('uses the options of parseFromCurrentCtx() for %s', (rule, options, message) => {
        const { kind } = pipeline.parseStructural(rule);

        expect(() => pipeline.parseFromCurrentCtx(rule, kind, options)).toThrow(message);
    });
});

describe('parser entry point', () => {
    test('exports the structural readers', () => {
        expect(parserApi.NetworkRuleDataReader).toBe(NetworkRuleDataReader);
        expect(parserApi.CosmeticRuleDataReader).toBe(CosmeticRuleDataReader);
        expect(parserApi.isHostRuleCandidate).toBeTypeOf('function');
    });

    test('exports the deprecated compatibility parser', () => {
        // `@adguard/scriptlets` v2 imports both names from this entry point.
        // New code uses `@adguard/agtree/compat`.
        expect(parserApi.RuleParser).toBeTypeOf('function');
        expect(parserApi.defaultParserOptions).toBeTypeOf('object');
    });
});
