import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { REGION_MODIFIERS } from '../../../src/errors/capacity-overflow-error';
import { createParserContext, initParserContext, resetCtxData } from '../../../src/parser/context';
import { ruleParserTestAccess } from '../../../src/testing';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

describe('parser context release', () => {
    it('drops the source and overflow state on a context reset', () => {
        const tokenizer = new Tokenizer(16);
        const ctx = createParserContext(16);

        tokenizer.setSource('||example.com^', 0);
        initParserContext(ctx, '||example.com^', tokenizer, 3);
        ctx.overflowRegion = REGION_MODIFIERS;

        resetCtxData(ctx, ctx.maxMods, ctx.maxDomains, ctx.maxScriptletBody);

        expect(ctx.source).toBe('');
        expect(ctx.sourceStart).toBe(0);
        expect(ctx.overflowRegion).toBeUndefined();
        expect(ctx.tokenCount).toBe(0);
    });

    it('drops the last rule and the grown token buffers on a parser reset', () => {
        const parser = new RuleParserPipeline();
        const bigRule = `||example.com^$domain=${Array.from({ length: 5000 }, (_, i) => `d${i}.com`).join('|')}`;

        parser.parse(bigRule);
        parser.reset();

        const ctx = ruleParserTestAccess.getContext(parser);
        expect(ctx.source).toBe('');
        // The context must release the grown buffers together with the tokenizer.
        expect(ctx.types.length).toBeLessThan(5000);
    });

    it('releases the marks of a long modifier list only if they are larger than the default', () => {
        const parser = new RuleParserPipeline();
        const ctx = ruleParserTestAccess.getContext(parser);
        const createRule = (count: number) => `[$app=${'a|'.repeat(count)}a]##.ad`;

        parser.parse(createRule(100));
        const { listEnds } = ctx;
        parser.reset();
        expect(ctx.listEnds).toBe(listEnds);

        parser.parse(createRule(5000));
        expect(ctx.listEnds.length).toBeGreaterThan(5000);
        parser.reset();
        expect(ctx.listEnds.length).toBeLessThan(5000);
        expect(parser.parse(createRule(100))).toEqual(new RuleParserPipeline().parse(createRule(100)));
    });
});
