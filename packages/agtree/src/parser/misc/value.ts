/* eslint-disable no-param-reassign */

/**
 * @file Value parser — standard and replace modifier value parsing.
 *
 * Lowest level in the parser chain. Advances through tokens to
 * determine value boundaries without allocating strings.
 */

import { TokenType } from '../../tokenizer/token-types';
import { findUnescapedSlash, isRegexValueEnd, isStepEnd } from '../../utils/regex-pattern';
import type { ParserContext } from '../context';
import { regionEquals, skipUntil } from '../context';
import type { CursorParser } from '../types';

const CHAR_LOWER_H = 0x68;
const CHAR_LOWER_R = 0x72;
const CHAR_LOWER_U = 0x75;

/**
 * Parsers for modifier values.
 *
 * Provides static methods for standard and replace modifier value parsing.
 */
export class ValueParser implements CursorParser {
    /**
     * Parses a modifier value up to the next `,`.
     *
     * A `,` inside a regexp does not end the value. A regexp is `/…/` with
     * optional flags at the start of the value or after a `|`, e.g. in
     * `$domain=example.com|/a,b/`.
     *
     * @param ctx Parser context.
     * @param ti Token index at start of value.
     * @param end Exclusive end of the modifier list.
     *
     * @returns Token index at the separator comma or `end`.
     */
    public static parseStandard(ctx: ParserContext, ti: number, end: number): number {
        const {
            types,
            source,
            ends,
            regexFinder,
        } = ctx;
        const sourceEnd = ends[end - 1];

        while (ti < end) {
            if (types[ti] === TokenType.Tilde && ti + 1 < end) {
                ti += 1;
            }

            if (types[ti] === TokenType.Slash) {
                const closing = regexFinder.findClosingSlash(source, ends[ti], sourceEnd);
                const regexEnd = closing === -1 ? -1 : regexFinder.skipFlags(source, closing + 1, sourceEnd);

                if (regexEnd !== -1 && isRegexValueEnd(source, regexEnd, sourceEnd)) {
                    while (ti < end && ends[ti] <= regexEnd) {
                        ti += 1;
                    }
                }
            }

            while (ti < end && types[ti] !== TokenType.Comma && types[ti] !== TokenType.Pipe) {
                ti += 1;
            }
            if (ti >= end || types[ti] === TokenType.Comma) {
                return ti;
            }
            ti += 1;
        }

        return ti;
    }

    /**
     * Parses the value of the `$urlskip` modifier: steps separated by spaces,
     * e.g. `?url -base64` or `/^https:\/\/example\.com\/(.{2,})/ +https`.
     *
     * A `,` inside a step that is a regexp does not end the value.
     *
     * @param ctx Parser context.
     * @param ti Token index at start of value.
     * @param end Exclusive end of the modifier list.
     *
     * @returns Token index at the separator comma or `end`.
     */
    public static parseSteps(ctx: ParserContext, ti: number, end: number): number {
        const {
            types,
            source,
            ends,
            regexFinder,
        } = ctx;
        const sourceEnd = ends[end - 1];

        while (ti < end) {
            if (types[ti] === TokenType.Slash) {
                const closing = regexFinder.findClosingSlash(source, ends[ti], sourceEnd);
                const regexEnd = closing === -1 ? -1 : regexFinder.skipFlags(source, closing + 1, sourceEnd);

                if (regexEnd !== -1 && isStepEnd(source, regexEnd, sourceEnd)) {
                    while (ti < end && ends[ti] <= regexEnd) {
                        ti += 1;
                    }
                }
            }

            while (ti < end && types[ti] !== TokenType.Comma && types[ti] !== TokenType.Whitespace) {
                ti += 1;
            }
            if (ti >= end || types[ti] === TokenType.Comma) {
                return ti;
            }
            ti += 1;
        }

        return ti;
    }

    /**
     * Parses the value of a header modifier: `name` or `name:value`.
     *
     * @param ctx Parser context.
     * @param ti Token index at start of value.
     * @param end Exclusive end of the modifier list.
     *
     * @returns Token index at the separator comma or `end`.
     */
    public static parseHeader(ctx: ParserContext, ti: number, end: number): number {
        const { types } = ctx;
        while (ti < end && types[ti] !== TokenType.Colon && types[ti] !== TokenType.Comma) {
            ti += 1;
        }
        return ti < end && types[ti] === TokenType.Colon
            ? ValueParser.parseStandard(ctx, ti + 1, end)
            : ti;
    }

    /**
     * Parses the value of a modifier that replaces text:
     * `/regexp/replacement/flags` or `'text'`.
     *
     * A `/` in a character class of the regexp does not end it. The replacement
     * is plain text up to the next unescaped `/`.
     *
     * @param ctx Parser context.
     * @param ti Token index at start of value.
     * @param end Exclusive end of the modifier list.
     *
     * @returns Token index at the separator comma or `end`.
     */
    public static parseReplace(ctx: ParserContext, ti: number, end: number): number {
        const { types, source, ends } = ctx;

        if (types[ti] === TokenType.Slash) {
            const sourceEnd = ends[end - 1];
            const regexEnd = ctx.regexFinder.findClosingSlash(source, ends[ti], sourceEnd);

            if (regexEnd !== -1) {
                const replacementEnd = findUnescapedSlash(source, regexEnd + 1, sourceEnd);
                const valueEnd = replacementEnd === -1 ? regexEnd : replacementEnd;
                while (ti < end && ends[ti] <= valueEnd + 1) {
                    ti += 1;
                }
            }
        } else if (types[ti] === TokenType.Apostrophe) {
            ti = skipUntil(ctx, ti + 1, end, TokenType.Apostrophe);
        }

        return skipUntil(ctx, ti, end, TokenType.Comma);
    }

    /**
     * Checks whether a modifier takes a `name:value` value.
     *
     * @param source Source string.
     * @param start Start of the modifier name.
     * @param end Exclusive end of the modifier name.
     *
     * @returns Whether the modifier matches a header.
     */
    public static isHeaderName(source: string, start: number, end: number): boolean {
        switch (source.charCodeAt(start)) {
            case CHAR_LOWER_H:
                return regionEquals(source, start, end, 'header');
            case CHAR_LOWER_R:
                return regionEquals(source, start, end, 'requestheader')
                    || regionEquals(source, start, end, 'responseheader');
            default:
                return false;
        }
    }

    /**
     * Checks whether a modifier takes a `/regexp/replacement/flags` value.
     *
     * @param source Source string.
     * @param start Start of the modifier name.
     * @param end Exclusive end of the modifier name.
     *
     * @returns Whether the modifier replaces text.
     */
    public static isReplaceName(source: string, start: number, end: number): boolean {
        switch (source.charCodeAt(start)) {
            case CHAR_LOWER_R:
                return regionEquals(source, start, end, 'replace');
            case CHAR_LOWER_U:
                return regionEquals(source, start, end, 'urltransform')
                    || regionEquals(source, start, end, 'uritransform');
            default:
                return false;
        }
    }
}
