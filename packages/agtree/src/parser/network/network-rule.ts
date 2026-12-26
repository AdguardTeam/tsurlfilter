/* eslint-disable no-bitwise */
/* eslint-disable no-param-reassign */

/**
 * @file Network rule parser.
 *
 * The parser fills a reusable Int32Array with structural indices into
 * the source string. The pattern and the modifiers are not copied.
 * The layout of the array is described in `constants.ts`.
 */

import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import { CHAR_BACKSLASH } from '../../tokenizer/char-codes';
import { TokenType } from '../../tokenizer/token-types';
import { isRegexPattern } from '../../utils/regex-pattern';
import {
    collectRegexValueRegions,
    findRegexValueRegion,
    isWholeRuleRegex,
    type RegexValueRegion,
} from '../../utils/regex-value-regions';
import type { ParserContext } from '../context';
import { regionEquals, skipWs, tokenStart } from '../context';
import { rejectWhitespace } from '../misc/modifier';
import { EMPTY_MODIFIER_LIST_ERROR, EMPTY_MODIFIER_NAME_ERROR, ModifierListParser } from '../misc/modifier-list';
import { isPotentialNetModifier } from '../misc/shared';
import type { StructuralParser } from '../types';

import {
    NO_VALUE,
    NR_FLAG_EXCEPTION,
    NR_FLAG_PATTERN_REGEX,
    NR_FLAGS_OFFSET,
    NR_MIN_DATA_SLOTS,
    NR_MODIFIER_COUNT_OFFSET,
    NR_MODIFIER_RECORDS_OFFSET,
    NR_PATTERN_END_OFFSET,
    NR_PATTERN_START_OFFSET,
    NR_SEPARATOR_INDEX_OFFSET,
} from './constants';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Helper Functions
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Finds the last `$` in a range of tokens.
 *
 * The search stops at the start of the rule. `lastIndexOf` would go on
 * through the whole token buffer if the rule has no `$`.
 *
 * @param types Token types.
 * @param startTi First token index of the search.
 * @param endTi Exclusive end of the search.
 *
 * @returns Token index of the `$`, or `-1` if there is none.
 */
function findLastDollar(types: Uint8Array, startTi: number, endTi: number): number {
    for (let ti = endTi - 1; ti >= startTi; ti -= 1) {
        if (types[ti] === TokenType.DollarSign) {
            return ti;
        }
    }

    return -1;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Network Rule Parser
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Parser for network rules.
 *
 * Top of the parser chain. Delegates to
 * {@link ModifierListParser} → modifier parser → value parser.
 */
export class NetworkRuleParser implements StructuralParser {
    /**
     * Minimum `ctx.data` slots required by this parser with the default
     * modifier capacity.
     *
     * @see {@link NR_MIN_DATA_SLOTS}
     */
    public static readonly MIN_DATA_SLOTS = NR_MIN_DATA_SLOTS;

    /**
     * Returns `true` if the parsed rule is an exception rule (`@@`).
     *
     * @param data Preparsed data buffer.
     *
     * @returns Whether the rule is an exception.
     */
    public static isException(data: Int32Array): boolean {
        return (data[NR_FLAGS_OFFSET] & NR_FLAG_EXCEPTION) !== 0;
    }

    /**
     * Returns `true` if the parsed rule has a modifier separator `$`.
     *
     * @param data Preparsed data buffer.
     *
     * @returns Whether a separator was found.
     */
    public static hasSeparator(data: Int32Array): boolean {
        return data[NR_SEPARATOR_INDEX_OFFSET] !== NO_VALUE;
    }

    /**
     * Returns the source index where the pattern starts.
     *
     * @param data Preparsed data buffer.
     *
     * @returns Source start index.
     */
    public static getPatternStart(data: Int32Array): number {
        return data[NR_PATTERN_START_OFFSET];
    }

    /**
     * Returns the source index where the pattern ends (exclusive).
     *
     * @param data Preparsed data buffer.
     *
     * @returns Source end index (exclusive).
     */
    public static getPatternEnd(data: Int32Array): number {
        return data[NR_PATTERN_END_OFFSET];
    }

    /**
     * Returns the source index of the `$` separator, or `NO_VALUE` if none.
     *
     * @param data Preparsed data buffer.
     *
     * @returns Separator source index or `NO_VALUE`.
     */
    public static getSeparatorIndex(data: Int32Array): number {
        return data[NR_SEPARATOR_INDEX_OFFSET];
    }

    /**
     * Checks whether the pattern equals a given string, without allocation.
     *
     * @param source Original source string.
     * @param data Preparsed data buffer.
     * @param target String to compare against.
     *
     * @returns `true` if the pattern matches the target exactly.
     */
    public static patternEquals(source: string, data: Int32Array, target: string): boolean {
        return regionEquals(source, data[NR_PATTERN_START_OFFSET], data[NR_PATTERN_END_OFFSET], target);
    }

    /**
     * Extracts the pattern as a string from the source.
     *
     * @param source Original source string.
     * @param data Preparsed data buffer.
     *
     * @returns Pattern substring.
     */
    public static getPattern(source: string, data: Int32Array): string {
        return source.slice(data[NR_PATTERN_START_OFFSET], data[NR_PATTERN_END_OFFSET]);
    }

    /**
     * Preparses a network rule from tokenizer output.
     *
     * Fills `ctx.data` (Int32Array) with structural indices into the source
     * string. The pattern and the modifiers are not copied.
     *
     * @param ctx Parser context (must be initialized via `initParserContext`).
     * @param startTi Inclusive start token index. Defaults to 0.
     * @param endTi Exclusive end token index. Defaults to ctx.tokenCount.
     * @param dataOffset Offset within ctx.data to write output. Defaults to 0.
     */
    public static parse(ctx: ParserContext, startTi = 0, endTi = ctx.tokenCount, dataOffset = 0): void {
        const { types, ends, source } = ctx;
        const d = ctx.data;

        let ti = skipWs(ctx, startTi, endTi);
        let flags = 0;

        // Check for @@ exception marker
        if (
            ti + 1 < endTi
            && types[ti] === TokenType.AtSign
            && types[ti + 1] === TokenType.AtSign
        ) {
            flags |= NR_FLAG_EXCEPTION;
            ti += 2;
        }

        // Pattern starts here (source index)
        const patternStartIdx = tokenStart(ctx, ti);

        const ruleEndIdx = ti < endTi ? ends[endTi - 1] : patternStartIdx;
        const isWholeRegex = ti < endTi && types[ti] === TokenType.Slash
            && isWholeRuleRegex(source, patternStartIdx, ruleEndIdx);
        // A `$` in a rule that is one regexp belongs to the regexp
        const lastDollarTi = isWholeRegex ? -1 : findLastDollar(types, ti, endTi);
        const sepTi = NetworkRuleParser.findNetSeparator(ctx, ti, endTi, lastDollarTi);

        const separatorSourceIdx = sepTi !== -1 ? tokenStart(ctx, sepTi) : NO_VALUE;
        const patternEndIdx = sepTi !== -1 ? separatorSourceIdx : ruleEndIdx;
        const isRegex = isWholeRegex || isRegexPattern(source, patternStartIdx, patternEndIdx);

        d[dataOffset + NR_FLAGS_OFFSET] = isRegex ? flags | NR_FLAG_PATTERN_REGEX : flags;
        d[dataOffset + NR_PATTERN_START_OFFSET] = patternStartIdx;
        d[dataOffset + NR_PATTERN_END_OFFSET] = patternEndIdx;
        d[dataOffset + NR_SEPARATOR_INDEX_OFFSET] = separatorSourceIdx;

        // Parse modifiers (if separator found)
        if (sepTi !== -1) {
            if (sepTi > ti) {
                rejectWhitespace(ctx, sepTi - 1, sepTi);
            }
            ModifierListParser.parse(ctx, sepTi + 1, dataOffset + NR_MODIFIER_RECORDS_OFFSET, dataOffset, endTi);
        } else {
            d[dataOffset + NR_MODIFIER_COUNT_OFFSET] = 0;

            // No separator was found, but a non-regex rule can still end with
            // a `$` that only pretends to start a modifier list
            // (`||example.com^$`, `||example.com^$,`, `||example.com^$~`). 4.x
            // rejects those as an empty modifier list; accepting them swallowed
            // the `$` into the pattern (F-027). Dollar signs in regex patterns
            // belong to the pattern, including inside character classes.
            if (!isRegex && lastDollarTi !== -1) {
                const after = skipWs(ctx, lastDollarTi + 1, endTi);
                if (after >= endTi) {
                    throw new AdblockSyntaxError(
                        EMPTY_MODIFIER_LIST_ERROR,
                        tokenStart(ctx, lastDollarTi),
                        ends[lastDollarTi],
                    );
                }
                if (types[after] === TokenType.Comma || types[after] === TokenType.Tilde) {
                    throw new AdblockSyntaxError(
                        EMPTY_MODIFIER_NAME_ERROR,
                        tokenStart(ctx, after),
                        ends[after],
                    );
                }
            }

            // `@@` alone has neither a pattern nor modifiers.
            if (patternEndIdx <= patternStartIdx) {
                throw new AdblockSyntaxError(
                    'Network rule must have a pattern or modifiers',
                    tokenStart(ctx, Math.max(0, startTi)),
                    ends[Math.max(0, endTi - 1)],
                );
            }
        }
    }

    /**
     * Finds the separator (`$`) of the modifier list: the last `$` that can start
     * a list and is not inside of a regexp value.
     *
     * @param ctx Parser context.
     * @param startTi First token index of the pattern.
     * @param endTi Exclusive end of the rule.
     * @param lastDollarTi Token index of the last `$` of the rule, or `-1`.
     *
     * @returns Token index of the separator, or `-1` if there is none.
     */
    private static findNetSeparator(
        ctx: ParserContext,
        startTi: number,
        endTi: number,
        lastDollarTi: number,
    ): number {
        const { types, ends, source } = ctx;
        let regions: readonly RegexValueRegion[] | null = null;
        let ti = lastDollarTi;

        while (ti !== -1) {
            const offset = tokenStart(ctx, ti);
            const previousTi = findLastDollar(types, startTi, ti);

            // A `$` after a backslash is never the separator, e.g. in `/^\\$ja=/`
            if (source.charCodeAt(offset - 1) !== CHAR_BACKSLASH && isPotentialNetModifier(ctx, ti + 1, endTi)) {
                // A regexp value stands in a modifier list, so the first `$` is
                // never inside of one. Nearly all rules with a `$` have only one.
                if (previousTi === -1) {
                    return ti;
                }

                // Both searches run once, because they would be quadratic for a rule
                // with many `$`
                if (regions === null) {
                    // A regexp value ends with a `/`, so a `$` without a `/` after
                    // it is the separator, e.g. in `/\.js$/$script`
                    if (types.lastIndexOf(TokenType.Slash, endTi - 1) < ti) {
                        return ti;
                    }

                    // The source can be a whole filter list, so read only the rule
                    regions = collectRegexValueRegions(source, tokenStart(ctx, startTi), ends[endTi - 1]);
                }

                if (findRegexValueRegion(regions, offset) === undefined) {
                    return ti;
                }
            }

            ti = previousTi;
        }

        return -1;
    }
}
