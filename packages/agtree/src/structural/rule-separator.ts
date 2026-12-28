/**
 * @file Finds the cosmetic separator of a rule.
 *
 * {@link findCosmeticSeparator} finds the first separator characters. This file
 * skips the ones that belong to an AdGuard modifier list, to a regexp domain or
 * to the regexp value of a network rule modifier.
 */

import { isRegexValueEnd, isStepEnd, skipRegexFlags } from '../shared/regex-pattern';
import { TokenType } from '../tokenizer/token-types';

import type { ParserContext } from './context';
import {
    endsRegexDomain,
    findLastToken,
    skipWs,
    tokenStart,
} from './context';
import { cosmeticSepStartIndex, findCosmeticSeparator } from './cosmetic/separator';
import { findAdgModifierListEnd, hasAdgModifierList } from './misc/modifier-list-end';
import { collectRegexValueRegions, findRegexValueRegion, type RegexValueRegion } from './network/regex-value-regions';

/**
 * Position in the domain list. The separators of a rule are checked in order,
 * so the search for the next one continues from here.
 */
interface DomainListPosition {
    /**
     * Token index to continue from.
     */
    ti: number;
    /**
     * Whether a domain starts at the token.
     */
    isDomainStart: boolean;
    /**
     * Whether a `[` can open a character class. A class that is never closed
     * makes the search read the whole rule, so this happens only once.
     */
    hasClasses: boolean;
}

/**
 * Reused, so there is no new object for each rule.
 */
const position: DomainListPosition = { ti: 0, isDomainStart: true, hasClasses: true };

/**
 * Finds the `/` that closes a regexp domain.
 *
 * A `/` in a character class does not close it, e.g. in `/a[/,##b]/##.ad`. If no
 * `/` outside of a class closes it, classes do not count.
 *
 * @param ctx Parser context.
 * @param startTi Token index after the opening `/`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `/`, or `-1` if there is none.
 */
function findRegexDomainEnd(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types } = ctx;
    let isInClass = false;
    let inClassTi = -1;

    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];
        if (type === TokenType.OpenSquare) {
            isInClass = position.hasClasses;
        } else if (type === TokenType.CloseSquare) {
            isInClass = false;
        } else if (type === TokenType.Slash && !(isInClass && inClassTi !== -1) && endsRegexDomain(ctx, ti, endTi)) {
            if (!isInClass) {
                return ti;
            }
            inClassTi = ti;
        }
    }

    if (inClassTi !== -1) {
        position.hasClasses = false;
    }
    return inClassTi;
}

/**
 * Finds the regexp domain that contains a separator, e.g. the one in
 * `/a##b/##.ad`. Moves the {@link position} forward.
 *
 * @param ctx Parser context.
 * @param sepTi Token index of the separator.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index after the regexp domain, or `-1` if the separator is not
 * inside of one.
 */
function skipRegexDomain(
    ctx: ParserContext,
    sepTi: number,
    endTi: number,
): number {
    const { types } = ctx;
    let { ti, isDomainStart } = position;

    while (ti < sepTi) {
        const type = types[ti];

        if (type === TokenType.Slash && isDomainStart) {
            const closingTi = findRegexDomainEnd(ctx, ti + 1, endTi);
            if (closingTi === -1) {
                // No later separator is inside of a regexp domain either
                position.ti = endTi;
                return -1;
            }
            if (closingTi > sepTi) {
                position.ti = closingTi + 1;
                position.isDomainStart = true;
                return closingTi + 1;
            }
            ti = closingTi;
        }

        isDomainStart = type === TokenType.Comma
            || (isDomainStart && (type === TokenType.Whitespace || type === TokenType.Tilde));
        ti += 1;
    }

    position.ti = ti;
    position.isDomainStart = isDomainStart;
    return -1;
}

/**
 * Finds the token after the closing `/` of a regexp value that contains a
 * separator, e.g. of the one in `||example.com^$removeparam=/a##b/`.
 *
 * @param ctx Parser context.
 * @param region Regexp value that contains the separator, if any.
 * @param sepTi Token index of the separator.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index after the closing `/` of the regexp value, or `-1` if there
 * is no region or the value does not end after it.
 */
function skipRegexValue(
    ctx: ParserContext,
    region: RegexValueRegion | undefined,
    sepTi: number,
    endTi: number,
): number {
    const { source, ends } = ctx;
    if (region === undefined) {
        return -1;
    }

    const end = ends[endTi - 1];
    const flagsEnd = skipRegexFlags(source, region[1], end);
    if (!isRegexValueEnd(source, flagsEnd, end) && !isStepEnd(source, flagsEnd, end)) {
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

    if (hasAdgModifierList(ctx, startTi, endTi)) {
        const listEndTi = findAdgModifierListEnd(ctx, startTi + 2, endTi);
        if (listEndTi !== -1) {
            domainsTi = skipWs(ctx, listEndTi + 1, endTi);
        }
    }

    let sep = findCosmeticSeparator(types, endTi, domainsTi);
    position.ti = domainsTi;
    position.isDomainStart = true;
    position.hasClasses = true;
    let regions: readonly RegexValueRegion[] | null = null;

    // A separator can belong to a regexp only if a `/` stands before it.
    while (sep !== -1) {
        const sepTi = cosmeticSepStartIndex(sep);
        if (findLastToken(ctx, domainsTi, sepTi, TokenType.Slash) === -1) {
            return sep;
        }

        let nextTi = skipRegexDomain(ctx, sepTi, endTi);
        if (nextTi !== -1) {
            domainsTi = nextTi;
        } else {
            regions ??= collectRegexValueRegions(ctx.source, tokenStart(ctx, startTi), ctx.ends[endTi - 1]);
            nextTi = skipRegexValue(ctx, findRegexValueRegion(regions, tokenStart(ctx, sepTi)), sepTi, endTi);
            if (nextTi === -1) {
                return sep;
            }
        }

        sep = findCosmeticSeparator(types, endTi, nextTi);
    }

    return -1;
}
