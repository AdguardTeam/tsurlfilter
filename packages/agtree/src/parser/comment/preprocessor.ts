/**
 * @file Preprocessor comment parser.
 *
 * Handles `!#directive[ params]` rules. Records the directive name bounds and
 * optional parameter bounds in `ctx.data`.
 *
 * ## Data Layout
 * [0] KIND - CommentKind.Preprocessor
 * [1] NAME_START - Directive name start
 * [2] NAME_END - Directive name end
 * [3] PARAMS_START - Parameters start (or -1 if absent)
 * [4] PARAMS_END - Parameters end (or -1 if absent)
 * [5+] Union buffer:
 *      - For 'if' directive: LE node tree (LE_BUFFER_SIZE=162 slots)
 *      - For 'safari_cb_affinity': PL entry list (PL_BUFFER_SIZE=67 slots).
 *
 * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#pre-processor-directives}
 */

import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import { CHAR_OPEN_PAREN, CHAR_SPACE, CHAR_TAB } from '../../tokenizer/char-codes';
import { TokenType } from '../../tokenizer/token-types';
import type { ParserContext } from '../context';
import {
    lastNonWs,
    regionEquals,
    skipWs,
    tokenStart,
} from '../context';
import { LogicalExpressionParser } from '../misc/logical-expression';
import { ParameterListParser } from '../misc/parameter-list';
import type { StructuralParser } from '../types';

import { CM_KIND, CommentKind } from './types';

/**
 * Buffer offset: start of directive name.
 */
export const CM_PREP_NAME_START_OFFSET = 1;

/**
 * Buffer offset: end of directive name.
 */
export const CM_PREP_NAME_END_OFFSET = 2;

/**
 * Buffer offset: start of parameters (or -1 if absent).
 */
export const CM_PREP_PARAMS_START_OFFSET = 3;

/**
 * Buffer offset: end of parameters (or -1 if absent).
 */
export const CM_PREP_PARAMS_END_OFFSET = 4;

/**
 * Buffer offset: where the embedded logical-expression buffer begins for `!#if` directives.
 */
export const CM_PREP_LE_DATA_OFFSET = 5;

/**
 * Buffer offset: where the embedded parameter-list buffer begins for `!#safari_cb_affinity` directives.
 * Shares the same region as {@link CM_PREP_LE_DATA_OFFSET} — LE and PL are mutually exclusive.
 */
export const CM_PREP_PL_DATA_OFFSET = CM_PREP_LE_DATA_OFFSET;

const IF_DIRECTIVE = 'if';
const INCLUDE_DIRECTIVE = 'include';
const SAFARI_CB_AFFINITY_DIRECTIVE = 'safari_cb_affinity';

/**
 * Names of the known directives. A `!#…` line with any other name is a plain
 * comment.
 */
const DIRECTIVE_NAMES: readonly string[] = [
    IF_DIRECTIVE,
    'else',
    'endif',
    INCLUDE_DIRECTIVE,
    SAFARI_CB_AFFINITY_DIRECTIVE,
];

/**
 * Number of the names at the start of {@link DIRECTIVE_NAMES} that make a
 * condition.
 */
const CONDITION_DIRECTIVE_COUNT = 3;

/**
 * A letter, a digit or `_`.
 */
const WORD_CHARACTER = /\w/;

/**
 * Finds the end of a known directive name. The name must be followed by the
 * end of the line, white space or `(`.
 *
 * The directives of a condition are read less strictly, because a line that a
 * product takes for a part of a condition must not become a comment. Both
 * AdGuard and uBlock Origin end a condition at `!#endif//x`. Only AdGuard does
 * it at `!#endifx`, so such a line is an error.
 *
 * @param source Source string.
 * @param start Offset right after `!#`.
 * @param end Exclusive end offset of the rule.
 *
 * @returns End offset of the name, or `-1` if the line is not a directive.
 *
 * @throws {AdblockSyntaxError} If a word character follows the name of a
 * condition directive.
 */
export function matchDirectiveEnd(source: string, start: number, end: number): number {
    const index = DIRECTIVE_NAMES.findIndex((name) => source.startsWith(name, start));
    if (index === -1) {
        return -1;
    }

    const nameEnd = start + DIRECTIVE_NAMES[index].length;
    if (nameEnd > end) {
        return -1;
    }

    const next = nameEnd < end ? source.charCodeAt(nameEnd) : CHAR_SPACE;

    if (index < CONDITION_DIRECTIVE_COUNT) {
        if (nameEnd < end && WORD_CHARACTER.test(source.charAt(nameEnd))) {
            throw new AdblockSyntaxError(
                `Unexpected text after the name of the "${DIRECTIVE_NAMES[index]}" directive`,
                nameEnd,
                end,
            );
        }
        return nameEnd;
    }

    return next === CHAR_SPACE || next === CHAR_TAB || next === CHAR_OPEN_PAREN ? nameEnd : -1;
}

/**
 * Parser for preprocessor comment rules (`!#directive[ params]`).
 */
export class PreprocessorCommentParser implements StructuralParser {
    /**
     * Fills `ctx.data` with preprocessor structural indices.
     *
     * Assumes the caller has verified the rule with {@link matchDirectiveEnd}.
     *
     * When the directive is `if`, also writes the flat logical-expression node
     * tree into `ctx.data` starting at {@link CM_PREP_LE_DATA_OFFSET} via
     * {@link LogicalExpressionParser.parse}.
     *
     * @param ctx Parser context (tokenizer output must be loaded).
     * @param startTi Inclusive start token index. Defaults to 0.
     * @param endTi Exclusive end token index. Defaults to ctx.tokenCount.
     * @param dataOffset Offset within ctx.data to write output. Defaults to 0.
     */
    public static parse(ctx: ParserContext, startTi = 0, endTi = ctx.tokenCount, dataOffset = 0): void {
        const { data } = ctx;

        // Skip leading whitespace, then `!` (ExclamationMark), then `#` (HashMark)
        let ti = skipWs(ctx, startTi, endTi);

        // skip ! and #
        ti += 2;

        // Directive name starts here
        const nameStart = tokenStart(ctx, ti);

        const nameEnd = matchDirectiveEnd(ctx.source, nameStart, ctx.ends[endTi - 1]);

        // Skip the tokens of the name. The last one can have text after the
        // name, e.g. in `!#endif-x`.
        while (ti < endTi && ctx.ends[ti] <= nameEnd) {
            ti += 1;
        }

        // Skip optional whitespace after directive name
        ti = skipWs(ctx, ti, endTi);

        // Check for parameters (rest of the line after the name, trimmed)
        let paramsStart = -1;
        let paramsEnd = -1;

        // `!#if` and `!#include` are meaningless without parameters. 4.x
        // rejects them; v5 used to keep an empty directive (F-028).
        if (ti >= endTi
            && (regionEquals(ctx.source, nameStart, nameEnd, IF_DIRECTIVE)
                || regionEquals(ctx.source, nameStart, nameEnd, INCLUDE_DIRECTIVE))) {
            throw new AdblockSyntaxError(
                `Directive "${ctx.source.slice(nameStart, nameEnd)}" requires parameters`,
                nameStart,
                nameEnd,
            );
        }

        if (ti < endTi) {
            paramsStart = Math.max(nameEnd, tokenStart(ctx, ti));
            const lastTi = lastNonWs(ctx, ti, endTi);
            paramsEnd = lastTi >= 0 ? ctx.ends[lastTi] : paramsStart;

            const paramEndTi = lastTi >= 0 ? lastTi + 1 : ti;

            if (regionEquals(ctx.source, nameStart, nameEnd, IF_DIRECTIVE)) {
                if (tokenStart(ctx, ti) < nameEnd) {
                    throw new AdblockSyntaxError(
                        `Unexpected text after the name of the "${IF_DIRECTIVE}" directive`,
                        nameEnd,
                        ctx.ends[ti],
                    );
                }

                // eslint-disable-next-line max-len
                LogicalExpressionParser.parse(ctx, ti, paramEndTi, ctx.data.subarray(dataOffset + CM_PREP_LE_DATA_OFFSET));
            } else if (regionEquals(ctx.source, nameStart, nameEnd, SAFARI_CB_AFFINITY_DIRECTIVE)) {
                const plBuf = ctx.data.subarray(dataOffset + CM_PREP_PL_DATA_OFFSET);

                if (ctx.types[ti] !== TokenType.OpenParen) {
                    throw new AdblockSyntaxError(
                        `Parameters of the "${SAFARI_CB_AFFINITY_DIRECTIVE}" directive must be in parentheses`,
                        paramsStart,
                        paramsEnd,
                    );
                }

                let closeTi = ti + 1;
                while (closeTi < paramEndTi && ctx.types[closeTi] !== TokenType.CloseParen) {
                    closeTi += 1;
                }

                if (closeTi >= paramEndTi) {
                    throw new AdblockSyntaxError(
                        `Missing closing parenthesis for the "${SAFARI_CB_AFFINITY_DIRECTIVE}" directive`,
                        paramsStart,
                        paramsEnd,
                    );
                }

                if (closeTi + 1 < paramEndTi) {
                    throw new AdblockSyntaxError(
                        `Unexpected text after the parameters of the "${SAFARI_CB_AFFINITY_DIRECTIVE}" directive`,
                        tokenStart(ctx, skipWs(ctx, closeTi + 1, paramEndTi)),
                        paramsEnd,
                    );
                }

                ParameterListParser.parse(ctx, ti + 1, closeTi, ctx.ends[ti], tokenStart(ctx, closeTi), plBuf);
            }
        }

        data[dataOffset + CM_KIND] = CommentKind.Preprocessor;
        data[dataOffset + CM_PREP_NAME_START_OFFSET] = nameStart;
        data[dataOffset + CM_PREP_NAME_END_OFFSET] = nameEnd;
        data[dataOffset + CM_PREP_PARAMS_START_OFFSET] = paramsStart;
        data[dataOffset + CM_PREP_PARAMS_END_OFFSET] = paramsEnd;
    }

    /**
     * Returns the source start of the directive name.
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source start offset of the name.
     */
    public static nameStart(data: Int32Array): number {
        return data[CM_PREP_NAME_START_OFFSET];
    }

    /**
     * Returns the exclusive source end of the directive name.
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source end offset of the name.
     */
    public static nameEnd(data: Int32Array): number {
        return data[CM_PREP_NAME_END_OFFSET];
    }

    /**
     * Returns the source start of the directive parameters, or `-1` if absent.
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source start offset of the parameters, or `-1`.
     */
    public static paramsStart(data: Int32Array): number {
        return data[CM_PREP_PARAMS_START_OFFSET];
    }

    /**
     * Returns the exclusive source end of the directive parameters, or `-1` if absent.
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source end offset of the parameters, or `-1`.
     */
    public static paramsEnd(data: Int32Array): number {
        return data[CM_PREP_PARAMS_END_OFFSET];
    }
}
