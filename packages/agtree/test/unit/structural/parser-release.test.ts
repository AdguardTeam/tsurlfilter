import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { FilterListScanner } from '../../../src/cursor/filter-list-scanner';
import { REGION_MODIFIERS } from '../../../src/errors/capacity-overflow-error';
import { createParserContext, initParserContext, resetCtxData } from '../../../src/structural/context';
import { filterListScannerTestAccess, ruleParserTestAccess } from '../../../src/testing';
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

    it.each([
        ['parser', () => {
            const parser = new RuleParserPipeline();
            return {
                ctx: ruleParserTestAccess.getContext(parser),
                tokenizer: ruleParserTestAccess.getTokenizer(parser),
                read: (rule: string) => parser.parse(rule),
                reset: () => parser.reset(),
            };
        }],
        ['scanner', () => {
            const scanner = new FilterListScanner();
            return {
                ctx: filterListScannerTestAccess.getContext(scanner),
                tokenizer: filterListScannerTestAccess.getTokenizer(scanner),
                read: (rule: string) => scanner.scan(rule, () => {}, () => {}),
                reset: () => scanner.reset(),
            };
        }],
    ])('shares the token arrays in a new %s and releases the grown buffers on a reset', (_, create) => {
        const {
            ctx,
            tokenizer,
            read,
            reset,
        } = create();
        const expectSameArrays = () => {
            expect(ctx.types).toBe(tokenizer.types);
            expect(ctx.ends).toBe(tokenizer.ends);
        };
        const getCapacity = () => [ctx.data.length, ctx.maxMods, ctx.maxDomains, ctx.maxScriptletBody];
        const capacity = getCapacity();
        expectSameArrays();

        read(`${Array.from({ length: 5000 }, (__, i) => `d${i}.com`).join(',')}##.ad`);
        expectSameArrays();
        expect(ctx.types.length).toBeGreaterThan(5000);
        expect(ctx.maxDomains).toBeGreaterThanOrEqual(5000);

        reset();
        expectSameArrays();
        expect(ctx.types.length).toBeLessThan(5000);
        expect(getCapacity()).toEqual(capacity);
        expect(ctx.source).toBe('');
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
