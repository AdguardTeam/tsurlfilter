/**
 * @file Finds the cosmetic separator of a rule.
 *
 * {@link findCosmeticSeparator} finds the first separator characters. This file
 * skips the ones that belong to an AdGuard modifier list, to a regexp domain or
 * to the regexp value of a network rule modifier.
 */

import { TokenType } from '../tokenizer/token-types';
import { isRegexValueEnd, skipRegexFlags } from '../utils/regex-pattern';
import { collectRegexValueRegions, type RegexValueRegion } from '../utils/regex-value-regions';

import type { ParserContext } from './context';
import { skipWs, tokenStart } from './context';
import { cosmeticSepStartIndex, findCosmeticSeparator } from './cosmetic-separator';
import { findAdgModifierListEnd, hasAdgModifierList } from './misc/modifier-list-end';

/**
 * Number of tokens in the longest cosmetic separator.
 */
const MAX_SEPARATOR_TOKENS = 5;

/**
 * Checks whether a token closes a regexp domain: a `/` before a `,` or a
 * cosmetic separator.
 *
 * @param types Token types.
 * @param ti Token index.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Whether the token closes a regexp domain.
 */
function endsRegexDomain(types: Uint8Array, ti: number, endTi: number): boolean {
    if (types[ti] !== TokenType.Slash || ti + 1 >= endTi) {
        return false;
    }
    if (types[ti + 1] === TokenType.Comma) {
        return true;
    }
    const sep = findCosmeticSeparator(types, Math.min(ti + 1 + MAX_SEPARATOR_TOKENS, endTi), ti + 1);
    return sep !== -1 && cosmeticSepStartIndex(sep) === ti + 1;
}

/**
 * Finds the regexp domain that contains a separator, e.g. the one in
 * `/a##b/##.ad`.
 *
 * @param ctx Parser context.
 * @param startTi Token index of the first token of the domain list.
 * @param sepTi Token index of the separator.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index after the regexp domain, or `-1` if the separator is not
 * inside of one.
 */
function skipRegexDomain(ctx: ParserContext, startTi: number, sepTi: number, endTi: number): number {
    const { types } = ctx;
    let isDomainStart = true;
    let ti = startTi;

    while (ti < sepTi) {
        const type = types[ti];

        if (type === TokenType.Slash && isDomainStart) {
            let closingTi = ti + 1;
            while (closingTi < endTi && !endsRegexDomain(types, closingTi, endTi)) {
                closingTi += 1;
            }
            if (closingTi >= endTi) {
                return -1;
            }
            if (closingTi > sepTi) {
                return closingTi + 1;
            }
            ti = closingTi;
        }

        isDomainStart = type === TokenType.Comma
            || (isDomainStart && (type === TokenType.Whitespace || type === TokenType.Tilde));
        ti += 1;
    }

    return -1;
}

/**
 * Finds the regexp value of a network rule modifier that contains a separator,
 * e.g. the one in `||example.com^$removeparam=/a##b/`.
 *
 * @param ctx Parser context.
 * @param regions Regexp value regions of the rule.
 * @param sepTi Token index of the separator.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index after the regexp value, or `-1` if the separator is not
 * inside of one.
 */
function skipRegexValue(
    ctx: ParserContext,
    regions: readonly RegexValueRegion[],
    sepTi: number,
    endTi: number,
): number {
    const { source, ends } = ctx;
    const separator = tokenStart(ctx, sepTi);
    const region = regions.find(([start, end]) => start < separator && separator < end);
    if (region === undefined) {
        return -1;
    }

    const end = ends[endTi - 1];
    if (!isRegexValueEnd(source, skipRegexFlags(source, region[1], end), end)) {
        return -1;
    }

    let ti = sepTi;
    while (ti < endTi && ends[ti] <= region[1]) {
        ti += 1;
    }
    return ti;
}

/**
 * Finds the cosmetic separator of a rule.
 *
 * @param ctx Parser context.
 * @param startTi Token index of the first token of the rule.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Packed separator as in {@link findCosmeticSeparator}, or `-1`.
 */
export function findRuleSeparator(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types } = ctx;
    let domainsTi = startTi;

    if (types[startTi] === TokenType.OpenSquare && hasAdgModifierList(ctx, startTi, endTi)) {
        const listEndTi = findAdgModifierListEnd(ctx, startTi + 2, endTi);
        if (listEndTi !== -1) {
            domainsTi = skipWs(ctx, listEndTi + 1, endTi);
        }
    }

    let sep = findCosmeticSeparator(types, endTi, domainsTi);
    let regions: readonly RegexValueRegion[] | null = null;

    // A separator can belong to a regexp only if a `/` stands before it.
    while (sep !== -1) {
        const sepTi = cosmeticSepStartIndex(sep);
        if (sepTi === domainsTi || types.lastIndexOf(TokenType.Slash, sepTi - 1) < domainsTi) {
            return sep;
        }

        let nextTi = skipRegexDomain(ctx, domainsTi, sepTi, endTi);
        if (nextTi !== -1) {
            domainsTi = nextTi;
        } else {
            regions ??= collectRegexValueRegions(ctx.source, tokenStart(ctx, startTi), ctx.ends[endTi - 1]);
            nextTi = skipRegexValue(ctx, regions, sepTi, endTi);
            if (nextTi === -1) {
                return sep;
            }
        }

        sep = findCosmeticSeparator(types, endTi, nextTi);
    }

    return -1;
}
