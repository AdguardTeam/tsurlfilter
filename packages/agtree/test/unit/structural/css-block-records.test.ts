import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { CssAtRuleParser } from '../../../src/parser/css/atrule';
import { AT_NO_VALUE } from '../../../src/parser/css/atrule/constants';
import { CssRuleParser } from '../../../src/parser/css/rule';
import { CTX_STATUS_OK, CTX_STATUS_OVERFLOW } from '../../../src/structural/context';
import { DeclarationListParser } from '../../../src/structural/css/declaration-list';
import { createTokenizedContext } from '../../helpers/tokenized-context';

describe('declaration list records', () => {
    test('store the offsets and the flag of every declaration', () => {
        const ctx = createTokenizedContext('display: none; color: red !important');
        DeclarationListParser.parse(ctx, 0, ctx.tokenCount, 0);

        expect(DeclarationListParser.declCount(ctx.data, 0)).toBe(2);
        expect([0, 1].map((index) => [
            DeclarationListParser.propertyStart(ctx.data, 0, index),
            DeclarationListParser.propertyEnd(ctx.data, 0, index),
            DeclarationListParser.valueStart(ctx.data, 0, index),
            DeclarationListParser.valueEnd(ctx.data, 0, index),
            DeclarationListParser.important(ctx.data, 0, index),
            DeclarationListParser.declEnd(ctx.data, 0, index),
        ])).toEqual([[0, 7, 9, 13, 0, 13], [15, 20, 22, 25, 1, 36]]);
    });

    test('signal an overflow in the context status instead of throwing', () => {
        const ctx = createTokenizedContext('a: 1; b: 2');
        expect(ctx.status).toBe(CTX_STATUS_OK);

        DeclarationListParser.parse(ctx, 0, ctx.tokenCount, 0, 1);

        expect(ctx.status).toBe(CTX_STATUS_OVERFLOW);
        expect(DeclarationListParser.declCount(ctx.data, 0)).toBe(1);
    });
});

describe('CSS rule header', () => {
    test('stores the source and token offsets of the selector list, braces, and declarations', () => {
        const ctx = createTokenizedContext('div { color: red; }', CssRuleParser.MIN_DATA_SLOTS);
        CssRuleParser.parse(ctx, 0, ctx.tokenCount, 0);
        const { data } = ctx;

        // Source offsets
        expect(CssRuleParser.selectorListSourceStart(data, 0)).toBe(0);
        expect(CssRuleParser.selectorListSourceEnd(data, 0)).toBe(3);
        expect(CssRuleParser.openBraceSourcePos(data, 0)).toBe(4);
        expect(CssRuleParser.closeBraceSourcePos(data, 0)).toBe(18);
        expect(CssRuleParser.declListSourceStart(data, 0)).toBe(6);
        expect(CssRuleParser.declListSourceEnd(data, 0)).toBe(17);

        // Token indexes: div, space, {, space, color, :, space, red, ;, space, }
        expect(CssRuleParser.selectorListStartTi(data, 0)).toBe(0);
        expect(CssRuleParser.selectorListEndTi(data, 0)).toBe(1);
        expect(CssRuleParser.openBraceTi(data, 0)).toBe(2);
        expect(CssRuleParser.closeBraceTi(data, 0)).toBe(10);
        expect(CssRuleParser.declListStartTi(data, 0)).toBe(4);
        expect(CssRuleParser.declListEndTi(data, 0)).toBe(9);
    });

    test('has equal declaration bounds for an empty block', () => {
        const ctx = createTokenizedContext('div { }', CssRuleParser.MIN_DATA_SLOTS);
        CssRuleParser.parse(ctx, 0, ctx.tokenCount, 0);

        expect(CssRuleParser.declListSourceStart(ctx.data, 0)).toBe(CssRuleParser.declListSourceEnd(ctx.data, 0));
        expect(CssRuleParser.declListStartTi(ctx.data, 0)).toBe(CssRuleParser.declListEndTi(ctx.data, 0));
    });
});

/**
 * Reads the whole at-rule header.
 *
 * @param data Data buffer.
 * @param dataOffset Header offset.
 *
 * @returns Header fields.
 */
const readAtRuleHeader = (data: Int32Array, dataOffset: number) => ({
    sourceStart: CssAtRuleParser.sourceStart(data, dataOffset),
    name: [CssAtRuleParser.nameSourceStart(data, dataOffset), CssAtRuleParser.nameSourceEnd(data, dataOffset)],
    nameTokens: [CssAtRuleParser.nameStartTi(data, dataOffset), CssAtRuleParser.nameEndTi(data, dataOffset)],
    prelude: [
        CssAtRuleParser.preludeSourceStart(data, dataOffset),
        CssAtRuleParser.preludeSourceEnd(data, dataOffset),
    ],
    preludeTokens: [CssAtRuleParser.preludeStartTi(data, dataOffset), CssAtRuleParser.preludeEndTi(data, dataOffset)],
    braces: [CssAtRuleParser.openBracePos(data, dataOffset), CssAtRuleParser.closeBracePos(data, dataOffset)],
    braceTokens: [CssAtRuleParser.openBraceTi(data, dataOffset), CssAtRuleParser.closeBraceTi(data, dataOffset)],
    blockTokens: [CssAtRuleParser.blockStartTi(data, dataOffset), CssAtRuleParser.blockEndTi(data, dataOffset)],
});

const ABSENT = [AT_NO_VALUE, AT_NO_VALUE];
const MEDIA_RULE = '@media screen { div { color: red; } }';

describe('CSS at-rule header', () => {
    test.each([0, 10])('is stored at the data offset %d', (dataOffset) => {
        const ctx = createTokenizedContext(MEDIA_RULE, dataOffset + CssAtRuleParser.MIN_DATA_SLOTS);
        CssAtRuleParser.parse(ctx, 0, ctx.tokenCount, dataOffset);

        expect(readAtRuleHeader(ctx.data, dataOffset)).toEqual({
            sourceStart: 0,
            name: [1, 6],
            nameTokens: [1, 2],
            prelude: [7, 13],
            preludeTokens: [3, 4],
            braces: [14, 36],
            braceTokens: [5, 19],
            blockTokens: [7, 18],
        });
    });

    test('marks the block of a statement at-rule as absent', () => {
        const ctx = createTokenizedContext('@charset "UTF-8";', CssAtRuleParser.MIN_DATA_SLOTS);
        CssAtRuleParser.parse(ctx, 0, ctx.tokenCount, 0);

        expect(readAtRuleHeader(ctx.data, 0)).toMatchObject({
            prelude: [9, 16], braces: ABSENT, braceTokens: ABSENT, blockTokens: ABSENT,
        });
    });

    test('marks a whitespace-only prelude as absent', () => {
        const ctx = createTokenizedContext('@media   { div { color: red; } }', CssAtRuleParser.MIN_DATA_SLOTS);
        CssAtRuleParser.parse(ctx, 0, ctx.tokenCount, 0);

        expect(readAtRuleHeader(ctx.data, 0)).toMatchObject({ prelude: ABSENT, preludeTokens: ABSENT });
    });

    test('has equal block bounds for an empty block', () => {
        const ctx = createTokenizedContext('@media screen { }', CssAtRuleParser.MIN_DATA_SLOTS);
        CssAtRuleParser.parse(ctx, 0, ctx.tokenCount, 0);

        expect(CssAtRuleParser.blockStartTi(ctx.data, 0)).toBe(CssAtRuleParser.blockEndTi(ctx.data, 0));
    });

    test('gives a block token range that the CSS rule parser accepts', () => {
        const source = '@media (min-width: 400px) { div { padding: 0; } }';
        const ctx = createTokenizedContext(source, CssAtRuleParser.MIN_DATA_SLOTS);
        CssAtRuleParser.parse(ctx, 0, ctx.tokenCount, 0);
        const { blockTokens: [blockStartTi, blockEndTi] } = readAtRuleHeader(ctx.data, 0);

        CssRuleParser.parse(ctx, blockStartTi, blockEndTi, 0);

        expect(source.slice(
            CssRuleParser.selectorListSourceStart(ctx.data, 0),
            CssRuleParser.selectorListSourceEnd(ctx.data, 0),
        )).toBe('div');
        expect(source.slice(
            CssRuleParser.declListSourceStart(ctx.data, 0),
            CssRuleParser.declListSourceEnd(ctx.data, 0),
        )).toBe('padding: 0;');
    });

    test.each<[string, string, string, number, number]>([
        ['a missing at sign', 'media screen { }', 'Expected "@" at the start of CSS at-rule', 0, 5],
        ['a missing name', '@ { }', 'Expected at-rule name after "@"', 0, 2],
        [
            'an unclosed block',
            '@media screen { div { padding: 0; }',
            'Unclosed block in CSS at-rule — expected "}"',
            14,
            35,
        ],
        ['a lone at sign', '@', 'Expected at-rule name after "@"', 0, 1],
    ])('rejects %s: "%s"', (_, input, message, start, end) => {
        const ctx = createTokenizedContext(input, CssAtRuleParser.MIN_DATA_SLOTS);
        const parse = () => CssAtRuleParser.parse(ctx, 0, ctx.tokenCount, 0);

        expect(parse).toThrow(AdblockSyntaxError);
        expect(parse).toThrow(expect.objectContaining({ message, start, end }));
    });
});
