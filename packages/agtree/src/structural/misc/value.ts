/* eslint-disable no-param-reassign */

/**
 * @file Value parser — finds the end of a modifier value.
 *
 * There is one method for each {@link ModifierValueForm}: standard values, header
 * values, `$urlskip` steps, and values that replace text.
 *
 * Lowest level in the parser chain. Advances through tokens to
 * determine value boundaries without allocating strings.
 */

import { ModifierValueForm } from '../../shared/modifier-value-form';
import { findUnescapedSlash } from '../../shared/regex-pattern';
import { TokenType } from '../../tokenizer/token-types';
import type { ParserContext } from '../context';
import { skipUntil, skipWs } from '../context';
import type { CursorParser } from '../types';

/**
 * Skips a regexp literal of a modifier value.
 *
 * @param ctx Parser context.
 * @param ti Token index where the literal can start.
 * @param end Exclusive end of the modifier list.
 * @param isStep Whether the literal is a step of `$urlskip`.
 *
 * @returns Token index after the literal and its flags, or `ti` if there is no
 * regexp.
 */
function skipRegexLiteral(ctx: ParserContext, ti: number, end: number, isStep: boolean): number {
    const {
        types,
        source,
        ends,
        regexFinder,
    } = ctx;

    if (ti >= end || types[ti] !== TokenType.Slash) {
        return ti;
    }

    const sourceEnd = ends[end - 1];
    const closing = regexFinder.findClosingSlash(source, ends[ti], sourceEnd);
    const literalEnd = closing === -1 ? -1 : regexFinder.findLiteralEnd(source, closing, sourceEnd, isStep);

    while (ti < end && ends[ti] <= literalEnd) {
        ti += 1;
    }

    return ti;
}

/**
 * Parsers for modifier values.
 *
 * Provides a static method for each form of a value, and {@link ValueParser.parse}
 * that selects one of them.
 */
export class ValueParser implements CursorParser {
    /**
     * Parses a modifier value up to the next `,`.
     *
     * @param ctx Parser context.
     * @param ti Token index at start of value.
     * @param end Exclusive end of the modifier list.
     * @param form Form of the value.
     *
     * @returns Token index at the separator comma or `end`.
     */
    public static parse(ctx: ParserContext, ti: number, end: number, form: ModifierValueForm): number {
        switch (form) {
            case ModifierValueForm.Header:
                return ValueParser.parseHeader(ctx, ti, end);
            case ModifierValueForm.Steps:
                return ValueParser.parseSteps(ctx, ti, end);
            case ModifierValueForm.Replace:
                return ValueParser.parseReplace(ctx, ti, end);
            default:
                return ValueParser.parseStandard(ctx, ti, end);
        }
    }

    /**
     * Parses a modifier value up to the next `,`.
     *
     * A `,` inside a regexp does not end the value. A regexp is `/…/` with
     * optional flags at the start of the value or after a `|`, e.g. in
     * `$domain=example.com|/a,b/`. White space can stand around the `|`.
     *
     * @param ctx Parser context.
     * @param ti Token index at start of value.
     * @param end Exclusive end of the modifier list.
     *
     * @returns Token index at the separator comma or `end`.
     */
    public static parseStandard(ctx: ParserContext, ti: number, end: number): number {
        const { types } = ctx;

        while (ti < end) {
            ti = skipWs(ctx, ti, end);
            if (ti + 1 < end && types[ti] === TokenType.Tilde) {
                ti += 1;
            }
            ti = skipRegexLiteral(ctx, ti, end, false);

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
        const { types } = ctx;

        while (ti < end) {
            ti = skipRegexLiteral(ctx, ti, end, true);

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
}
