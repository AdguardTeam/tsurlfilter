/**
 * @file Cosmetic rule separator finder and categorizer.
 */

import { MAX_TOKEN_CAPACITY } from '../limits';
import { CosmeticRuleSeparator } from '../nodes';
import {
    createParserContext,
    initParserContext,
    resetCtxData,
    skipWs,
    tokenStart,
} from '../parser/context';
import { cosmeticSepStartIndex, cosmeticSepTokenCount } from '../parser/cosmetic-separator';
import { findAdgModifierListEnd, hasAdgModifierList } from '../parser/misc/modifier-list-end';
import { findRuleSeparator } from '../parser/rule-separator';
import { Tokenizer } from '../tokenizer/tokenizer';

import { AT_SIGN } from './constants';

/**
 * Initial number of tokens that the shared buffers hold.
 */
const TOKEN_CAPACITY = 1024;

/**
 * Tokenizer and context of {@link CosmeticRuleSeparatorUtils}, so a call
 * does not create new buffers. No other code uses them, and the search never
 * calls back, so it is safe to call it while another rule is being parsed.
 */
const tokenizer = new Tokenizer(TOKEN_CAPACITY);
const ctx = createParserContext(TOKEN_CAPACITY, 0, 0, 0);

export interface CosmeticRuleSeparatorFinderResult {
    /**
     * Separator type.
     */
    separator: CosmeticRuleSeparator;

    /**
     * Separator start position.
     */
    start: number;

    /**
     * Separator end position.
     */
    end: number;
}

/**
 * Utility class for cosmetic rule separators.
 */
export class CosmeticRuleSeparatorUtils {
    /**
     * Checks whether the specified separator is an exception.
     *
     * @param separator Separator to check.
     *
     * @returns `true` if the separator is an exception, `false` otherwise.
     */
    public static isException(separator: CosmeticRuleSeparator): boolean {
        // Simply check the second character
        return separator[1] === AT_SIGN;
    }

    /**
     * Checks whether the specified separator is marks an Extended CSS cosmetic rule.
     *
     * @param separator Separator to check.
     *
     * @returns `true` if the separator is marks an Extended CSS cosmetic rule, `false` otherwise.
     */
    public static isExtendedCssMarker(separator: CosmeticRuleSeparator): boolean {
        return (
            separator === CosmeticRuleSeparator.ExtendedElementHiding
            || separator === CosmeticRuleSeparator.ExtendedElementHidingException
            || separator === CosmeticRuleSeparator.AdgExtendedCssInjection
            || separator === CosmeticRuleSeparator.AdgExtendedCssInjectionException
        );
    }

    /**
     * Finds the cosmetic separator of a rule.
     *
     * The parser uses the same search. Separator characters in an AdGuard
     * modifier list, in a regexp domain or in the regexp value of a network
     * rule modifier do not count, e.g. in `||example.com^$removeparam=/a##b/`.
     *
     * @param rule Rule text.
     *
     * @returns The separator and its position, or `null` if the rule has none.
     */
    public static find(rule: string): CosmeticRuleSeparatorFinderResult | null {
        return CosmeticRuleSeparatorUtils.read(rule, (tokenCount) => {
            const packed = findRuleSeparator(ctx, skipWs(ctx, 0, tokenCount), tokenCount);
            if (packed === -1) {
                return null;
            }

            const startTi = cosmeticSepStartIndex(packed);
            const start = tokenStart(ctx, startTi);
            const end = ctx.ends[startTi + cosmeticSepTokenCount(packed) - 1];
            return { separator: rule.slice(start, end) as CosmeticRuleSeparator, start, end };
        });
    }

    /**
     * Finds the end of the AdGuard modifier list of a cosmetic rule.
     *
     * The parser uses the same search. A `]` can also be a part of a modifier value
     * or of a domain, e.g. in `[$path=/page]/[ab]/##.ad`.
     *
     * @param rule Rule text.
     *
     * @returns Position of the `]` that closes the list, or `-1` if the rule does
     * not start with a modifier list or the list is not closed.
     */
    public static findModifierListEnd(rule: string): number {
        return CosmeticRuleSeparatorUtils.read(rule, (tokenCount) => {
            const startTi = skipWs(ctx, 0, tokenCount);
            if (!hasAdgModifierList(ctx, startTi, tokenCount)) {
                return -1;
            }

            const endTi = findAdgModifierListEnd(ctx, startTi + 2, tokenCount);
            return endTi === -1 ? -1 : tokenStart(ctx, endTi);
        });
    }

    /**
     * Splits a rule into tokens and calls a function that reads them from the shared
     * context.
     *
     * @param rule Rule text.
     * @param callback Function that gets the number of tokens.
     *
     * @returns Result of the function.
     */
    private static read<T>(rule: string, callback: (tokenCount: number) => T): T {
        try {
            // The parser rejects a rule with more tokens, but the search does not.
            // A rule never has more tokens than characters.
            if (rule.length > MAX_TOKEN_CAPACITY) {
                tokenizer.growCapacity(rule.length);
            }

            const tokenCount = tokenizer.tokenizeRange(rule);
            initParserContext(ctx, rule, tokenizer);
            return callback(tokenCount);
        } finally {
            // Do not keep the rule or the buffers of a long rule
            tokenizer.reset();
            resetCtxData(ctx, 0, 0, 0, tokenizer);
        }
    }
}
