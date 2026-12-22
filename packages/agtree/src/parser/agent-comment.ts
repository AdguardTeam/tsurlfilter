/**
 * @file Recognition of agent comments, shared by the rule and comment classifiers.
 */

import { TokenType } from '../tokenizer/token-types';

import type { ParserContext } from './context';
import { lastNonWs, skipWs } from './context';

/**
 * Checks whether the rule is handled by the agent comment parser.
 *
 * This is one pair of square brackets around the whole rule. A rule with
 * text after the first `]` is not an agent comment, even if it ends with `]`.
 *
 * An AdGuard modifier list (`[$…]`) may contain `]` in a regular expression,
 * so only its last token is checked. The caller has already ruled out
 * cosmetic rules, and the agent comment parser reports the syntax error.
 *
 * @param ctx Parser context (tokenizer output must be loaded).
 * @param ti Index of the first non-whitespace token.
 * @param endTi Exclusive end token index.
 *
 * @returns `true` if the agent comment parser handles the rule.
 */
export const isAgentComment = (ctx: ParserContext, ti: number, endTi: number): boolean => {
    const { types } = ctx;

    if (ti >= endTi || types[ti] !== TokenType.OpenSquare) {
        return false;
    }

    const firstTi = skipWs(ctx, ti + 1);
    if (firstTi < endTi && types[firstTi] === TokenType.DollarSign) {
        return types[lastNonWs(ctx, ti, endTi)] === TokenType.CloseSquare;
    }

    let closeTi = ti + 1;
    while (closeTi < endTi && types[closeTi] !== TokenType.CloseSquare) {
        closeTi += 1;
    }

    return closeTi < endTi && skipWs(ctx, closeTi + 1) >= endTi;
};
