/**
 * @file Tests for `RuleParserPipeline.parseRange()`.
 *
 * Validates that parseRange correctly threads the caller's `ctx` through the
 * cosmetic dispatch, that `ruleStart`/`ruleEnd` are applied to the result, and
 * that a non-zero `dataOffset` works for network rules and is rejected for
 * cosmetic rules (their parsers write at fixed offsets).
 */

import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { NodeType } from '../../../src/nodes';
import { createParserContext, initParserContext } from '../../../src/structural/context';
import { poison } from '../../../src/testing';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';
import { SYNTAX_ADG, SYNTAX_UBO } from '../../../src/vocabulary/syntax-flags';

const TOKEN_CAPACITY = 1024;
const pipeline = new RuleParserPipeline();

/**
 * Helper: tokenize `source`, find the token range for `ruleText` within it,
 * then call `parseRange` at a given `dataOffset`.
 *
 * @param source Full source string (may contain a prefix before the rule).
 * @param ruleStart Character offset where the rule starts in `source`.
 * @param ruleEnd Character offset where the rule ends in `source`.
 * @param dataOffset Offset within ctx.data to use.
 *
 * @returns The parsed AST node.
 */
function parseSubRange(
    source: string,
    ruleStart: number,
    ruleEnd: number,
    dataOffset: number,
) {
    const tokenizer = new Tokenizer(TOKEN_CAPACITY);
    tokenizer.setSource(source);

    const ctx = createParserContext(TOKEN_CAPACITY, 64);
    initParserContext(ctx, source, tokenizer);

    // Find token indices covering [ruleStart, ruleEnd)
    let startTi = 0;
    while (startTi < ctx.tokenCount && ctx.ends[startTi] <= ruleStart) {
        startTi += 1;
    }

    let endTi = startTi;
    while (endTi < ctx.tokenCount && ctx.ends[endTi] <= ruleEnd) {
        endTi += 1;
    }
    // endTi should point past the last token of the rule
    if (endTi < ctx.tokenCount && ctx.ends[endTi] <= ruleEnd) {
        endTi += 1;
    }

    return pipeline.parseRange(ctx, startTi, endTi, dataOffset, { isLocIncluded: true });
}

describe('RuleParserPipeline.parseRange — cosmetic rules', () => {
    test('element hiding rule via parseRange', () => {
        // The rule is the whole source (simplest case, dataOffset=0)
        const source = 'example.com##.ads';
        const result = parseSubRange(source, 0, source.length, 0);

        expect(result.type).toBe('ElementHidingRule');
        expect(result.start).toBe(0);
        expect(result.end).toBe(source.length);

        if (result.type === 'ElementHidingRule') {
            expect(result.exception).toBe(false);
            expect(result.body.selectorList.value).toBe('.ads');
        }
    });

    test('element hiding exception via parseRange', () => {
        const source = 'example.com#@#.ads';
        const result = parseSubRange(source, 0, source.length, 0);

        expect(result.type).toBe('ElementHidingRule');

        if (result.type === 'ElementHidingRule') {
            expect(result.exception).toBe(true);
            expect(result.body.selectorList.value).toBe('.ads');
        }
    });

    test('ADG scriptlet injection via parseRange', () => {
        const source = "example.com#%#//scriptlet('abort-on-property-read', 'ads')";
        const result = parseSubRange(source, 0, source.length, 0);

        expect(result.type).toBe('ScriptletInjectionRule');
        expect(result.start).toBe(0);
        expect(result.end).toBe(source.length);

        if (result.type === 'ScriptletInjectionRule') {
            expect(result.exception).toBe(false);
            expect(result.syntax).toBe(SYNTAX_ADG);
        }
    });

    test('uBO scriptlet injection via parseRange', () => {
        const source = 'example.com##+js(set, ads, true)';
        const result = parseSubRange(source, 0, source.length, 0);

        expect(result.type).toBe('ScriptletInjectionRule');
        expect(result.start).toBe(0);
        expect(result.end).toBe(source.length);

        if (result.type === 'ScriptletInjectionRule') {
            expect(result.exception).toBe(false);
            expect(result.syntax).toBe(SYNTAX_UBO);
        }
    });

    test('ADG JS injection via parseRange', () => {
        const source = 'example.com#%#var a = 1;';
        const result = parseSubRange(source, 0, source.length, 0);

        expect(result.type).toBe('JsInjectionRule');
        expect(result.start).toBe(0);
        expect(result.end).toBe(source.length);
    });

    test('uBO modifier detection does not read past the range end', () => {
        // The string in the :style() value is unterminated within the rule.
        // A scan bounded by `ctx.tokenCount` instead of `endTi` would treat
        // the trailing line break as a bad-string terminator, skip the rest
        // of the body and lose the :style() part.
        const source = "example.com##div:style(content:'x)\n";
        const result = parseSubRange(source, 0, source.trimEnd().length, 0);

        expect(result.type).toBe('CssInjectionRule');

        if (result.type === 'CssInjectionRule') {
            expect(result.body.selectorList).toMatchObject({ type: 'Raw', value: 'div' });
            expect(result.body.declarationList).toMatchObject({ type: 'Raw', value: "content:'x" });
        }
    });

    test('parseRange produces correct result with parse() as baseline', () => {
        // Compare parseRange output against parse() output for multiple rules
        const rules = [
            'example.com##.ads',
            'example.com#@#.banner',
            "example.com#%#//scriptlet('abort-on-property-read', 'ads')",
            'example.com##+js(set, ads, true)',
            'example.com#%#var a = 1;',
        ];

        for (const rule of rules) {
            const expected = pipeline.parse(rule, { isLocIncluded: true });

            const tokenizer = new Tokenizer(TOKEN_CAPACITY);
            tokenizer.setSource(rule);

            const ctx = createParserContext(TOKEN_CAPACITY, 64);
            initParserContext(ctx, rule, tokenizer);

            const rangeResult = pipeline.parseRange(ctx, 0, ctx.tokenCount, 0, { isLocIncluded: true });

            expect(rangeResult).toEqual(expected);
        }
    });

    test('rejects a non-zero dataOffset for cosmetic rules', () => {
        expect(() => parseSubRange('example.com##.ads', 0, 'example.com##.ads'.length, 64))
            .toThrow(/Non-zero dataOffset is not supported for cosmetic rules/);
    });
});

describe('RuleParserPipeline.parseRange — network rules', () => {
    test.each([
        [0, 2],
        [2, 4],
        [6, 16],
    ])('gives a raw rule without text for an ignored empty range: token %i, offset %i', (ti, offset) => {
        const source = '  ||example.com^';
        const tokenizer = new Tokenizer(TOKEN_CAPACITY);
        tokenizer.tokenizeRange(source, 2, source.length, true);
        const ctx = createParserContext(TOKEN_CAPACITY, 64);
        initParserContext(ctx, source, tokenizer, 2);

        expect(ctx.tokenCount).toBe(6);
        expect(new RuleParserPipeline().parseRange(ctx, ti, ti, 0, {
            ignoreNetwork: true, isLocIncluded: true,
        })).toMatchObject({
            type: NodeType.RawRule, raw: '', start: offset, end: offset,
        });
    });

    test.each([
        '||example.com^',
        '@@||example.com^$script,domain=a.com',
        '/ads$/$script',
    ])('writes the record of %s only after a dataOffset', (rule) => {
        const tokenizer = new Tokenizer(TOKEN_CAPACITY);
        tokenizer.setSource(rule);
        const ctx = createParserContext(TOKEN_CAPACITY, 64);
        initParserContext(ctx, rule, tokenizer);
        poison(ctx.data);
        const before = ctx.data.slice(0, 64);

        expect(new RuleParserPipeline().parseRange(ctx, 0, ctx.tokenCount, 64))
            .toEqual(new RuleParserPipeline().parse(rule));
        expect(ctx.data.slice(0, 64)).toEqual(before);
    });
});
