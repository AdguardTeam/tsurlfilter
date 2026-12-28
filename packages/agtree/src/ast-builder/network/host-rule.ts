/**
 * @file Host rule AST builder — parses `/etc/hosts`-style rules into HostRule
 * nodes. String-based (mirrors the removed legacy HostRuleParser); gated behind
 * the `parseHostRules` option in the pipeline.
 */

import type { HostRule, Value } from '../../nodes';
import { NetworkRuleType, NodeType, RuleCategory } from '../../nodes';
import type { ParseOptions } from '../../options/parse-options';
import { findRuleStart } from '../../shared/rule-range';
import { splitHostRule, type TextRange } from '../../structural/network/host-candidate';
import { SYNTAX_ALL } from '../../vocabulary/syntax-flags';

/**
 * Default IP address for the "just domain" host syntax.
 */
const NULL_IP = '0.0.0.0';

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
        const parts = splitHostRule(source, start, end);
        if (parts === null) {
            return null;
        }

        const toValue = (range: TextRange, valueStart = range.start): Value => {
            const value: Value = { type: NodeType.Value, value: source.slice(valueStart, range.end) };
            if (isLoc) {
                value.start = range.start;
                value.end = range.end;
            }
            return value;
        };

        const result: HostRule = {
            type: NetworkRuleType.HostRule,
            category: RuleCategory.Network,
            syntax: SYNTAX_ALL,
            ip: parts.ip ? toValue(parts.ip) : { type: NodeType.Value, value: NULL_IP },
            hostnames: {
                type: NodeType.HostnameList,
                children: parts.hostnames.map((hostname) => toValue(hostname)),
            },
        };

        if (parts.comment) {
            // Match 4.x: the location starts at #, while the value excludes
            // the marker and following whitespace; the generator re-adds them.
            const { start: markerStart, end: commentEnd } = parts.comment;
            result.comment = toValue(parts.comment, findRuleStart(source, markerStart + 1, commentEnd));
        }

        if (isLoc) {
            result.start = start;
            result.end = end;
        }

        return result;
    }
}
