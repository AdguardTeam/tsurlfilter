/**
 * @file Cosmetic rule separator finder and categorizer.
 */

import { CosmeticRuleSeparator } from '../nodes';
import {
    createParserContext,
    initParserContext,
    skipWs,
    tokenStart,
} from '../parser/context';
import { cosmeticSepStartIndex, cosmeticSepTokenCount } from '../parser/cosmetic-separator';
import { findRuleSeparator } from '../parser/rule-separator';
import { Tokenizer } from '../tokenizer/tokenizer';

import { AT_SIGN } from './constants';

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
        // A rule never has more tokens than characters.
        const capacity = rule.length + 1;
        const tokenizer = new Tokenizer(capacity);
        const ctx = createParserContext(capacity, 0, 0);
        const tokenCount = tokenizer.tokenizeRange(rule);
        initParserContext(ctx, rule, tokenizer);

        const packed = findRuleSeparator(ctx, skipWs(ctx, 0, tokenCount), tokenCount);
        if (packed === -1) {
            return null;
        }

        const startTi = cosmeticSepStartIndex(packed);
        const start = tokenStart(ctx, startTi);
        const end = ctx.ends[startTi + cosmeticSepTokenCount(packed) - 1];

        return {
            separator: rule.slice(start, end) as CosmeticRuleSeparator,
            start,
            end,
        };
    }
}
