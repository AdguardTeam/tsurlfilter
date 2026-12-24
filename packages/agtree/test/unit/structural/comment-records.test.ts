import { describe, expect, it } from 'vitest';

import {
    AgentCommentParser,
    CommentKind,
    CommentParser,
    createParserContext,
    HintCommentParser,
    initParserContext,
    MetadataCommentParser,
    PreprocessorCommentParser,
    SimpleCommentParser,
} from '../../../src/parser';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);

/**
 * Writes the record of one comment to a fresh context.
 *
 * @param source Comment text.
 * @param dataSlots Buffer size, or the default size when omitted.
 *
 * @returns Parser context with the record.
 */
function parse(source: string, dataSlots?: number) {
    const ctx = createParserContext();
    if (dataSlots !== undefined) {
        ctx.data = new Int32Array(dataSlots);
    }
    tokenizer.setSource(source);
    initParserContext(ctx, source, tokenizer);
    CommentParser.parse(ctx);
    return ctx;
}

test('the values of the comment kinds do not change', () => {
    expect(CommentKind).toMatchObject({
        Simple: 0,
        Preprocessor: 1,
        Hint: 2,
        Metadata: 3,
        Agent: 5,
    });
});

describe('comment records', () => {
    it.each([
        ['[AdBlock]', CommentKind.Agent],
        ['! comment', CommentKind.Simple],
        ['!+ NOT_OPTIMIZED', CommentKind.Hint],
        ['! Title: FilterList Title', CommentKind.Metadata],
        ['!#endif', CommentKind.Preprocessor],
    ])('stores the kind of %s', (source, kind) => {
        expect(CommentParser.kind(parse(source))).toBe(kind);
    });

    it('stores trimmed agent offsets', () => {
        const { data } = parse('[Adblock Plus 3.1 ; AdGuard  1.4 ;   uBlock Origin    1.0.15.0    ]');

        expect(AgentCommentParser.count(data)).toBe(3);
        expect([0, 1, 2].map((index) => [
            AgentCommentParser.agentStart(data, index),
            AgentCommentParser.agentEnd(data, index),
        ])).toEqual([[1, 17], [20, 32], [37, 62]]);
    });

    it('stores simple comment offsets', () => {
        const { data } = parse('! hello   ');

        expect(SimpleCommentParser.markerStart(data)).toBe(0);
        expect(SimpleCommentParser.textStart(data)).toBe(2);
        expect(SimpleCommentParser.textEnd(data)).toBe(7);
    });

    it.each([
        ['!+NOT_OPTIMIZED', [[2, 15, -1, -1]]],
        ['!+ HINT_NAMEA()', [[3, 13, 13, 15]]],
        ['!+ HINT_NAMEA() HINT_NAMEB()', [[3, 13, 13, 15], [16, 26, 26, 28]]],
        ['!+ HINT_NAMEA(param0, param1) HINT_NAMEB(param0)', [[3, 13, 13, 29], [30, 40, 40, 48]]],
    ])('stores the name and parameter offsets of %s', (source, hints) => {
        const { data } = parse(source);

        expect(HintCommentParser.count(data)).toBe(hints.length);
        expect(hints.map((_, index) => [
            HintCommentParser.hintNameStart(data, index),
            HintCommentParser.hintNameEnd(data, index),
            HintCommentParser.hintParamsStart(data, index),
            HintCommentParser.hintParamsEnd(data, index),
        ])).toEqual(hints);
    });

    it('stores metadata offsets', () => {
        const { data } = parse('!    title:    Filter   ');

        expect(MetadataCommentParser.markerStart(data)).toBe(0);
        expect(MetadataCommentParser.headerStart(data)).toBe(5);
        expect(MetadataCommentParser.headerEnd(data)).toBe(10);
        expect(MetadataCommentParser.valueStart(data)).toBe(15);
        expect(MetadataCommentParser.valueEnd(data)).toBe(21);
    });

    it.each([
        ['!#endif', [2, 7, -1, -1]],
        ['!#include ../sections/ads.txt', [2, 9, 10, 29]],
        // The record keeps the parentheses that AST locations leave out.
        ['!#if (adguard)', [2, 4, 5, 14]],
        ['!#if      (adguard)', [2, 4, 10, 19]],
        ['!#safari_cb_affinity(content_blockers)', [2, 20, 20, 38]],
    ])('stores the directive offsets of %s', (source, offsets) => {
        const { data } = parse(source);

        expect([
            PreprocessorCommentParser.nameStart(data),
            PreprocessorCommentParser.nameEnd(data),
            PreprocessorCommentParser.paramsStart(data),
            PreprocessorCommentParser.paramsEnd(data),
        ]).toEqual(offsets);
    });

    it('fits a full hint list into the advertised minimum buffer', () => {
        const source = `!+ ${Array.from({ length: 240 }, () => 'NOT_OPTIMIZED').join(' ')}`;

        expect(HintCommentParser.count(parse(source, CommentParser.MIN_DATA_SLOTS).data)).toBe(240);
    });
});
