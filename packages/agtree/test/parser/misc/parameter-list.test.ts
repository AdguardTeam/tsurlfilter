import { describe, expect, test } from 'vitest';

import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { createParserContext, initParserContext } from '../../../src/parser/context';
import {
    ParameterListParser,
    PL_BUFFER_SIZE,
    PL_COUNT,
    PL_HEADER,
    PL_LIST_END,
    PL_LIST_START,
    PL_MAX_PARAMS,
    PL_PARAM_END,
    PL_PARAM_START,
    PL_STRIDE,
} from '../../../src/parser/misc/parameter-list';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);

const ctx = createParserContext();
const buf = new Int32Array(PL_BUFFER_SIZE);

/**
 * Tokenize and parse a comma-separated parameter list (no surrounding parens).
 *
 * `listStart` and `listEnd` default to `0` / `input.length` so callers that
 * only care about param positions can omit them.
 *
 * @param input Inner source string (no surrounding parentheses).
 * @param listStart Source position to store as the list start (default 0).
 * @param listEnd Source position to store as the list end (default input.length).
 *
 * @returns The filled buffer.
 */
function parse(input: string, listStart = 0, listEnd = input.length): Int32Array {
    tokenizer.setSource(input);
    initParserContext(ctx, input, tokenizer);
    ParameterListParser.parse(ctx, 0, tokenizer.tokenCount, listStart, listEnd, buf);
    return buf;
}

/**
 * Reads a single param's source range from the buffer.
 *
 * @param data Buffer filled by ParameterListParser.parse.
 * @param source Original source string.
 * @param i Param index (0-based).
 *
 * @returns `{ start, end, value }` or `null` for a null param.
 */
function getParam(data: Int32Array, source: string, i: number): {
    /**
     * Start offset.
     */
    start: number;
    /**
     * End offset.
     */
    end: number;
    /**
     * Stored value.
     */
    value: string;
} | null {
    const start = data[PL_HEADER + i * PL_STRIDE + PL_PARAM_START];
    const end = data[PL_HEADER + i * PL_STRIDE + PL_PARAM_END];

    if (start === -1) {
        return null;
    }

    return {
        start,
        end,
        value: source.slice(start, end),
    };
}

describe('ParameterListParser', () => {
    describe('single parameter', () => {
        test('a', () => {
            const src = 'a';
            parse(src);

            expect(buf[PL_COUNT]).toBe(1);
            expect(buf[PL_LIST_START]).toBe(0);
            expect(buf[PL_LIST_END]).toBe(1);
            expect(getParam(buf, src, 0)).toEqual({ start: 0, end: 1, value: 'a' });
        });

        test('content_blockers', () => {
            const src = 'content_blockers';
            parse(src);

            expect(buf[PL_COUNT]).toBe(1);
            expect(buf[PL_LIST_START]).toBe(0);
            expect(buf[PL_LIST_END]).toBe(16);
            expect(getParam(buf, src, 0)).toEqual({ start: 0, end: 16, value: 'content_blockers' });
        });

        test(' a  — leading/trailing whitespace trimmed', () => {
            const src = ' a ';
            parse(src);

            expect(buf[PL_COUNT]).toBe(1);
            expect(getParam(buf, src, 0)).toEqual({ start: 1, end: 2, value: 'a' });
        });
    });

    describe('multiple parameters', () => {
        test('a,b', () => {
            const src = 'a,b';
            parse(src);

            expect(buf[PL_COUNT]).toBe(2);
            expect(getParam(buf, src, 0)).toEqual({ start: 0, end: 1, value: 'a' });
            expect(getParam(buf, src, 1)).toEqual({ start: 2, end: 3, value: 'b' });
        });

        test('a, b', () => {
            const src = 'a, b';
            parse(src);

            expect(buf[PL_COUNT]).toBe(2);
            expect(getParam(buf, src, 0)).toEqual({ start: 0, end: 1, value: 'a' });
            expect(getParam(buf, src, 1)).toEqual({ start: 3, end: 4, value: 'b' });
        });

        test(' a , b  — whitespace around each param', () => {
            const src = ' a , b ';
            parse(src);

            expect(buf[PL_COUNT]).toBe(2);
            expect(getParam(buf, src, 0)).toEqual({ start: 1, end: 2, value: 'a' });
            expect(getParam(buf, src, 1)).toEqual({ start: 5, end: 6, value: 'b' });
        });

        test('a,b,c', () => {
            const src = 'a,b,c';
            parse(src);

            expect(buf[PL_COUNT]).toBe(3);
            expect(getParam(buf, src, 0)).toEqual({ start: 0, end: 1, value: 'a' });
            expect(getParam(buf, src, 1)).toEqual({ start: 2, end: 3, value: 'b' });
            expect(getParam(buf, src, 2)).toEqual({ start: 4, end: 5, value: 'c' });
        });
    });

    describe('null / empty parameters', () => {
        test(',b — leading null', () => {
            const src = ',b';
            parse(src);

            expect(buf[PL_COUNT]).toBe(2);
            expect(getParam(buf, src, 0)).toBeNull();
            expect(getParam(buf, src, 1)).toEqual({ start: 1, end: 2, value: 'b' });
        });

        test('a, — trailing null', () => {
            const src = 'a,';
            parse(src);

            expect(buf[PL_COUNT]).toBe(2);
            expect(getParam(buf, src, 0)).toEqual({ start: 0, end: 1, value: 'a' });
            expect(getParam(buf, src, 1)).toBeNull();
        });

        test(', — two nulls', () => {
            const src = ',';
            parse(src);

            expect(buf[PL_COUNT]).toBe(2);
            expect(getParam(buf, src, 0)).toBeNull();
            expect(getParam(buf, src, 1)).toBeNull();
        });
    });

    describe('empty list', () => {
        test('empty string — zero params', () => {
            parse('');

            expect(buf[PL_COUNT]).toBe(0);
            expect(buf[PL_LIST_START]).toBe(0);
            expect(buf[PL_LIST_END]).toBe(0);
        });
    });

    describe('capacity', () => {
        test('exactly PL_MAX_PARAMS parameters are accepted', () => {
            const input = new Array(PL_MAX_PARAMS).fill('a').join(',');
            parse(input);

            expect(buf[PL_COUNT]).toBe(PL_MAX_PARAMS);
        });

        test('more than PL_MAX_PARAMS parameters throw instead of overflowing', () => {
            const input = new Array(PL_MAX_PARAMS + 1).fill('a').join(',');

            expect(() => parse(input)).toThrow(/maximum of 32 parameters/);

            // The error carries the list range so the caller can report it.
            try {
                parse(input);
            } catch (error) {
                expect(error).toBeInstanceOf(AdblockSyntaxError);
                expect((error as AdblockSyntaxError).start).toBe(0);
                expect((error as AdblockSyntaxError).end).toBe(input.length);
            }
        });
    });

    describe('list boundaries (passed by caller)', () => {
        test('list start/end are forwarded as-is from the caller', () => {
            // Simulate a caller that found `(hello,world)` at position 5 in a
            // larger source; it strips parens and passes listStart=6, listEnd=17.
            parse('hello,world', 6, 17);

            expect(buf[PL_LIST_START]).toBe(6);
            expect(buf[PL_LIST_END]).toBe(17);
        });
    });
});
