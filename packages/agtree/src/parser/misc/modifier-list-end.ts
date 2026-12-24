/**
 * @file Finds the end of an AdGuard modifier list, e.g. `[$path=/page]`.
 *
 * The classifier and the cosmetic header parser use the same function, so a
 * cosmetic separator inside the list never splits the rule.
 *
 * AdGuard modifier lists escape the `]` of a value, but many rules do not. So the
 * list ends at the last unescaped `]` before the first cosmetic separator, e.g. at
 * the second one in `[$path=/a]b]example.com##.ad`. Regexps and IPv6 addresses need
 * more care:
 *
 * - A `]` in a domain does not end the list, e.g. in `[$path=/page]/[ab]/##.ad` and
 *   `[$path=/page][::1]##.ad`.
 * - A regexp value contains every `]` and separator before its closing `/`, e.g.
 *   `/a]b##c/` in `[$domain=/a]b##c/]##.ad`. The `/` closes the regexp only if the
 *   value or its item ends there, so `/page` is a plain value in
 *   `[$app=/page]/[ab]/##.ad`.
 * - This does not hold for `$path` and `$url`, because a plain path starts with a
 *   `/` too. So a separator after a `]` in their regexp ends the list, e.g. at the
 *   first `]` in `[$path=/[a]##b/]example.com##.ad`. The `]` must be escaped there.
 */

import { TokenType } from '../../tokenizer/token-types';
import { getModifierValueForm, ModifierValueForm } from '../../utils/modifier-value-form';
import { RegexLiteralFinder, skipRegexFlags } from '../../utils/regex-pattern';
import type { ParserContext } from '../context';
import {
    endsRegexDomain,
    lastNonWs,
    skipWs,
    tokenStart,
} from '../context';
import { isSeparatorStart } from '../cosmetic-separator';

/**
 * Modifiers whose value can be a plain path, e.g. `$path=/page`.
 */
const PATH_MODIFIERS = ['path', 'url'];

/**
 * Characters that can follow a regexp value and its flags.
 */
const AFTER_REGEX_VALUE = '],| \t';

/**
 * Largest number of flags that are read after a regexp. JavaScript has fewer flags,
 * and the limit keeps the search linear.
 */
const MAX_FLAGS = 10;

/**
 * How a `]` can end the list.
 */
enum ListEnd {
    /**
     * It cannot.
     */
    None = 0,

    /**
     * Domains and a separator follow.
     */
    Valid = 1,

    /**
     * The same, but one of the domains is a regexp without a closing `/`.
     */
    UnclosedRegex = 2,
}

/**
 * Finds the end of a regexp. Reused, so the search does not allocate.
 */
const finder = new RegexLiteralFinder();

/**
 * Checks whether a regexp or an IPv6 address after a token is a domain.
 *
 * @param type Type of the token before the domain.
 *
 * @returns Whether a domain starts after the token.
 */
function isBeforeDomain(type: TokenType): boolean {
    return type === TokenType.CloseSquare
        || type === TokenType.Comma
        || type === TokenType.Tilde
        || type === TokenType.Whitespace;
}

/**
 * Checks whether a `/` after a token starts a regexp, if it stands in a value.
 *
 * @param type Type of the token before the `/`.
 *
 * @returns Whether an item of the value starts after the token.
 */
function isBeforeItem(type: TokenType): boolean {
    return type === TokenType.EqualsSign
        || type === TokenType.Pipe
        || type === TokenType.Colon
        || type === TokenType.Tilde
        || type === TokenType.Whitespace;
}

/**
 * Checks whether a value or its item ends after a regexp.
 *
 * @param source Source text.
 * @param closing Offset of the `/` that closes the regexp.
 *
 * @returns Whether the item ends after the regexp and its flags.
 */
function isRegexItemEnd(source: string, closing: number): boolean {
    const flagsEnd = skipRegexFlags(source, closing + 1, Math.min(closing + 1 + MAX_FLAGS, source.length));
    return flagsEnd < source.length && AFTER_REGEX_VALUE.includes(source[flagsEnd]);
}

/**
 * Checks whether an IPv6 address can contain a token.
 *
 * @param type Token type.
 *
 * @returns Whether the token can stand between the `[` and the `]` of an address.
 */
function isInAddress(type: TokenType): boolean {
    return type === TokenType.Letter
        || type === TokenType.Digit
        || type === TokenType.Dot
        || type === TokenType.Colon;
}

/**
 * Checks whether a `=` belongs to a modifier that is not the first one of a list.
 *
 * @param types Token types.
 * @param ti Token index of the `=`.
 *
 * @returns Whether `,name=` or `,~name=` ends at the token.
 */
function isNextModifier(types: Uint8Array, ti: number): boolean {
    return types[ti - 1] === TokenType.Letter
        && types[types[ti - 2] === TokenType.Tilde ? ti - 3 : ti - 2] === TokenType.Comma;
}

/**
 * Finds every `]` that is the last one before a cosmetic separator, apart from the
 * ones in domains.
 *
 * This depends only on the text to the right of the `]`, so one pass from right to
 * left is enough.
 *
 * @param ctx Parser context.
 * @param startTi Token index after the opening `[$`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the last such `]`, or `-1` if there is none.
 */
function markListEnds(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types } = ctx;
    if (ctx.listEnds.length < endTi) {
        ctx.listEnds = new Uint8Array(endTi * 2);
    }
    const { listEnds } = ctx;

    let lastTi = -1;
    // Whether only domains stand between the current token and a separator
    let isInDomains = false;
    // The same for the place after a regexp domain or an address, if the current
    // token is in one
    let isInRegex = false;
    let isInRegexClass = false;
    // Whether a separator stands in that regexp. The regexp can also be a part of
    // the body, e.g. `/]b.com#%#a.split(/` in
    // `[$path=/a[0-9]/]b.com#%#a.split(/,/); $$('b')`. So it must not have a `]`
    // outside of a character class.
    let hasSeparator = false;
    let isAddress = false;
    // Whether a domain starts with a `/` and has no closing `/`
    let hasUnclosedRegex = false;
    // The same for the text after the regexp that the current token is in
    let hasUnclosedRegexAfter = false;

    for (let ti = endTi - 1; ti >= startTi; ti -= 1) {
        const type = types[ti];

        switch (type) {
            case TokenType.HashMark:
            case TokenType.DollarSign:
                if (isSeparatorStart(types, ti, endTi)) {
                    isInDomains = true;
                    hasSeparator = true;
                    hasUnclosedRegex = false;
                }
                break;
            case TokenType.Slash: {
                const isClosing = isInDomains && endsRegexDomain(ctx, ti, endTi);
                const wasUnclosed: boolean = hasUnclosedRegex;
                if (isBeforeDomain(types[ti - 1])) {
                    if (isInRegex) {
                        // The regexp starts here
                        isInDomains = true;
                        isInRegex = false;
                        hasUnclosedRegex = hasUnclosedRegexAfter;
                    } else {
                        hasUnclosedRegex = true;
                    }
                }
                if (isClosing) {
                    isInRegex = true;
                    hasSeparator = false;
                    hasUnclosedRegexAfter = wasUnclosed;
                }
                break;
            }
            case TokenType.EqualsSign:
                // The text is still in the list, e.g. in `[$path=/[a],domain=/b##c/]##.ad`
                isInDomains &&= !isNextModifier(types, ti);
                break;
            case TokenType.OpenSquare:
                isInDomains ||= isAddress && isBeforeDomain(types[ti - 1]);
                isInRegex = isInRegexClass;
                break;
            case TokenType.CloseSquare:
                if (isInDomains) {
                    listEnds[ti] = hasUnclosedRegex ? ListEnd.UnclosedRegex : ListEnd.Valid;
                } else {
                    listEnds[ti] = ListEnd.None;
                }
                if (isInDomains && lastTi === -1) {
                    lastTi = ti;
                }
                isAddress = isInDomains;
                isInDomains = false;
                isInRegexClass = isInRegex;
                isInRegex &&= !hasSeparator;
                break;
            default:
        }

        isAddress &&= type === TokenType.CloseSquare || isInAddress(type);
    }

    return lastTi;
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
 * Finds the `]` that closes an AdGuard modifier list. The comment at the top of this
 * file tells which one it is.
 *
 * @param ctx Parser context.
 * @param startTi Token index after the opening `[$`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `]`, or `-1` if the list is not closed or the rule has no
 * cosmetic separator after it.
 */
export function findAdgModifierListEnd(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types, source, ends } = ctx;
    const lastTi = markListEnds(ctx, startTi, endTi);
    const { listEnds } = ctx;

    finder.reset();
    // Token index of the name of the current modifier
    let nameTi = startTi;
    // Whether the current token is in a value that can be a plain path
    let isPath = false;
    // Whether text can follow the regexp of the value, e.g. in `$replace=/a/b/`
    let isReplace = false;
    // Position of the last `/` that did not close a regexp. Many values can have the
    // same one, so the text before it is read only once.
    let refused = -1;

    for (let ti = startTi; ti < lastTi; ti += 1) {
        const type = types[ti];

        if (type === TokenType.CloseSquare && listEnds[ti] !== ListEnd.None) {
            return ti;
        }

        if (type === TokenType.Comma) {
            nameTi = ti + 1;
            isPath = false;
        } else if (type === TokenType.EqualsSign && nameTi !== -1) {
            nameTi = skipWs(ctx, nameTi, ti);
            if (types[nameTi] === TokenType.Tilde) {
                nameTi = skipWs(ctx, nameTi + 1, ti);
            }
            const nameStart = tokenStart(ctx, nameTi);
            const lastNameTi = lastNonWs(ctx, nameTi, ti);
            const nameEnd = lastNameTi === -1 ? nameStart : ends[lastNameTi];
            isPath = PATH_MODIFIERS.includes(source.slice(nameStart, nameEnd));
            isReplace = getModifierValueForm(source, nameStart, nameEnd) === ModifierValueForm.Replace;
            nameTi = -1;
        } else if (type === TokenType.Slash && !isPath && isBeforeItem(types[ti - 1])) {
            // A `/` after the last possible end belongs to the body
            const closing = finder.findClosingSlash(source, ends[ti], tokenStart(ctx, lastTi));
            if (closing !== -1 && closing !== refused && (isReplace || isRegexItemEnd(source, closing))) {
                let nextTi = ti + 1;
                let isInClass = false;
                while (ends[nextTi] <= closing) {
                    if (types[nextTi] === TokenType.OpenSquare) {
                        isInClass = true;
                    } else if (types[nextTi] === TokenType.CloseSquare) {
                        isInClass = false;
                    }
                    nextTi += 1;
                }
                // The value is not a regexp if a class is not closed, or if the text after it
                // cannot be the domains. So `/p` is a plain value in
                // `[$app=/p]a.com#%#f(a[1], /]/ , '##')`.
                const afterTi = skipWs(ctx, types[nextTi + 1] === TokenType.Letter ? nextTi + 2 : nextTi + 1, lastTi);
                if (!isInClass && !(types[afterTi] === TokenType.CloseSquare
                    && listEnds[afterTi] === ListEnd.UnclosedRegex)) {
                    ti = nextTi;
                } else {
                    refused = closing;
                }
            }
        }
    }

    return lastTi;
}
