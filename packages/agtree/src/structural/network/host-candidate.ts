/**
 * @file Host rule check (parser layer).
 *
 * Has the cheap token-stream gate and the function that splits a host rule. The
 * structural parser and the AST builder use the same functions, so they agree on
 * what a host rule is.
 */

import { CHAR_HASHMARK } from '../../shared/char-codes';
import { isHostname, isHostnameAfterIp, isIpAddress } from '../../shared/hostname';
import { isHorizontalWhitespace } from '../../shared/regex-pattern';
import { findRuleEnd, findRuleStart } from '../../shared/rule-range';
import { TokenType } from '../../tokenizer/token-types';
import type { ParserContext } from '../context';
import { skipUntil, tokenStart } from '../context';

/**
 * Matches the cosmetic separators that start with a `#`, e.g. `##`, `#@$?#` or
 * `#%#`.
 */
const HASH_SEPARATOR_REGEX = /#@?(?:\$?\??|%)#/y;

/**
 * Codes of the frequent characters of other rules that no hostname and no IP
 * address has.
 */
const IS_NOT_HOST_CODE = ((): Uint8Array => {
    const table = new Uint8Array(128);
    for (const char of '#$|/^*@,=[') {
        table[char.charCodeAt(0)] = 1;
    }
    return table;
})();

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
 * A rule that was read without tokens, see `PlainNetworkRuleFastPath`, is not a
 * host rule, so the result is `false` for an empty range.
 *
 * @param ctx Parser context of the rule, with or without its tokens.
 * @param startTi First token index of the rule. Defaults to `0`.
 * @param endTi Exclusive token index at which to stop scanning. Defaults to
 *   the end of the token stream.
 *
 * @returns True if the rule may be a host rule.
 */
export function isHostRuleCandidate(ctx: ParserContext, startTi = 0, endTi = ctx.tokenCount): boolean {
    const { types } = ctx;

    if (startTi >= endTi) {
        return false;
    }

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
 * Range of a text in the source.
 */
export interface TextRange {
    /**
     * Inclusive start offset.
     */
    start: number;

    /**
     * Exclusive end offset.
     */
    end: number;
}

/**
 * Parts of a host rule.
 */
export interface HostRuleParts {
    /**
     * IP address, or `null` if the rule is only a hostname.
     */
    ip: TextRange | null;

    /**
     * Hostnames. There is at least one.
     */
    hostnames: TextRange[];

    /**
     * Comment with its `#`, or `null` if there is none.
     */
    comment: TextRange | null;
}

/**
 * Checks whether the first word of a line can be a hostname or an IP address.
 * Most lines of a filter list are not host rules, so this cheap check comes
 * first.
 *
 * @param source Source text.
 * @param start Inclusive start of the rule.
 * @param end Exclusive end of the rule.
 *
 * @returns `false` if the word has a character that neither of them can have, or
 * if a `#` follows it directly.
 */
function canStartHostRule(source: string, start: number, end: number): boolean {
    for (let i = start; i < end; i += 1) {
        const code = source.charCodeAt(i);
        if (isHorizontalWhitespace(code)) {
            return true;
        }
        if (IS_NOT_HOST_CODE[code] === 1) {
            return false;
        }
    }

    return true;
}

/**
 * Checks whether a cosmetic separator starts at an offset.
 *
 * @param source Source text.
 * @param offset Offset to check.
 *
 * @returns Whether a separator starts there.
 */
function startsWithCosmeticSeparator(source: string, offset: number): boolean {
    HASH_SEPARATOR_REGEX.lastIndex = offset;
    return HASH_SEPARATOR_REGEX.test(source);
}

/**
 * Finds the parts of a host rule. This is the only place that decides whether a
 * text is a host rule and where its comment starts.
 *
 * After an IP address and hostnames, the first `#` starts the comment, whatever
 * follows it. After a hostname without an IP address, only a `#` after white
 * space does, because `example.org#ad` can be a part of a URL, and it must not
 * start a cosmetic separator, because `example.org ##.ad` is a cosmetic rule.
 *
 * @param source Source text.
 * @param start Inclusive start of the rule.
 * @param end Exclusive end of the rule.
 *
 * @returns Parts of the rule, or `null` if it is not a host rule.
 */
export function splitHostRule(source: string, start: number, end: number): HostRuleParts | null {
    const ruleStart = findRuleStart(source, start, end);
    if (!canStartHostRule(source, ruleStart, end)) {
        return null;
    }

    const ruleEnd = findRuleEnd(source, ruleStart, end);

    // `indexOf` has no end, so it would read the rest of the filter list
    let hostsEnd = ruleStart;
    while (hostsEnd < ruleEnd && source.charCodeAt(hostsEnd) !== CHAR_HASHMARK) {
        hostsEnd += 1;
    }

    const words: TextRange[] = [];
    let i = ruleStart;
    while (i < hostsEnd) {
        const wordStart = i;
        while (i < hostsEnd && !isHorizontalWhitespace(source.charCodeAt(i))) {
            i += 1;
        }
        words.push({ start: wordStart, end: i });
        while (i < hostsEnd && isHorizontalWhitespace(source.charCodeAt(i))) {
            i += 1;
        }
    }

    if (words.length === 0) {
        return null;
    }

    const comment = hostsEnd < ruleEnd ? { start: hostsEnd, end: ruleEnd } : null;
    const [first, ...rest] = words;
    const firstWord = source.slice(first.start, first.end);

    if (rest.length === 0) {
        const isHost = isHostname(firstWord)
            && (comment === null || !startsWithCosmeticSeparator(source, comment.start));
        return isHost ? { ip: null, hostnames: words, comment } : null;
    }

    return isIpAddress(firstWord) && rest.every((word) => isHostnameAfterIp(source.slice(word.start, word.end)))
        ? { ip: first, hostnames: rest, comment }
        : null;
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
    if (!isHostRuleCandidate(ctx, startTi, endTi)) {
        return -1;
    }

    const commentTi = skipUntil(ctx, startTi, endTi, TokenType.HashMark);
    if (commentTi >= endTi) {
        return -1;
    }

    return splitHostRule(ctx.source, tokenStart(ctx, startTi), ctx.ends[endTi - 1]) === null ? -1 : commentTi;
}
