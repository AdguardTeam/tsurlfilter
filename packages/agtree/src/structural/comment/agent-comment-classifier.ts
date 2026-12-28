/**
 * @file Recognition of agent comments, shared by the rule and comment classifiers.
 */

import { TokenType } from '../../tokenizer/token-types';
import type { ParserContext } from '../context';
import { skipWs } from '../context';

/**
 * Recognizes the rules handled by the agent comment parser.
 *
 * The rule classifier and the comment classifier share it. It is not a part of the
 * public API.
 */
export class AgentCommentClassifier {
    /**
     * Checks whether the rule is handled by the agent comment parser.
     *
     * This is one pair of square brackets around the whole rule. A rule with
     * text after the first `]` is not an agent comment, even if it ends with `]`.
     *
     * An AdGuard modifier list (`[$…]`) is valid only in a cosmetic rule, and the
     * caller has already ruled those out. The agent comment parser reports the
     * syntax error, whatever follows the list.
     *
     * @param ctx Parser context (tokenizer output must be loaded).
     * @param ti Index of the first non-whitespace token.
     * @param endTi Exclusive end token index.
     *
     * @returns `true` if the agent comment parser handles the rule.
     */
    public static matches(ctx: ParserContext, ti: number, endTi: number): boolean {
        const { types } = ctx;

        if (ti >= endTi || types[ti] !== TokenType.OpenSquare) {
            return false;
        }

        const firstTi = skipWs(ctx, ti + 1, endTi);
        if (firstTi < endTi && types[firstTi] === TokenType.DollarSign) {
            return true;
        }

        let closeTi = ti + 1;
        while (closeTi < endTi && types[closeTi] !== TokenType.CloseSquare) {
            closeTi += 1;
        }

        return closeTi < endTi && skipWs(ctx, closeTi + 1, endTi) >= endTi;
    }
}
