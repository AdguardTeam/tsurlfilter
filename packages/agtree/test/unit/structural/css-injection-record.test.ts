import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { createParserContext, initParserContext } from '../../../src/structural/context';
import {
    CR_FLAG_BODY_ABP_CSS_INJECTION,
    CR_FLAGS_OFFSET,
    CSS_INJ_CLOSE_BRACE_TI,
    CSS_INJ_DL_END_TI,
    CSS_INJ_DL_SOURCE_END,
    CSS_INJ_DL_SOURCE_START,
    CSS_INJ_DL_START_TI,
    CSS_INJ_FLAG_HAS_MEDIA,
    CSS_INJ_FLAG_REMOVE,
    CSS_INJ_FLAGS,
    CSS_INJ_MEDIA_CLOSE_BRACE_TI,
    CSS_INJ_MEDIA_OPEN_BRACE_TI,
    CSS_INJ_MEDIA_QUERY_END,
    CSS_INJ_MEDIA_QUERY_START,
    CSS_INJ_OPEN_BRACE_TI,
    CSS_INJ_SL_END_TI,
    CSS_INJ_SL_SOURCE_END,
    CSS_INJ_SL_SOURCE_START,
    CSS_INJ_SL_START_TI,
} from '../../../src/structural/cosmetic/constants';
import { AdgCssInjectionParser } from '../../../src/structural/cosmetic/css-injection';
import { TokenType } from '../../../src/tokenizer/token-types';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);
const ctx = createParserContext();

/**
 * Writes the record of one CSS injection body to the shared buffer.
 *
 * @param source Body text.
 * @param dataOffset Record offset.
 * @param required Whether a missing declaration block is an error.
 *
 * @returns Whether the body is a CSS injection body.
 */
function parse(source: string, dataOffset = 0, required = true): boolean {
    tokenizer.setSource(source);
    initParserContext(ctx, source, tokenizer);
    return AdgCssInjectionParser.parse(ctx, 0, ctx.tokenCount, dataOffset, required);
}

/**
 * Reads source text between two recorded offsets.
 *
 * @param startSlot Slot of the start offset.
 * @param endSlot Slot of the end offset.
 *
 * @returns Source text.
 */
function sourceText(startSlot: number, endSlot: number): string {
    return ctx.source.slice(ctx.data[startSlot], ctx.data[endSlot]);
}

/**
 * Reads source text between two recorded token indices.
 *
 * @param startSlot Slot of the first token index.
 * @param endSlot Slot of the exclusive end token index.
 *
 * @returns Source text of the token range.
 */
function tokenText(startSlot: number, endSlot: number): string {
    const start = ctx.data[startSlot];
    return ctx.source.slice(start === 0 ? 0 : ctx.ends[start - 1], ctx.ends[ctx.data[endSlot] - 1]);
}

describe('CSS injection record', () => {
    it('stores empty media slots for a plain rule', () => {
        expect(parse('body { padding: 0; }')).toBe(true);

        expect(ctx.data[CSS_INJ_FLAGS]).toBe(0);
        expect([
            CSS_INJ_MEDIA_QUERY_START,
            CSS_INJ_MEDIA_QUERY_END,
            CSS_INJ_MEDIA_OPEN_BRACE_TI,
            CSS_INJ_MEDIA_CLOSE_BRACE_TI,
        ].map((slot) => ctx.data[slot])).toEqual([-1, -1, -1, -1]);
    });

    it('stores matching source offsets and token indices', () => {
        expect(parse('body { padding: 0; }')).toBe(true);

        expect(sourceText(CSS_INJ_SL_SOURCE_START, CSS_INJ_SL_SOURCE_END)).toBe('body');
        expect(tokenText(CSS_INJ_SL_START_TI, CSS_INJ_SL_END_TI)).toBe('body');
        expect(sourceText(CSS_INJ_DL_SOURCE_START, CSS_INJ_DL_SOURCE_END)).toBe('padding: 0;');
        expect(tokenText(CSS_INJ_DL_START_TI, CSS_INJ_DL_END_TI)).toBe('padding: 0;');
        expect(ctx.types[ctx.data[CSS_INJ_OPEN_BRACE_TI]]).toBe(TokenType.OpenBrace);
        expect(ctx.types[ctx.data[CSS_INJ_CLOSE_BRACE_TI]]).toBe(TokenType.CloseBrace);
    });

    it.each([
        ['@media screen { body { padding: 0; } }', 'screen'],
        ["@media screen { main:contains(blockId: 'R-A)) { color: red; } }", 'screen'],
    ])('stores the media slots of %s', (source, query) => {
        expect(parse(source, 0, false)).toBe(true);

        expect(ctx.data[CSS_INJ_FLAGS]).toBe(CSS_INJ_FLAG_HAS_MEDIA);
        expect(sourceText(CSS_INJ_MEDIA_QUERY_START, CSS_INJ_MEDIA_QUERY_END)).toBe(query);
        expect(ctx.types[ctx.data[CSS_INJ_MEDIA_OPEN_BRACE_TI]]).toBe(TokenType.OpenBrace);
        expect(ctx.data[CSS_INJ_MEDIA_CLOSE_BRACE_TI]).toBe(ctx.tokenCount - 1);
    });

    it('stores the removal flag', () => {
        expect(parse('.textad { remove: true; }')).toBe(true);

        expect(ctx.data[CSS_INJ_FLAGS]).toBe(CSS_INJ_FLAG_REMOVE);
    });

    it('writes at a non-zero offset', () => {
        const offset = 10;
        expect(parse('body { padding: 0; }', offset)).toBe(true);

        expect(sourceText(offset + CSS_INJ_SL_SOURCE_START, offset + CSS_INJ_SL_SOURCE_END)).toBe('body');
        expect(sourceText(offset + CSS_INJ_DL_SOURCE_START, offset + CSS_INJ_DL_SOURCE_END)).toBe('padding: 0;');
    });

    it.each([
        'abp-snippet',
        '.ad " { display: none !important; }',
        "div[x='a { remove: true; }",
        "log 'hello {world}",
        "log 'a{b",
        'snippet0 \'{"a":1}\'',
        "log 'a{b'",
    ])('reports no declaration block in %s', (source) => {
        expect(parse(source, 0, false)).toBe(false);
    });

    it('flags a declaration block after an apostrophe pair', () => {
        const { ctx: ruleCtx } = new RuleParserPipeline()
            .parseStructural("##div:has-text(it's) {color:red; content:'x'}");

        // eslint-disable-next-line no-bitwise
        expect(ruleCtx.data[CR_FLAGS_OFFSET] & CR_FLAG_BODY_ABP_CSS_INJECTION)
            .toBe(CR_FLAG_BODY_ABP_CSS_INJECTION);
    });
});
