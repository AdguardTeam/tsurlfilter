/* eslint-disable no-bitwise */
/* eslint-disable no-param-reassign */

/**
 * @file Network rule parser.
 *
 * The parser fills a reusable Int32Array with structural indices into
 * the source string. No strings are allocated during preparsing.
 *
 * ## Network Rule Data Layout (Int32Array)
 *
 * Header fields (NR_HEADER_SIZE = 5):
 *   [0] flags           - Bit flags (FLAG_EXCEPTION, etc.)
 *   [1] patternStart    - Source index where pattern begins
 *   [2] patternEnd      - Source index where pattern ends (exclusive)
 *   [3] separatorIndex  - Source index of the '$' separator, or NO_VALUE (-1)
 *   [4] modifierCount   - Number of modifiers parsed.
 *
 * Modifier records (MOD_STRIDE = 5 each, starting at offset NR_HEADER_SIZE):
 *   [+0] nameStart      - Source index where modifier name begins
 *   [+1] nameEnd        - Source index where modifier name ends (exclusive)
 *   [+2] flags          - Modifier flags (MOD_FLAG_NEGATED, etc.)
 *   [+3] valueStart     - Source index where value begins, or NO_VALUE (-1)
 *   [+4] valueEnd       - Source index where value ends (exclusive), or NO_VALUE (-1).
 */

import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import { CHAR_BACKSLASH } from '../../tokenizer/char-codes';
import { TokenType } from '../../tokenizer/token-types';
import { collectRegexValueRegions, type RegexValueRegion } from '../../utils/regex-value-regions';
import type { ParserContext } from '../context';
import {
    lastNonWs,
    regionEquals,
    skipWs,
    tokenStart,
} from '../context';
import { ModifierListParser } from '../misc/modifier-list';
import { isRegexLiteral } from '../misc/regex-literal';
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
// Result Type
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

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
     * string. **No strings are allocated.**.
     *
     * @param ctx Parser context (must be initialized via `initParserContext`).
     * @param startTi Inclusive start token index. Defaults to 0.
     * @param endTi Exclusive end token index. Defaults to ctx.tokenCount.
     * @param dataOffset Offset within ctx.data to write output. Defaults to 0.
     */
    public static parse(ctx: ParserContext, startTi = 0, endTi = ctx.tokenCount, dataOffset = 0): void {
        const { types, ends } = ctx;
        const d = ctx.data;

        let ti = startTi;
        let flags = 0;

        ti = skipWs(ctx, ti, endTi);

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

        // A whole-rule regex cannot have a modifier separator, even when its
        // pattern contains modifier-like dollars such as `/foo$bar=baz/`.
        // Decide this before scanning for a separator. A regex with actual
        // modifiers is not a whole-rule regex, so its separator is still found.
        const lastRuleTi = lastNonWs(ctx, ti, endTi);
        const isWholeRuleRegex = lastRuleTi >= ti && isRegexLiteral(types, ti, lastRuleTi + 1);
        const sepTi = isWholeRuleRegex ? -1 : NetworkRuleParser.findNetSeparator(ctx, ti, endTi);

        // Trailing whitespace is not part of the pattern. The tokenizer groups
        // it into a single Whitespace token, so the last non-whitespace token
        // before the separator (or before the end of the rule) is the real
        // pattern end. Keeping the whitespace would make `hasSpaces()` in the
        // engine treat the rule as a host rule and reject it.
        const patternLimitTi = sepTi !== -1 ? sepTi : endTi;
        const lastPatternTi = lastNonWs(ctx, ti, patternLimitTi);
        const patternEndIdx = lastPatternTi >= 0
            ? ends[lastPatternTi]
            : patternStartIdx;
        const separatorSourceIdx = sepTi !== -1 ? tokenStart(ctx, sepTi) : NO_VALUE;

        d[dataOffset + NR_FLAGS_OFFSET] = flags;
        // Detect regex pattern from the same trimmed range as the pattern
        // bounds, so a trailing space does not change the pattern kind.
        const patternEndTi = lastPatternTi >= 0 ? lastPatternTi + 1 : ti;
        const isRegexPattern = isWholeRuleRegex || isRegexLiteral(types, ti, patternEndTi);
        if (isRegexPattern) {
            d[dataOffset + NR_FLAGS_OFFSET] = flags | NR_FLAG_PATTERN_REGEX;
        }
        d[dataOffset + NR_PATTERN_START_OFFSET] = patternStartIdx;
        d[dataOffset + NR_PATTERN_END_OFFSET] = patternEndIdx;
        d[dataOffset + NR_SEPARATOR_INDEX_OFFSET] = separatorSourceIdx;

        // Parse modifiers (if separator found)
        if (sepTi !== -1) {
            ModifierListParser.parse(ctx, sepTi + 1, dataOffset + NR_MODIFIER_RECORDS_OFFSET, dataOffset, endTi);
        } else {
            d[dataOffset + NR_MODIFIER_COUNT_OFFSET] = 0;

            // No separator was found, but a non-regex rule can still end with
            // a `$` that only pretends to start a modifier list
            // (`||example.com^$`, `||example.com^$,`, `||example.com^$~`). 4.x
            // rejects those as an empty modifier list; accepting them swallowed
            // the `$` into the pattern (F-027). Dollar signs in regex patterns
            // belong to the pattern, including inside character classes.
            if (!isRegexPattern) {
                for (let t = endTi - 1; t >= ti; t -= 1) {
                    if (types[t] !== TokenType.DollarSign) {
                        continue;
                    }

                    const after = skipWs(ctx, t + 1, endTi);
                    if (after >= endTi) {
                        throw new AdblockSyntaxError(
                            'Empty modifiers are not allowed',
                            tokenStart(ctx, t),
                            ends[t],
                        );
                    }
                    if (types[after] === TokenType.Comma || types[after] === TokenType.Tilde) {
                        throw new AdblockSyntaxError(
                            'Modifier name cannot be empty',
                            tokenStart(ctx, after),
                            ends[after],
                        );
                    }

                    break;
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
     * Find network separator ($) scanning backwards within the rule range.
     *
     * @param ctx Parser context.
     * @param searchStart First token index to consider.
     * @param endTi Exclusive end token index.
     *
     * @returns Token index of the separator, or -1 if not found.
     */
    private static findNetSeparator(ctx: ParserContext, searchStart: number, endTi = ctx.tokenCount): number {
        const { types, source } = ctx;
        let i = endTi;

        // Regex value regions (`$replace=/…/`, `$removeparam=/…/`) are
        // collected lazily, once, because most rules have none.
        let regions: readonly RegexValueRegion[] | null = null;
        let regionIndex = -1;

        while (i > searchStart) {
            // Bounded backward scan. `lastIndexOf` would walk before
            // `searchStart` — through the whole token buffer for a rule
            // without a `$`.
            i -= 1;
            while (i >= searchStart && types[i] !== TokenType.DollarSign) {
                i -= 1;
            }

            if (i < searchStart) {
                break;
            }

            // A `$` preceded by a backslash is escaped (e.g. `/^\\$ja=/`) and
            // never the separator.
            const dollarOff = tokenStart(ctx, i);

            if (source.charCodeAt(dollarOff - 1) === CHAR_BACKSLASH) {
                continue;
            }

            // A `$` inside a `=/…/` value belongs to the regex or to its
            // replacement string (`$1`), not to the modifier list.
            if (regions === null) {
                // `ctx.source` can be a whole filter list, so scan only the
                // current rule's range.
                const ruleStartOff = tokenStart(ctx, searchStart);
                const ruleEndOff = endTi > searchStart ? ctx.ends[endTi - 1] : ruleStartOff;
                regions = collectRegexValueRegions(source, ruleStartOff, ruleEndOff);
                regionIndex = regions.length - 1;
            }

            // Regions are ascending, so walk the index down as `i` decreases.
            while (regionIndex >= 0 && regions[regionIndex][0] > dollarOff) {
                regionIndex -= 1;
            }

            if (regionIndex >= 0 && dollarOff < regions[regionIndex][1]) {
                continue;
            }

            // A `$` followed by `/` (a regex end anchor) is rejected by
            // `isPotentialNetModifier`.
            if (isPotentialNetModifier(ctx, i + 1, endTi)) {
                return i;
            }
        }

        return -1;
    }
}
