/**
 * @file Host-rule candidate check (parser layer).
 *
 * Owns the cheap token-stream gate so the structural parser can classify host
 * candidates without importing the AST-builder layer. The AST builder imports
 * this predicate instead, preserving the parser → AST dependency direction.
 */

import isIp from 'is-ip';

import { TokenType } from '../tokenizer/token-types';
import { isHostname, isHostnameAfterIp } from '../utils/hostname';

import type { ParserContext } from './context';
import { skipUntil, skipWs, tokenStart } from './context';

/**
 * Token-type lookup: `1` for token types that can legally appear in an
 * `/etc/hosts` line (letters, digits, `-`, `_`, non-ASCII, whitespace, line
 * breaks, `.`, `:`, `%`, and `#` for the trailing comment). Any other token type
 * (e.g. `|`, `^`, `$`, `/`, `@`, `*`) means the rule is definitely NOT a host
 * rule, so the candidate scan bails immediately. Indexed by `TokenType`.
 */
const HOST_LEGAL_TOKEN = ((): Uint8Array => {
    const table = new Uint8Array(64);
    for (const type of [
        TokenType.Letter,
        TokenType.Hyphen,
        TokenType.Digit,
        TokenType.Underscore,
        TokenType.NonAscii,
        TokenType.Eof,
        TokenType.Whitespace,
        TokenType.LineBreak,
        TokenType.HashMark,
        TokenType.Dot,
        TokenType.Colon,
        // Zone index of an IPv6 address, e.g. `fe80::1%lo0`.
        TokenType.Percent,
    ]) {
        table[type] = 1;
    }
    return table;
})();

/**
 * Cheap O(1)-amortized gate deciding whether a network-classified rule could
 * be an `/etc/hosts`-style host rule, using the already-computed token stream.
 * A normal network rule contains an adblock-syntax token (`|`, `^`, `$`, `/`,
 * `@`, `*`, …) — usually at token 0 — so this early-exits without touching the
 * source string. Only genuine host candidates scan to the end.
 *
 * @param ctx Parser context whose tokenizer output is loaded.
 * @param startTi First token index of the rule. The filter-list scanner
 *   tokenizes a whole chunk at once, so its rules are token sub-ranges of one
 *   context; pass the rule's first token index to scan only that rule.
 *   Defaults to `0`, the single-rule context.
 * @param endTi Exclusive token index at which to stop scanning. Defaults to
 *   the end of the token stream.
 *
 * @returns True if the rule may be a host rule.
 */
export function isHostRuleCandidate(ctx: ParserContext, startTi = 0, endTi = ctx.tokenCount): boolean {
    const { types } = ctx;

    for (let i = startTi; i < endTi; i += 1) {
        const type = types[i];
        // The rest of the line is a `#comment` — host-legal; stop scanning.
        if (type === TokenType.HashMark) {
            break;
        }
        if (HOST_LEGAL_TOKEN[type] !== 1) {
            return false;
        }
    }

    return true;
}

/**
 * Checks whether a part of a hosts file line has at least one hostname and
 * nothing else.
 *
 * @param ctx Parser context whose tokenizer output is loaded.
 * @param startTi Token index after the IP address.
 * @param endTi Token index of the comment.
 *
 * @returns Whether every word is a hostname.
 */
function hasOnlyHostnames(ctx: ParserContext, startTi: number, endTi: number): boolean {
    let ti = skipWs(ctx, startTi, endTi);
    if (ti >= endTi) {
        return false;
    }

    while (ti < endTi) {
        const wordEndTi = skipUntil(ctx, ti, endTi, TokenType.Whitespace);
        if (!isHostnameAfterIp(ctx.source.slice(tokenStart(ctx, ti), ctx.ends[wordEndTi - 1]))) {
            return false;
        }
        ti = skipWs(ctx, wordEndTi, endTi);
    }

    return true;
}

/**
 * Finds the `#` that starts the comment of a host rule.
 *
 * The comment can contain any text, e.g. a cosmetic separator or a `$`, so the
 * rule parser needs its position before it classifies the rule.
 *
 * @param ctx Parser context whose tokenizer output is loaded.
 * @param startTi First token index of the rule.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Token index of the `#`, or `-1` if the rule is not a host rule or
 * has no comment.
 */
export function findHostRuleComment(ctx: ParserContext, startTi: number, endTi: number): number {
    const { types, source, ends } = ctx;

    const firstTi = skipWs(ctx, startTi, endTi);
    if (firstTi >= endTi || !isHostRuleCandidate(ctx, firstTi, endTi)) {
        return -1;
    }

    const commentTi = skipUntil(ctx, firstTi, endTi, TokenType.HashMark);
    if (commentTi === firstTi || commentTi >= endTi) {
        return -1;
    }

    const spaceTi = skipUntil(ctx, firstTi, commentTi, TokenType.Whitespace);
    const firstWord = source.slice(tokenStart(ctx, firstTi), ends[spaceTi - 1]);

    // `0.0.0.0 example.com # comment`
    if (isIp(firstWord)) {
        return hasOnlyHostnames(ctx, spaceTi, commentTi) ? commentTi : -1;
    }

    // `example.com # comment`, but not `example.com ##.ad`, which has a
    // cosmetic separator.
    return spaceTi < commentTi
        && skipWs(ctx, spaceTi, commentTi) === commentTi
        && commentTi + 1 < endTi
        && types[commentTi + 1] === TokenType.Whitespace
        && isHostname(firstWord)
        ? commentTi
        : -1;
}
