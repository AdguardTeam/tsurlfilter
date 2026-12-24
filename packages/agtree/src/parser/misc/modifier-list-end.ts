/**
 * @file Finds the end of an AdGuard modifier list, e.g. `[$path=/page]`.
 *
 * The classifier and the cosmetic header parser use the same function, so a
 * cosmetic separator inside the list never splits the rule.
 */

import {
    CHAR_BACKSLASH,
    CHAR_CLOSE_SQUARE,
    CHAR_COMMA,
    CHAR_OPEN_SQUARE,
    CHAR_PIPE,
} from '../../tokenizer/char-codes';
import { TokenType } from '../../tokenizer/token-types';
import { getModifierValueForm, ModifierValueForm } from '../../utils/modifier-value-form';
import { isHorizontalWhitespace, skipRegexFlags } from '../../utils/regex-pattern';
import type { ParserContext } from '../context';
import { skipRegexFlagsAndWs, skipWs, tokenStart } from '../context';
import { findCosmeticSeparator, MAX_SEP_TOKEN_COUNT } from '../cosmetic-separator';

/**
 * Modifiers whose value can be a plain path, e.g. `$path=/page`.
 */
const PATH_MODIFIERS = ['path', 'url'];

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
 * State that the searches in one modifier list share.
 */
interface ListSearch {
    /**
     * Slashes that the earlier searches have passed.
     */
    passed: PassedSlashes;

    /**
     * Token index of the last `]` that can close the list, or `-1` if there is
     * none. `null` until a search needs it, see {@link findLastListEnd}.
     */
    lastListEndTi: number | null;
}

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
 * Checks whether a cosmetic separator starts at a token.
 *
 * @param types Token types.
 * @param ti Token index.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Whether a separator starts there.
 */
function isSeparatorStart(types: Uint8Array, ti: number, endTi: number): boolean {
    const type = types[ti];
    return (type === TokenType.HashMark || type === TokenType.DollarSign)
        && findCosmeticSeparator(types, Math.min(ti + MAX_SEP_TOKEN_COUNT, endTi), ti) !== -1;
}

/**
 * Checks whether a token can be a part of a list of plain domains.
 *
 * @param type Token type.
 *
 * @returns Whether the token can stand between a modifier list and the cosmetic
 * separator.
 */
function isDomainListToken(type: TokenType): boolean {
    switch (type) {
        case TokenType.Letter:
        case TokenType.Digit:
        case TokenType.Hyphen:
        case TokenType.Underscore:
        case TokenType.NonAscii:
        case TokenType.Dot:
        case TokenType.Comma:
        case TokenType.Tilde:
        case TokenType.Asterisk:
        case TokenType.Whitespace:
            return true;
        default:
            return false;
    }
}

/**
 * Finds the last `]` that only domains separate from a cosmetic separator, e.g.
 * the second one in `[$path=/a]b##c/]example.com##.ad`.
 *
 * A `/` before it can belong to a value, even if a cosmetic separator stands
 * between them. A `/` after it is in the body, e.g. in
 * `[$path=/a]example.com##a[href=/b/]`.
 *
 * @param ctx Parser context.
 * @param startTi Token index to start from.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `]`, or `-1` if there is none.
 */
function findLastListEnd(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types } = ctx;
    let candidateTi = -1;
    let lastTi = -1;

    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];
        if (type === TokenType.CloseSquare) {
            candidateTi = ti;
        } else if (candidateTi !== -1 && !isDomainListToken(type)) {
            if (isSeparatorStart(types, ti, endTi)) {
                lastTi = candidateTi;
            }
            candidateTi = -1;
        }
    }

    return lastTi;
}

/**
 * Finds the next `/` that can belong to the value of a modifier, e.g. the one
 * after the `]` in `[$path=/a]b/]example.com##.ad`.
 *
 * @param ctx Parser context.
 * @param startTi Token index to start from.
 * @param endTi Exclusive end of the rule.
 * @param search State of the searches in the list.
 *
 * @returns Token index of the `/`, or `-1` if there is none.
 */
function findSlashOfValue(ctx: ParserContext, startTi: number, endTi: number, search: ListSearch): number {
    const { types } = ctx;

    for (let ti = startTi; ti < endTi; ti += 1) {
        if (types[ti] === TokenType.Slash) {
            return ti;
        }

        if (isSeparatorStart(types, ti, endTi)) {
            // eslint-disable-next-line no-param-reassign
            search.lastListEndTi ??= findLastListEnd(ctx, startTi, endTi);
            if (ti > search.lastListEndTi) {
                return -1;
            }
        }
    }

    return -1;
}

/**
 * Finds the `/` that ends a regexp value. For a value that replaces text, this
 * is the `/` after the replacement.
 *
 * A `]` outside of a character class belongs to the regexp if a `/` that ends the
 * value follows it, see {@link findSlashOfValue}.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the opening `/`.
 * @param endTi Exclusive end of the rule.
 * @param form Form of the value.
 * @param search State of the searches in the list.
 *
 * @returns Token index of the last `/`, or {@link NOT_REGEX} if the value is not
 * a regexp.
 */
function findRegexValueEnd(
    ctx: ParserContext,
    slashTi: number,
    endTi: number,
    form: ModifierValueForm,
    search: ListSearch,
): number {
    const { types, source, ends } = ctx;
    let state = ClassState.None;
    let closingTi = -1;
    // The list has its own escapes, so `\\\[` is the `\[` of the regexp, a plain character
    let isEscapedInRegex = false;

    for (let ti = slashTi + 1; ti < endTi && closingTi === -1; ti += 1) {
        const type = types[ti];
        const wasEscapedInRegex: boolean = isEscapedInRegex;
        isEscapedInRegex = false;

        if (type === TokenType.Escaped) {
            const code = source.charCodeAt(ends[ti] - 1);
            if (code === CHAR_BACKSLASH) {
                isEscapedInRegex = !wasEscapedInRegex;
            } else if (wasEscapedInRegex) {
                continue;
            } else if (state === ClassState.None && code === CHAR_OPEN_SQUARE) {
                state = ClassState.Escaped;
            } else if (state === ClassState.Escaped && code === CHAR_CLOSE_SQUARE) {
                state = ClassState.None;
            }
        } else if (type === TokenType.Slash) {
            if (state === ClassState.None) {
                closingTi = ti;
            } else if (!passSlash(search.passed, ti, state, form)) {
                return NOT_REGEX;
            }
        } else if (type === TokenType.OpenSquare) {
            // In a class, a `[` is a plain character
            if (state === ClassState.None) {
                state = ClassState.Plain;
            }
        } else if (type === TokenType.CloseSquare) {
            if (state === ClassState.None) {
                closingTi = findSlashOfValue(ctx, ti + 1, endTi, search);
                break;
            }
            state = ClassState.None;
        }
    }

    if (closingTi === -1) {
        return NOT_REGEX;
    }

    if (form === ModifierValueForm.Replace) {
        const replacementTi = findSlashOfValue(ctx, closingTi + 1, endTi, search);
        if (replacementTi !== -1 && endsRegexValue(ctx, replacementTi, endTi, form)) {
            return replacementTi;
        }
    }

    return endsRegexValue(ctx, closingTi, endTi, form) ? closingTi : NOT_REGEX;
}

/**
 * Finds the `/` that ends a regexp domain after a modifier list, e.g. the last
 * one in `[$path=/page]/a,b/##.ad`. Flags and white space can follow it.
 *
 * @param ctx Parser context.
 * @param startTi Token index after the opening `/`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `/`, or `-1` if there is none before a `]` that
 * no character class contains.
 */
function findRegexDomainEnd(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types } = ctx;
    let isInClass = false;

    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];
        if (type === TokenType.OpenSquare) {
            isInClass = true;
        } else if (type === TokenType.CloseSquare) {
            if (!isInClass) {
                return -1;
            }
            isInClass = false;
        } else if (type === TokenType.Slash && !isInClass) {
            const nextTi = skipRegexFlagsAndWs(ctx, ti, endTi);
            if (nextTi < endTi && (types[nextTi] === TokenType.Comma || isSeparatorStart(types, nextTi, endTi))) {
                return ti;
            }
        }
    }

    return -1;
}

/**
 * Finds the `]` that ends an IPv6 address, e.g. `[::1]`.
 *
 * @param types Token types.
 * @param startTi Token index after the `[`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `]`, or `-1` if the text is not an address.
 */
function findIpv6End(types: Uint8Array, startTi: number, endTi: number): number {
    let hasColon = false;

    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];
        if (type === TokenType.CloseSquare) {
            return hasColon ? ti : -1;
        }
        if (type === TokenType.Colon) {
            hasColon = true;
        } else if (type !== TokenType.Letter && type !== TokenType.Digit && type !== TokenType.Dot) {
            return -1;
        }
    }

    return -1;
}

/**
 * Checks whether the rule is complete if a modifier list ends at a `]`: only a
 * valid domain list can stand between the `]` and a cosmetic separator.
 *
 * @param ctx Parser context.
 * @param closeTi Token index of the `]`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Whether the list can end at the `]`.
 */
function isCompleteListEnd(ctx: ParserContext, closeTi: number, endTi: number): boolean {
    const { types } = ctx;
    const domainsTi = skipWs(ctx, closeTi + 1, endTi);
    let isDomainStart = true;

    for (let ti = domainsTi; ti < endTi; ti += 1) {
        const type = types[ti];

        if (isSeparatorStart(types, ti, endTi)) {
            return ti === domainsTi || !isDomainStart;
        }

        if (isDomainStart && (type === TokenType.Slash || type === TokenType.OpenSquare)) {
            ti = type === TokenType.Slash
                ? findRegexDomainEnd(ctx, ti + 1, endTi)
                : findIpv6End(types, ti + 1, endTi);
            if (ti === -1) {
                return false;
            }
            isDomainStart = false;
        } else if (type === TokenType.Comma) {
            if (isDomainStart) {
                return false;
            }
            isDomainStart = true;
        } else if (!isDomainListToken(type)) {
            return false;
        } else if (type !== TokenType.Tilde && type !== TokenType.Whitespace) {
            isDomainStart = false;
        }
    }

    return false;
}

/**
 * Finds the first `]` that can end the list, e.g. the second one in
 * `[$path=/a]/b]example.com##.ad`.
 *
 * @param ctx Parser context.
 * @param closeTi Token index of the first unescaped `]`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `]`. If the rule is not complete after any `]`
 * before the cosmetic separator, this is the first one.
 */
function findCompleteListEnd(ctx: ParserContext, closeTi: number, endTi: number): number {
    const { types } = ctx;

    for (let ti = closeTi; ti < endTi && !isSeparatorStart(types, ti, endTi); ti += 1) {
        if (types[ti] === TokenType.CloseSquare && isCompleteListEnd(ctx, ti, endTi)) {
            return ti;
        }
    }

    return closeTi;
}

/**
 * Finds the first `]` in a value that can end the list, if the value is a plain
 * path and not a regexp, e.g. the first one in
 * `[$path=/page]example.com#%#a.split(/,/)[0], $$(".b")`.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the `/` that starts the value.
 * @param closingTi Token index of the `/` that ends the value as a regexp.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `]`, or `-1` if there is none.
 */
function findPlainPathListEnd(ctx: ParserContext, slashTi: number, closingTi: number, endTi: number): number {
    const { types } = ctx;
    let depth = 0;

    for (let ti = slashTi + 1; ti < closingTi; ti += 1) {
        if (types[ti] === TokenType.OpenSquare) {
            depth += 1;
        } else if (types[ti] === TokenType.CloseSquare) {
            if (depth > 0) {
                depth -= 1;
            } else if (isCompleteListEnd(ctx, ti, endTi)) {
                return ti;
            }
        }
    }

    return -1;
}

/**
 * Checks whether a modifier can have a plain value that starts with a `/`. For
 * other modifiers, this `/` always starts a regexp.
 *
 * @param source Source text.
 * @param start Start of the modifier name.
 * @param end Exclusive end of the modifier name.
 *
 * @returns Whether the modifier is `$path` or `$url`.
 */
function canHavePlainPath(source: string, start: number, end: number): boolean {
    return PATH_MODIFIERS.some((name) => name.length === end - start && source.startsWith(name, start));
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
 * AdGuard modifier lists escape the `]` of a value. An unescaped one belongs to
 * the value only if the rule is not complete without it. So the path is `/a` in
 * `[$path=/a]b##c/]example.com##.ad`, and a regexp in `[$path=/a]b/]##.ad`.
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
    let isPath = false;
    let isItemStart = false;
    const search: ListSearch = { passed: {}, lastListEndTi: null };

    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];

        if (type === TokenType.Slash) {
            const closingTi = isItemStart ? findRegexValueEnd(ctx, ti, endTi, form, search) : NOT_REGEX;
            if (closingTi !== NOT_REGEX) {
                const listEndTi = isPath ? findPlainPathListEnd(ctx, ti, closingTi, endTi) : -1;
                if (listEndTi !== -1) {
                    return listEndTi;
                }
                ti = closingTi;
            }
            isItemStart = false;
        } else if (type === TokenType.OpenSquare) {
            depth += 1;
            isItemStart = false;
        } else if (type === TokenType.CloseSquare) {
            depth -= 1;
            if (depth === 0) {
                return findCompleteListEnd(ctx, ti, endTi);
            }
            isItemStart = false;
        } else if (type === TokenType.Comma) {
            nameTi = ti + 1;
            isItemStart = false;
        } else if (type === TokenType.EqualsSign && nameTi !== -1) {
            const nameStartTi = types[nameTi] === TokenType.Tilde ? nameTi + 1 : nameTi;
            const nameStart = tokenStart(ctx, nameStartTi);
            form = getModifierValueForm(source, nameStart, tokenStart(ctx, ti));
            isPath = canHavePlainPath(source, nameStart, tokenStart(ctx, ti));
            nameTi = -1;
            isItemStart = true;
        } else if (nameTi === -1) {
            isItemStart = isBeforeItem(type, form)
                || (isItemStart && (type === TokenType.Tilde || type === TokenType.Whitespace));
        }
    }

    return -1;
}
