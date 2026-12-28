import { describe, expect, it } from 'vitest';

import { RuleKind } from '../../../src/structural/classifier';
import { createParserContext, initParserContext } from '../../../src/structural/context';
import { NR_PATTERN_END_OFFSET, NR_PATTERN_START_OFFSET } from '../../../src/structural/network/constants';
import { StructuralRuleParser } from '../../../src/structural/rule';
import { poison } from '../../../src/testing';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);
const ctx = createParserContext();

/**
 * Runs the structural parser over a poisoned buffer.
 *
 * @param source Rule text.
 * @param options Structural parser options.
 *
 * @returns Classified rule kind.
 */
function classify(source: string, options: Parameters<typeof StructuralRuleParser.parse>[4]): RuleKind {
    tokenizer.setSource(source);
    initParserContext(ctx, source, tokenizer);
    poison(ctx.data);
    return StructuralRuleParser.parse(ctx, 0, ctx.tokenCount, 0, options);
}

describe('ignored rules', () => {
    it.each([
        ['||example.com^', { ignoreNetwork: true }, RuleKind.Network],
        ['! comment', { ignoreNetwork: true }, RuleKind.Comment],
        ['example.com##.ad', { ignoreNetwork: true }, RuleKind.Cosmetic],
        ['example.com##.ad', { ignoreCosmetic: true }, RuleKind.Cosmetic],
        ['! comment', { ignoreCosmetic: true }, RuleKind.Comment],
        ['||example.com^', { ignoreCosmetic: true }, RuleKind.Network],
        ['||example.com^', undefined, RuleKind.Network],
    ])('classifies %s with %j', (source, options, kind) => {
        expect(classify(source, options)).toBe(kind);
    });

    it.each([
        ['||example.com^', { ignoreNetwork: true }],
        ['example.com##.ad', { ignoreCosmetic: true }],
        ['127.0.0.1 example.com # ##.ad', { ignoreNetwork: true, parseHostRules: true }],
    ])('clears only the flags slot of the skipped rule %s', (source, options) => {
        classify(source, options);

        expect(ctx.data[0]).toBe(0);
        expect(ctx.data[1]).toBe(0x5a);
    });

    it('writes the record of a host rule without its comment', () => {
        expect(classify('127.0.0.1 example.com # ##.ad', { parseHostRules: true })).toBe(RuleKind.Network);

        expect(ctx.data[NR_PATTERN_START_OFFSET]).toBe(0);
        expect(ctx.data[NR_PATTERN_END_OFFSET]).toBe('127.0.0.1 example.com '.length);
    });
});
