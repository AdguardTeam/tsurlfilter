/**
 * @file Finds the end of an AdGuard modifier list, e.g. `[$path=/page]`.
 *
 * The classifier and the cosmetic header parser use the same function, so a
 * cosmetic separator inside the list never splits the rule.
 */

import { TokenType } from '../../tokenizer/token-types';
import { skipRegexFlags } from '../../utils/regex-pattern';
import type { ParserContext } from '../context';
import { findCosmeticSeparator } from '../cosmetic-separator';

const CHAR_COMMA = 0x2c;
const CHAR_OPEN_SQUARE = 0x5b;
const CHAR_CLOSE_SQUARE = 0x5d;
const CHAR_PIPE = 0x7c;

/**
 * Number of tokens in the longest cosmetic separator.
 */
const MAX_SEPARATOR_TOKENS = 5;

/**
 * Result of a search that found no regexp value.
 */
const NOT_REGEX = -1;

/**
 * Result of a search that found no regexp value, although it skipped a `/` in a
 * character class. Such a search can read the whole rule.
 */
const NOT_REGEX_AFTER_CLASS = -2;

/**
 * Checks whether the text after a `/` ends a regexp value.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the `/`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Whether `]`, `,` or `|` follows the `/` and optional flags.
 */
function endsRegexValue(ctx: ParserContext, slashTi: number, endTi: number): boolean {
    const end = ctx.ends[endTi - 1];
    const next = skipRegexFlags(ctx.source, ctx.ends[slashTi], end);
    if (next >= end) {
        return false;
    }
    const code = ctx.source.charCodeAt(next);
    return code === CHAR_CLOSE_SQUARE || code === CHAR_COMMA || code === CHAR_PIPE;
}

/**
 * Finds the `/` after a `]` that is outside of a character class, e.g. the
 * first one in `[$path=/a]b/]example.com##.ad`.
 *
 * The `]` belongs to the regexp if a `/` that ends a value follows before the
 * first cosmetic separator.
 *
 * @param ctx Parser context.
 * @param bracketTi Token index of the `]`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `/`, or `-1` if the `]` closes the modifier list.
 */
function findSlashAfterBracket(ctx: ParserContext, bracketTi: number, endTi: number): number {
    const { types } = ctx;

    for (let ti = bracketTi + 1; ti < endTi; ti += 1) {
        const type = types[ti];

        if (type === TokenType.Slash) {
            return ti;
        }

        if (
            (type === TokenType.HashMark || type === TokenType.DollarSign)
            && findCosmeticSeparator(types, Math.min(ti + MAX_SEPARATOR_TOKENS, endTi), ti) !== -1
        ) {
            return -1;
        }
    }

    return -1;
}

/**
 * Finds the `/` that closes a regexp value.
 *
 * Brackets of a character class do not count. A class can also start with an
 * escaped `\[`, because AdGuard modifier lists escape the brackets of a regexp.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the opening `/`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the closing `/`, or {@link NOT_REGEX} or
 * {@link NOT_REGEX_AFTER_CLASS} if the value is not a regexp.
 */
function findClosingSlash(ctx: ParserContext, slashTi: number, endTi: number): number {
    const { types, source, ends } = ctx;
    let classDepth = 0;
    let closingTi = -1;
    let failure = NOT_REGEX;

    for (let ti = slashTi + 1; ti < endTi && closingTi === -1; ti += 1) {
        const type = types[ti];

        if (type === TokenType.Escaped) {
            if (source.charCodeAt(ends[ti] - 1) === CHAR_OPEN_SQUARE) {
                classDepth += 1;
            }
        } else if (type === TokenType.Slash) {
            if (classDepth === 0) {
                closingTi = ti;
            } else {
                failure = NOT_REGEX_AFTER_CLASS;
            }
        } else if (type === TokenType.OpenSquare) {
            classDepth += 1;
        } else if (type === TokenType.CloseSquare) {
            if (classDepth === 0) {
                closingTi = findSlashAfterBracket(ctx, ti, endTi);
                break;
            }
            classDepth -= 1;
        }
    }

    return closingTi !== -1 && endsRegexValue(ctx, closingTi, endTi) ? closingTi : failure;
}

/**
 * Finds the next `/` and checks that it closes a regexp value. Brackets have no
 * special meaning.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the opening `/`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the closing `/`, or {@link NOT_REGEX} if the value is
 * not a regexp.
 */
function findNextSlash(ctx: ParserContext, slashTi: number, endTi: number): number {
    const { types } = ctx;
    let ti = slashTi + 1;
    while (ti < endTi && types[ti] !== TokenType.Slash) {
        ti += 1;
    }

    return ti < endTi && endsRegexValue(ctx, ti, endTi) ? ti : NOT_REGEX;
}

/**
 * Checks whether a rule starts with an AdGuard modifier list.
 *
 * @param ctx Parser context.
 * @param startTi Token index of the first token of the rule.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Whether the rule starts with `[$`.
 */
export function hasAdgModifierList(ctx: ParserContext, startTi: number, endTi: number): boolean {
    return startTi + 1 < endTi
        && ctx.types[startTi] === TokenType.OpenSquare
        && ctx.types[startTi + 1] === TokenType.DollarSign;
}

/**
 * Finds the `]` that closes an AdGuard modifier list.
 *
 * @param ctx Parser context.
 * @param startTi Token index after the opening `[`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `]`, or `-1` if the list is not closed.
 */
export function findAdgModifierListEnd(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types } = ctx;
    let depth = 1;
    let isValueStart = false;
    let findEnd = findClosingSlash;

    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];

        if (type === TokenType.Slash) {
            const closingTi = isValueStart ? findEnd(ctx, ti, endTi) : NOT_REGEX;
            if (closingTi >= 0) {
                ti = closingTi;
            } else if (closingTi === NOT_REGEX_AFTER_CLASS) {
                // Repeating a search that can read the whole rule would take
                // quadratic time, so it runs only until it fails once.
                findEnd = findNextSlash;
            }
        } else if (type === TokenType.OpenSquare) {
            depth += 1;
        } else if (type === TokenType.CloseSquare) {
            depth -= 1;
            if (depth === 0) {
                return ti;
            }
        }

        isValueStart = type === TokenType.EqualsSign
            || type === TokenType.Pipe
            || (isValueStart && (type === TokenType.Tilde || type === TokenType.Whitespace));
    }

    return -1;
}
