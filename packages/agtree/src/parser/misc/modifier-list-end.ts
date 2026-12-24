/**
 * @file Finds the end of an AdGuard modifier list, e.g. `[$path=/page]`.
 *
 * The classifier and the cosmetic header parser use the same function, so a
 * cosmetic separator inside the list never splits the rule.
 */

import {
    CHAR_CLOSE_SQUARE,
    CHAR_COMMA,
    CHAR_OPEN_SQUARE,
    CHAR_PIPE,
} from '../../tokenizer/char-codes';
import { TokenType } from '../../tokenizer/token-types';
import { getModifierValueForm, ModifierValueForm } from '../../utils/modifier-value-form';
import { isHorizontalWhitespace, skipRegexFlags } from '../../utils/regex-pattern';
import type { ParserContext } from '../context';
import { tokenStart } from '../context';
import { findCosmeticSeparator, MAX_SEP_TOKEN_COUNT } from '../cosmetic-separator';

/**
 * Result of a search that found no regexp value.
 */
const NOT_REGEX = -1;

/**
 * State of a search in a regexp: how the current character class was opened.
 */
enum ClassState {
    /**
     * Outside of a class.
     */
    None = 'none',

    /**
     * In a class that a `[` opened.
     */
    Plain = 'plain',

    /**
     * In a class that a `\[` opened, because AdGuard modifier lists escape the
     * brackets of a regexp.
     */
    Escaped = 'escaped',
}

/**
 * The `/` characters in a class that a search has passed, for each form of a value.
 * The rest of a search depends only on the `/` and on the state there, so a later
 * search that comes to the same `/` in the same state fails like the first one.
 * This keeps the work linear.
 */
type PassedSlashes = Partial<Record<ModifierValueForm, Set<number>>>;

/**
 * Remembers a `/` in a character class.
 *
 * @param passed Slashes that the earlier searches in the rule have passed.
 * @param slashTi Token index of the `/`.
 * @param state State of the search.
 * @param form Form of the value.
 *
 * @returns `false` if an earlier search was there in the same state.
 */
function passSlash(passed: PassedSlashes, slashTi: number, state: ClassState, form: ModifierValueForm): boolean {
    const key = slashTi * 2 + (state === ClassState.Escaped ? 1 : 0);
    const keys = passed[form] ?? new Set();
    if (keys.has(key)) {
        return false;
    }
    keys.add(key);
    // eslint-disable-next-line no-param-reassign
    passed[form] = keys;
    return true;
}

/**
 * Checks whether the text after a `/` ends a regexp value.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the `/`.
 * @param endTi Exclusive end of the rule.
 * @param form Form of the value.
 *
 * @returns Whether `]`, `,` or `|` follows the `/` and optional flags. White
 * space can stand before the `|`, and it ends a step of `$urlskip`.
 */
function endsRegexValue(ctx: ParserContext, slashTi: number, endTi: number, form: ModifierValueForm): boolean {
    const { source, ends } = ctx;
    const end = ends[endTi - 1];
    let next = skipRegexFlags(source, ends[slashTi], end);

    if (next < end && isHorizontalWhitespace(source.charCodeAt(next))) {
        if (form === ModifierValueForm.Steps) {
            return true;
        }
        while (next < end && isHorizontalWhitespace(source.charCodeAt(next))) {
            next += 1;
        }
    }

    if (next >= end) {
        return false;
    }
    const code = source.charCodeAt(next);
    return code === CHAR_CLOSE_SQUARE || code === CHAR_COMMA || code === CHAR_PIPE;
}

/**
 * Finds the next `/` that stands before the first cosmetic separator, e.g. the
 * one after the `]` in `[$path=/a]b/]example.com##.ad`.
 *
 * @param ctx Parser context.
 * @param startTi Token index to start from.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `/`, or `-1` if there is none.
 */
function findSlashBeforeSeparator(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types } = ctx;

    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];

        if (type === TokenType.Slash) {
            return ti;
        }

        if (
            (type === TokenType.HashMark || type === TokenType.DollarSign)
            && findCosmeticSeparator(types, Math.min(ti + MAX_SEP_TOKEN_COUNT, endTi), ti) !== -1
        ) {
            return -1;
        }
    }

    return -1;
}

/**
 * Finds the `/` that ends a regexp value. For a value that replaces text, this
 * is the `/` after the replacement.
 *
 * A `]` outside of a character class belongs to the regexp if a `/` that ends the
 * value follows before the first cosmetic separator.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the opening `/`.
 * @param endTi Exclusive end of the rule.
 * @param form Form of the value.
 * @param passed Slashes that the earlier searches in the rule have passed.
 *
 * @returns Token index of the last `/`, or {@link NOT_REGEX} if the value is not
 * a regexp.
 */
function findRegexValueEnd(
    ctx: ParserContext,
    slashTi: number,
    endTi: number,
    form: ModifierValueForm,
    passed: PassedSlashes,
): number {
    const { types, source, ends } = ctx;
    let state = ClassState.None;
    let closingTi = -1;

    for (let ti = slashTi + 1; ti < endTi && closingTi === -1; ti += 1) {
        const type = types[ti];

        if (type === TokenType.Escaped) {
            const code = source.charCodeAt(ends[ti] - 1);
            if (state === ClassState.None && code === CHAR_OPEN_SQUARE) {
                state = ClassState.Escaped;
            } else if (state === ClassState.Escaped && code === CHAR_CLOSE_SQUARE) {
                state = ClassState.None;
            }
        } else if (type === TokenType.Slash) {
            if (state === ClassState.None) {
                closingTi = ti;
            } else if (!passSlash(passed, ti, state, form)) {
                return NOT_REGEX;
            }
        } else if (type === TokenType.OpenSquare) {
            // In a class, a `[` is a plain character
            if (state === ClassState.None) {
                state = ClassState.Plain;
            }
        } else if (type === TokenType.CloseSquare) {
            if (state === ClassState.None) {
                closingTi = findSlashBeforeSeparator(ctx, ti + 1, endTi);
                break;
            }
            state = ClassState.None;
        }
    }

    if (closingTi === -1) {
        return NOT_REGEX;
    }

    if (form === ModifierValueForm.Replace) {
        const replacementTi = findSlashBeforeSeparator(ctx, closingTi + 1, endTi);
        if (replacementTi !== -1 && endsRegexValue(ctx, replacementTi, endTi, form)) {
            return replacementTi;
        }
    }

    return endsRegexValue(ctx, closingTi, endTi, form) ? closingTi : NOT_REGEX;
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
 * Checks whether a token stands before an item of a modifier value, where a
 * regexp can start.
 *
 * @param type Token type.
 * @param form Form of the value.
 *
 * @returns Whether an item can start after the token.
 */
function isBeforeItem(type: TokenType, form: ModifierValueForm): boolean {
    switch (form) {
        case ModifierValueForm.Steps:
            return type === TokenType.Whitespace;
        case ModifierValueForm.Header:
            return type === TokenType.Colon || type === TokenType.Pipe;
        default:
            return type === TokenType.Pipe;
    }
}

/**
 * Finds the `]` that closes an AdGuard modifier list.
 *
 * @param ctx Parser context.
 * @param startTi Token index after the opening `[$`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `]`, or `-1` if the list is not closed.
 */
export function findAdgModifierListEnd(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types, source } = ctx;
    let depth = 1;
    // Token index of the current modifier name, or `-1` in a value
    let nameTi = startTi;
    let form = ModifierValueForm.Standard;
    let isItemStart = false;
    const passed: PassedSlashes = {};

    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];

        if (type === TokenType.Slash) {
            const closingTi = isItemStart ? findRegexValueEnd(ctx, ti, endTi, form, passed) : NOT_REGEX;
            if (closingTi !== NOT_REGEX) {
                ti = closingTi;
            }
            isItemStart = false;
        } else if (type === TokenType.OpenSquare) {
            depth += 1;
            isItemStart = false;
        } else if (type === TokenType.CloseSquare) {
            depth -= 1;
            if (depth === 0) {
                return ti;
            }
            isItemStart = false;
        } else if (type === TokenType.Comma) {
            nameTi = ti + 1;
            isItemStart = false;
        } else if (type === TokenType.EqualsSign && nameTi !== -1) {
            const nameStartTi = types[nameTi] === TokenType.Tilde ? nameTi + 1 : nameTi;
            form = getModifierValueForm(source, tokenStart(ctx, nameStartTi), tokenStart(ctx, ti));
            nameTi = -1;
            isItemStart = true;
        } else if (nameTi === -1) {
            isItemStart = isBeforeItem(type, form)
                || (isItemStart && (type === TokenType.Tilde || type === TokenType.Whitespace));
        }
    }

    return -1;
}
