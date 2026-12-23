/**
 * @file Host rule AST builder — parses `/etc/hosts`-style rules into HostRule
 * nodes. String-based (mirrors the removed legacy HostRuleParser); gated behind
 * the `parseHostRules` option in the pipeline.
 */

import isIp from 'is-ip';

import type { HostRule, Value } from '../../nodes';
import { NetworkRuleType, NodeType, RuleCategory } from '../../nodes';
import { isHostname, isHostnameAfterIp } from '../../utils/hostname';
import { findRuleEnd, findRuleStart } from '../../utils/rule-range';
import { StringUtils } from '../../utils/string';
import { SYNTAX_ALL } from '../../utils/syntax-flags';
import type { ParseOptions } from '../options';

/**
 * Default IP address for the "just domain" host syntax.
 */
const NULL_IP = '0.0.0.0';

/**
 * Comment marker inside a host rule.
 */
const COMMENT_MARKER = '#';

interface RawPart {
    /**
     * Whitespace-separated text of this part, e.g. the IP or a hostname.
     */
    value: string;
    /**
     * Offset where the part starts in the rule source.
     */
    start: number;
    /**
     * Offset where the part ends in the rule source.
     */
    end: number;
}

/**
 * Builds `HostRule` nodes from `/etc/hosts`-style input.
 */
export class HostRuleAstBuilder {
    /**
     * Parses a host rule string into a HostRule node.
     *
     * @param source Raw rule string.
     * @param options Parse options (only `isLocIncluded` is used here).
     * @param start Inclusive start offset of the rule in `source`.
     * @param end Exclusive end offset of the rule in `source`.
     *
     * @returns A `HostRule` node, or `null` if `source` is not a valid host
     * rule (so the caller can fall back to network parsing).
     */
    public static parse(
        source: string,
        options: ParseOptions = {},
        start = 0,
        end = source.length,
    ): HostRule | null {
        const isLoc = options.isLocIncluded ?? false;
        const len = findRuleEnd(source, start, end);

        const parts: RawPart[] = [];
        let comment: RawPart | null = null;

        let i = findRuleStart(source, start, len);
        let partStart = i;

        while (i < len) {
            const ch = source[i];
            if (StringUtils.isWhitespace(ch)) {
                if (i > partStart) {
                    parts.push({ value: source.slice(partStart, i), start: partStart, end: i });
                }
                while (i < len && StringUtils.isWhitespace(source[i])) {
                    i += 1;
                }
                partStart = i;
            } else if (ch === COMMENT_MARKER) {
                if (i > partStart) {
                    parts.push({ value: source.slice(partStart, i), start: partStart, end: i });
                }
                const commentStart = i;
                i += 1;
                while (i < len && StringUtils.isWhitespace(source[i])) {
                    i += 1;
                }
                // Match 4.x: the location starts at #, while the value excludes
                // the marker and following whitespace; the generator re-adds them.
                comment = { value: source.slice(i, len), start: commentStart, end: len };
                i = len;
                partStart = len;
            } else {
                i += 1;
            }
        }

        if (partStart < i) {
            parts.push({ value: source.slice(partStart, i), start: partStart, end: i });
        }

        if (parts.length < 1) {
            return null;
        }

        const toValue = (part: RawPart): Value => {
            const value: Value = { type: NodeType.Value, value: part.value };
            if (isLoc) {
                value.start = part.start;
                value.end = part.end;
            }
            return value;
        };

        let ip: Value;
        let hostnameParts: RawPart[];

        if (parts.length === 1) {
            // "Just domain" syntax, e.g. `example.org`. Only text after a space is
            // a comment, because `example.org#ad` can be a part of a URL.
            if (!isHostname(parts[0].value) || comment?.start === parts[0].end) {
                return null;
            }
            ip = { type: NodeType.Value, value: NULL_IP };
            hostnameParts = [parts[0]];
        } else {
            // IP + hostname list syntax.
            const [ipPart, ...rest] = parts;
            if (!isIp(ipPart.value)) {
                return null;
            }
            for (const hostname of rest) {
                if (!isHostnameAfterIp(hostname.value)) {
                    return null;
                }
            }
            ip = toValue(ipPart);
            hostnameParts = rest;
        }

        const result: HostRule = {
            type: NetworkRuleType.HostRule,
            category: RuleCategory.Network,
            syntax: SYNTAX_ALL,
            ip,
            hostnames: {
                type: NodeType.HostnameList,
                children: hostnameParts.map(toValue),
            },
        };

        if (comment) {
            result.comment = { type: NodeType.Value, value: comment.value };
            if (isLoc) {
                result.comment.start = comment.start;
                result.comment.end = comment.end;
            }
        }

        if (isLoc) {
            result.start = start;
            result.end = end;
        }

        return result;
    }
}
