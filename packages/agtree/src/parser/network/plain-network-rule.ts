/**
 * @file Fast path for plain network rules, i.e. rules that end with a `^` and have
 * no `$`, `#` or line break, e.g. `||example.com^`. More than a third of the rules
 * in the AdGuard Base filter are like this.
 */

import { CHAR_AT_SIGN, CHAR_CARET, CHAR_EXCLAMATION_MARK } from '../../tokenizer/char-codes';
import type { ParserContext } from '../context';
import { initParserContext } from '../context';

import {
    NO_VALUE,
    NR_FLAG_EXCEPTION,
    NR_FLAGS_OFFSET,
    NR_MODIFIER_COUNT_OFFSET,
    NR_PATTERN_END_OFFSET,
    NR_PATTERN_START_OFFSET,
    NR_SEPARATOR_INDEX_OFFSET,
} from './constants';
import type { SeparatorFinder } from './separator-finder';

/**
 * Matches the characters that a plain rule cannot have: a `$`, which can start a
 * modifier list, a `#`, which can start a cosmetic separator or the comment of a
 * host rule, and the line breaks.
 */
const SPECIAL_CHAR_REGEX = /[$#\r\n]/;

/**
 * Reads plain network rules without their tokens. The data is the same as the
 * one from `StructuralRuleParser`, but the context has no tokens.
 */
export class PlainNetworkRuleFastPath {
    /**
     * Reads a rule, if it is plain. A rule with a `^` at the end cannot be an agent
     * comment or a regexp. It is a host rule only if the `^` is in the comment, e.g.
     * `127.0.0.1 example.com # note^`, so it has a `#`. For this reason only a few
     * checks are needed.
     *
     * @param ctx Parser context. It does not change if the rule is not plain.
     * @param source Text of the rule with the white space around it, or a whole
     *   filter list.
     * @param start Offset of the first character of the rule.
     * @param end Offset after the last character of the rule.
     * @param separatorFinder Finder for the filter list, if `source` is one.
     *
     * @returns Whether the rule is plain and the context has its data.
     */
    public static tryParse(
        ctx: ParserContext,
        source: string,
        start: number,
        end: number,
        separatorFinder?: SeparatorFinder,
    ): boolean {
        if (
            // Almost every other rule ends with another character, so this is first
            source.charCodeAt(end - 1) !== CHAR_CARET
            || source.charCodeAt(start) === CHAR_EXCLAMATION_MARK
            // A longer rule can have more tokens than the buffer. This is an error if
            // the buffer cannot grow, so the tokenizer has to read the rule.
            || end - start > ctx.types.length
            || (separatorFinder?.isInRange(start, end) ?? PlainNetworkRuleFastPath.hasSpecialChar(source, start, end))
        ) {
            return false;
        }

        const isException = source.charCodeAt(start) === CHAR_AT_SIGN
            && source.charCodeAt(start + 1) === CHAR_AT_SIGN;

        initParserContext(ctx, source, null, start);

        // The same header as in `NetworkRuleParser`. One function for both would make
        // a plain rule about 3 % slower.
        const { data } = ctx;
        data[NR_FLAGS_OFFSET] = isException ? NR_FLAG_EXCEPTION : 0;
        data[NR_PATTERN_START_OFFSET] = isException ? start + 2 : start;
        data[NR_PATTERN_END_OFFSET] = end;
        data[NR_SEPARATOR_INDEX_OFFSET] = NO_VALUE;
        data[NR_MODIFIER_COUNT_OFFSET] = 0;

        return true;
    }

    /**
     * Checks whether a rule has a character that a plain rule cannot have.
     *
     * @param source Text with the rule.
     * @param start Offset of the first character of the rule.
     * @param end Offset after the last character of the rule.
     *
     * @returns Whether there is such a character.
     */
    private static hasSpecialChar(source: string, start: number, end: number): boolean {
        // Most rules have no white space around them. A loop over the characters is
        // slower than the regexp.
        const rule = end - start === source.length ? source : source.slice(start, end);
        if (!SPECIAL_CHAR_REGEX.test(rule)) {
            return false;
        }

        // The engine keeps the last matched string in memory, and a rule can be a
        // slice of a whole filter list, so match something else
        SPECIAL_CHAR_REGEX.test('#');
        return true;
    }
}
