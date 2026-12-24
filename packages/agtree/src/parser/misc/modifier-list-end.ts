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
 *   `/a]b##c/` in `[$domain=/a]b##c/]##.ad`. This does not hold for `$path` and
 *   `$url`, because a plain path starts with a `/` too.
 */

import { TokenType } from '../../tokenizer/token-types';
import { RegexLiteralFinder } from '../../utils/regex-pattern';
import type { ParserContext } from '../context';
import { endsRegexDomain, tokenStart } from '../context';
import { isSeparatorStart } from '../cosmetic-separator';

/**
 * Modifiers whose value can be a plain path, e.g. `$path=/page`.
 */
const PATH_MODIFIERS = ['path', 'url'];

/**
 * Tells for each `]` of the rule whether the list can end there, see
 * {@link markListEnds}. Reused, so the search does not allocate.
 */
let canEndList = new Uint8Array(256);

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
    if (canEndList.length < endTi) {
        canEndList = new Uint8Array(endTi * 2);
    }

    let lastTi = -1;
    // Whether only domains stand between the current token and a separator
    let isInDomains = false;
    // The same for the place after a regexp domain or an address, if the current
    // token is in one
    let isInRegex = false;
    let isInRegexClass = false;
    let isAddress = false;

    for (let ti = endTi - 1; ti >= startTi; ti -= 1) {
        const type = types[ti];

        switch (type) {
            case TokenType.HashMark:
            case TokenType.DollarSign:
                isInDomains ||= isSeparatorStart(types, ti, endTi);
                break;
            case TokenType.Slash:
                isInDomains ||= isInRegex && isBeforeDomain(types[ti - 1]);
                if (endsRegexDomain(ctx, ti, endTi)) {
                    isInRegex = isInDomains;
                }
                break;
            case TokenType.OpenSquare:
                isInDomains ||= isAddress && isBeforeDomain(types[ti - 1]);
                isInRegex = isInRegexClass;
                break;
            case TokenType.CloseSquare:
                canEndList[ti] = Number(isInDomains);
                if (isInDomains && lastTi === -1) {
                    lastTi = ti;
                }
                isAddress = isInDomains;
                isInDomains = false;
                isInRegexClass = isInRegex;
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

    finder.reset();
    // Token index of the current modifier
    let modifierTi = startTi;
    // Whether the current token is in a value that can be a plain path
    let isPath = false;

    for (let ti = startTi; ti < lastTi; ti += 1) {
        const type = types[ti];

        if (type === TokenType.CloseSquare && canEndList[ti] === 1) {
            return ti;
        }

        if (type === TokenType.Comma) {
            modifierTi = ti + 1;
            isPath = false;
        } else if (type === TokenType.EqualsSign && !isPath) {
            isPath = PATH_MODIFIERS.includes(source.slice(tokenStart(ctx, modifierTi), tokenStart(ctx, ti)));
        } else if (type === TokenType.Slash && !isPath && isBeforeItem(types[ti - 1])) {
            // A `/` after the last possible end belongs to the body
            const closing = finder.findClosingSlash(source, ends[ti], tokenStart(ctx, lastTi));
            while (ends[ti] <= closing) {
                ti += 1;
            }
        }
    }

    return lastTi;
}
