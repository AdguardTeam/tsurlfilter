/* eslint-disable no-param-reassign */

/**
 * @file Domain list parser - shared infrastructure for parsing domain lists.
 *
 * Handles both comma-separated (cosmetic rules) and pipe-separated (network
 * modifier values) domain lists. Supports regex domains with embedded separators.
 *
 * Zero allocations: only writes integer offsets into ctx.data.
 */

import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import { REGION_DOMAINS } from '../../errors/capacity-overflow-error';
import { TokenType } from '../../tokenizer/token-types';
import { LIST_PARSE_ERROR_PREFIX } from '../../utils/constants';
import { skipRegexFlags } from '../../utils/regex-pattern';
import type { ParserContext } from '../context';
import {
    CTX_STATUS_HARD_CAP,
    CTX_STATUS_OVERFLOW,
    DATA_HEADER_SIZE,
    domainRecordsOffset,
    growCtxRegion,
    skipWs,
    skipWsBack,
    tokenStart,
} from '../context';
import {
    CR_DOMAIN_COUNT,
    DEFAULT_DOMAIN_CAPACITY,
    DEFAULT_MODIFIER_CAPACITY,
    DOMAIN_FIELD_FLAGS,
    DOMAIN_FIELD_VALUE_END,
    DOMAIN_FIELD_VALUE_START,
    DOMAIN_FLAG_EXCEPTION,
    DOMAIN_RECORD_STRIDE,
    MAX_MODIFIER_RECORD_STRIDE,
} from '../cosmetic/constants';
import type { StructuralParser } from '../types';

/**
 * Preparsing for domain lists (comma or pipe separated).
 *
 * Scans token stream for separator tokens, handles regex domains with embedded
 * separators inside [], {}, (), and writes domain records to ctx.data.
 */
export class DomainListParser implements StructuralParser {
    /**
     * Minimum number of `ctx.data` slots for the default capacity.
     */
    public static readonly MIN_DATA_SLOTS = DATA_HEADER_SIZE
        + DEFAULT_MODIFIER_CAPACITY * MAX_MODIFIER_RECORD_STRIDE
        + DEFAULT_DOMAIN_CAPACITY * DOMAIN_RECORD_STRIDE;

    /**
     * Preparse a domain list from the token stream.
     *
     * White space can stand only before the first item, unless
     * `allowWhitespace` is set.
     *
     * @param ctx Parser context.
     * @param startTi Start token index (inclusive).
     * @param endTi End token index (exclusive).
     * @param separatorType TokenType.Comma or TokenType.Pipe.
     * @param allowRegex Whether an item can be a regexp literal. Domain lists
     * allow it, app, method and stealth-option lists do not.
     * @param allowWhitespace Whether white space can stand inside and around the
     * items. Application names can contain a space.
     * @param allowTilde Whether an item can contain a `~`. Application names can.
     *
     * @throws {AdblockSyntaxError} If the list has an empty item, a misplaced
     * exception marker, white space, or an unclosed regexp literal.
     */
    public static parse(
        ctx: ParserContext,
        startTi: number,
        endTi: number,
        separatorType: TokenType.Comma | TokenType.Pipe,
        allowRegex = true,
        allowWhitespace = false,
        allowTilde = false,
    ): void {
        const { types } = ctx;
        let domainCount = 0;
        let itemStartTi = skipWs(ctx, startTi, endTi);

        // Empty domain list is valid (no domains)
        if (itemStartTi >= endTi) {
            ctx.data[CR_DOMAIN_COUNT] = 0;
            return;
        }

        if (types[itemStartTi] === separatorType) {
            throw DomainListParser.error(
                ctx,
                LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                itemStartTi,
                itemStartTi,
            );
        }

        let recordsOffset = domainRecordsOffset(ctx);

        while (itemStartTi < endTi) {
            // Find the end of this item (next separator or endTi)
            let itemEndTi = itemStartTi;
            let isInClass = false;
            let parenDepth = 0;
            let braceDepth = 0;
            let inRegex = false;
            // A real separator seen while the item is still inside its regexp
            // literal means that the literal is unclosed if no closing
            // delimiter is found before the end of the value.
            let hasUnescapedSeparator = false;
            let whitespaceTi = -1;
            let doubleSeparatorTi = -1;

            // Check if this item is a regex domain. A negated regex domain
            // starts with `~`, so skip the exception marker and whitespace
            // before looking for the opening slash.
            let regexStartTi = itemStartTi;
            if (types[regexStartTi] === TokenType.Tilde) {
                DomainListParser.checkExceptionMarker(ctx, itemStartTi, endTi, separatorType);
                regexStartTi = skipWs(ctx, regexStartTi + 1, endTi);
            }

            if (allowRegex && regexStartTi < endTi && types[regexStartTi] === TokenType.Slash) {
                inRegex = true;
                itemEndTi = regexStartTi + 1;
            }

            // Scan forward to find item boundary
            while (itemEndTi < endTi) {
                const t = types[itemEndTi];

                // Skip escaped characters
                if (t === TokenType.Escaped) {
                    itemEndTi += 1;
                    continue;
                }

                if (inRegex) {
                    // An empty item is an error even if the literal is unclosed.
                    if (t === separatorType && types[itemEndTi + 1] === separatorType && itemEndTi + 1 < endTi) {
                        doubleSeparatorTi = itemEndTi;
                    }

                    // In a character class, only a `]` has a special meaning
                    if (isInClass) {
                        isInClass = t !== TokenType.CloseSquare;
                    } else if (t === TokenType.OpenSquare) {
                        isInClass = true;
                    } else if (t === TokenType.OpenParen) {
                        parenDepth += 1;
                    } else if (t === TokenType.CloseParen) {
                        parenDepth -= 1;
                    } else if (t === TokenType.OpenBrace) {
                        braceDepth += 1;
                    } else if (t === TokenType.CloseBrace) {
                        braceDepth -= 1;
                    } else if (t === separatorType && parenDepth === 0 && braceDepth === 0) {
                        // A real separator inside the literal. If no closing
                        // delimiter follows, the list is invalid rather than
                        // silently losing the rest of the items.
                        hasUnescapedSeparator = true;
                    } else if (t === TokenType.Slash && parenDepth === 0 && braceDepth === 0) {
                        // The closing delimiter is valid only when the
                        // separator or the end of the value follows it,
                        // optionally after a regexp flag suffix, e.g. the `i`
                        // in `/example/i`.
                        const afterFlagsTi = DomainListParser.skipFlagsAndWhitespace(ctx, itemEndTi, endTi);

                        if (afterFlagsTi >= endTi || types[afterFlagsTi] === separatorType) {
                            itemEndTi = afterFlagsTi;
                            inRegex = false;
                            continue;
                        }
                    }

                    // Inside regex at depth > 0, skip separator tokens
                    itemEndTi += 1;
                    continue;
                }

                // Not in regex - check for separator
                if (t === separatorType) {
                    // Found separator
                    break;
                }

                if (t === TokenType.Whitespace && whitespaceTi === -1) {
                    whitespaceTi = itemEndTi;
                } else if (!allowTilde && t === TokenType.Tilde && itemEndTi > itemStartTi) {
                    // A marker in an item means a missing separator, e.g. in
                    // `example.com~~example.org`
                    DomainListParser.checkExceptionMarker(ctx, itemEndTi, endTi, separatorType);
                }

                itemEndTi += 1;
            }

            if (inRegex) {
                if (doubleSeparatorTi !== -1) {
                    throw DomainListParser.error(
                        ctx,
                        LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                        doubleSeparatorTi,
                        doubleSeparatorTi + 1,
                    );
                }

                // A regexp literal without a closing delimiter is valid only as
                // the last item, e.g. `example.org|/a\/`. If a real separator
                // follows the item, the parser would silently drop the rest of
                // the list, so the list is syntactically invalid.
                if (hasUnescapedSeparator) {
                    throw DomainListParser.error(
                        ctx,
                        LIST_PARSE_ERROR_PREFIX.UNCLOSED_REGEXP_LITERAL,
                        regexStartTi,
                        endTi - 1,
                    );
                }
            }

            const lastNonWsTi = skipWsBack(ctx, itemEndTi - 1, itemStartTi);

            // Check for exception flag (~)
            let isException = false;
            let valueStartTi = itemStartTi;
            if (types[itemStartTi] === TokenType.Tilde) {
                isException = true;
                valueStartTi = itemStartTi + 1;
            }

            if (!allowWhitespace) {
                // White space inside a closed regexp literal belongs to it.
                const misplacedTi = whitespaceTi === -1 && lastNonWsTi + 1 < itemEndTi && !inRegex
                    ? lastNonWsTi + 1
                    : whitespaceTi;
                if (misplacedTi !== -1) {
                    throw DomainListParser.error(
                        ctx,
                        LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE,
                        misplacedTi,
                        misplacedTi,
                    );
                }
            }

            // Compute source positions
            const valueStart = tokenStart(ctx, valueStartTi);
            const valueEnd = ctx.ends[lastNonWsTi];

            // Check capacity
            if (domainCount >= ctx.maxDomains) {
                if (!ctx.grow) {
                    ctx.status = CTX_STATUS_OVERFLOW;
                    ctx.data[CR_DOMAIN_COUNT] = domainCount;
                    return;
                }
                if (!growCtxRegion(ctx, REGION_DOMAINS, domainCount + 1)) {
                    ctx.overflowRegion = REGION_DOMAINS;
                    ctx.status = CTX_STATUS_HARD_CAP;
                    ctx.data[CR_DOMAIN_COUNT] = domainCount;
                    return;
                }
                // ctx.data was replaced; recompute the (unchanged) domain region offset.
                // (Growing domains does NOT shift the domain start — only modifier growth
                // would do that — so domainRecordsOffset(ctx) returns the same value.)
                recordsOffset = domainRecordsOffset(ctx);
            }

            // Write domain record
            const recordBase = recordsOffset + domainCount * DOMAIN_RECORD_STRIDE;
            ctx.data[recordBase + DOMAIN_FIELD_VALUE_START] = valueStart;
            ctx.data[recordBase + DOMAIN_FIELD_VALUE_END] = valueEnd;
            ctx.data[recordBase + DOMAIN_FIELD_FLAGS] = isException ? DOMAIN_FLAG_EXCEPTION : 0;

            domainCount += 1;

            // Move to the next item.
            if (itemEndTi >= endTi) {
                break;
            }

            itemStartTi = skipWs(ctx, itemEndTi + 1, endTi);

            if (itemStartTi >= endTi) {
                throw DomainListParser.error(
                    ctx,
                    LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                    itemEndTi,
                    itemEndTi,
                );
            }
            if (types[itemStartTi] === separatorType) {
                throw DomainListParser.error(
                    ctx,
                    LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                    itemEndTi,
                    itemStartTi,
                );
            }
            if (!allowWhitespace && itemStartTi > itemEndTi + 1) {
                throw DomainListParser.error(
                    ctx,
                    LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE,
                    itemEndTi + 1,
                    itemEndTi + 1,
                );
            }
        }

        ctx.data[CR_DOMAIN_COUNT] = domainCount;
    }

    /**
     * Checks the token after an exception marker.
     *
     * @param ctx Parser context.
     * @param markerTi Token index of the `~`.
     * @param endTi End token index (exclusive).
     * @param separatorType Separator of the list.
     *
     * @throws {AdblockSyntaxError} If the marker has no item directly after it.
     */
    private static checkExceptionMarker(
        ctx: ParserContext,
        markerTi: number,
        endTi: number,
        separatorType: TokenType,
    ): void {
        const nextTi = markerTi + 1;

        if (nextTi >= endTi) {
            throw DomainListParser.error(ctx, LIST_PARSE_ERROR_PREFIX.NO_ITEM_AFTER_NEGATION, markerTi, markerTi);
        }

        switch (ctx.types[nextTi]) {
            case TokenType.Tilde:
                throw DomainListParser.error(ctx, LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION, markerTi, nextTi);
            case separatorType:
                throw DomainListParser.error(
                    ctx,
                    LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                    markerTi,
                    nextTi,
                );
            case TokenType.Whitespace:
                throw DomainListParser.error(
                    ctx,
                    LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                    markerTi,
                    nextTi,
                );
            default:
        }
    }

    /**
     * Creates a syntax error for a token range.
     *
     * @param ctx Parser context.
     * @param message Error message.
     * @param firstTi First token of the range.
     * @param lastTi Last token of the range (inclusive).
     *
     * @returns Syntax error.
     */
    private static error(
        ctx: ParserContext,
        message: string,
        firstTi: number,
        lastTi: number,
    ): AdblockSyntaxError {
        return new AdblockSyntaxError(message, tokenStart(ctx, firstTi), ctx.ends[lastTi]);
    }

    /**
     * Skips the flags directly after the closing delimiter of a regexp literal,
     * e.g. the `i` in `/example/i`, and the white space after them.
     *
     * @param ctx Parser context.
     * @param slashTi Token index of the closing delimiter.
     * @param endTi End token index (exclusive).
     *
     * @returns Token index of the first token after the literal.
     */
    private static skipFlagsAndWhitespace(ctx: ParserContext, slashTi: number, endTi: number): number {
        const { source, ends } = ctx;
        const flagsEnd = skipRegexFlags(source, ends[slashTi], ends[endTi - 1]);
        let ti = slashTi + 1;

        // Flags and other letters, e.g. `gz`, are one token
        while (ti < endTi && ends[ti] <= flagsEnd) {
            ti += 1;
        }

        return skipWs(ctx, ti, endTi);
    }
}
