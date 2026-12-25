import { describe, expect, it } from 'vitest';

import {
    type AnyNode,
    CommentRuleType,
    NodeType,
    RuleCategory,
} from '../../src/nodes';
import { SYNTAX_UNKNOWN } from '../../src/utils/syntax-flags';
import fixtures from '../golden/ast.json';

import { InvariantChecker, InvariantId } from './invariants';
import { NODE_SIGNATURES } from './node-signatures';

/**
 * Node types declared in the AST but not produced by any current parser.
 *
 * Mirrors the exclusion list in `test/golden/ast.test.ts`.
 */
const UNPRODUCED_TYPES = new Set<string>([
    NodeType.ConfigNode,
    NodeType.CssAtRule,
    NodeType.CssAtRulePrelude,
    CommentRuleType.ConfigCommentRule,
    NodeType.UboSelector,
]);

/**
 * Hand-built probes for the declared node types without a parser producer.
 */
const UNPRODUCED_PROBES: [string, AnyNode][] = [
    [
        NodeType.ConfigNode,
        { type: NodeType.ConfigNode, value: { key: 'value' } },
    ],
    [
        NodeType.CssAtRule,
        {
            type: NodeType.CssAtRule,
            name: { type: NodeType.Value, value: 'media' },
            prelude: { type: NodeType.CssAtRulePrelude, value: 'screen' },
            block: null,
        },
    ],
    [
        NodeType.CssAtRulePrelude,
        { type: NodeType.CssAtRulePrelude, value: 'screen' },
    ],
    [
        CommentRuleType.ConfigCommentRule,
        {
            type: CommentRuleType.ConfigCommentRule,
            category: RuleCategory.Comment,
            syntax: SYNTAX_UNKNOWN,
            marker: { type: NodeType.Value, value: '!' },
            command: { type: NodeType.Value, value: 'include' },
            params: { type: NodeType.ConfigNode, value: { key: 'value' } },
        },
    ],
    [
        NodeType.UboSelector,
        {
            type: NodeType.UboSelector,
            selector: { type: NodeType.Value, value: '.ad' },
        },
    ],
];

/**
 * Standalone node roots that the rule cloner cannot dispatch.
 *
 * These previously fell through to the rule cloner and produced a false clone
 * violation for a valid root.
 */
const STANDALONE_ROOTS: string[] = [
    NodeType.Agent,
    NodeType.Hint,
    NodeType.HostnameList,
    NodeType.CssAtRulePrelude,
    NodeType.CssDeclaration,
    NodeType.ComplexSelector,
    NodeType.TypeSelector,
    NodeType.ClassSelector,
    NodeType.IdSelector,
    NodeType.AttributeSelector,
    NodeType.PseudoClassSelector,
    NodeType.SelectorCombinator,
    NodeType.ConfigNode,
    NodeType.InvalidRuleError,
];

/**
 * Collects one probe per node discriminator and own-key shape.
 *
 * @param value AST value to traverse.
 * @param probes Collected probes by discriminator and shape.
 *
 * @returns The collected probes.
 */
function collectProbes(value: unknown, probes = new Map<string, AnyNode>()): Map<string, AnyNode> {
    if (Array.isArray(value)) {
        for (const item of value) {
            collectProbes(item, probes);
        }
        return probes;
    }
    if (!value || typeof value !== 'object') {
        return probes;
    }
    const node = value as Record<string, unknown>;
    if (typeof node.type === 'string') {
        const shape = Object.keys(node)
            .filter((key) => key !== 'start' && key !== 'end' && key !== 'raws')
            .join(',');
        const key = `${node.type}#${shape}`;
        if (!probes.has(key)) {
            probes.set(key, node as unknown as AnyNode);
        }
    }
    for (const child of Object.values(node)) {
        collectProbes(child, probes);
    }
    return probes;
}

/**
 * Builds clone probes for every declared node discriminator.
 *
 * @returns One or more probes per discriminator, keyed by discriminator and shape.
 */
function nodeProbes(): Map<string, AnyNode> {
    const probes = new Map<string, AnyNode>();
    for (const fixture of fixtures) {
        collectProbes(fixture.withoutLocations, probes);
    }
    for (const [type, node] of UNPRODUCED_PROBES) {
        probes.set(`${type}#synthetic`, node);
    }
    return probes;
}

/**
 * Groups probes by node discriminator.
 *
 * @param probes Collected probes.
 *
 * @returns Probes by discriminator.
 */
function probesByType(probes: Map<string, AnyNode>): Map<string, AnyNode[]> {
    const byType = new Map<string, AnyNode[]>();
    for (const [key, node] of probes) {
        const type = key.slice(0, key.indexOf('#'));
        byType.set(type, [...(byType.get(type) ?? []), node]);
    }
    return byType;
}

describe('clone root dispatch', () => {
    it('probes every declared node discriminator', () => {
        const byType = probesByType(nodeProbes());
        expect([...byType.keys()].sort()).toEqual(Object.keys(NODE_SIGNATURES).sort());
        for (const type of UNPRODUCED_TYPES) {
            expect(byType.has(type), `missing synthetic probe for ${type}`).toBe(true);
        }
    });

    it('clones every probed discriminator without a dispatch fallback', () => {
        const failures: string[] = [];
        for (const [type, nodes] of probesByType(nodeProbes())) {
            for (const node of nodes) {
                for (const violation of InvariantChecker.checkClone(node)) {
                    if (violation.detail.startsWith('throws ') || violation.type !== type) {
                        failures.push(`${type}: ${violation.detail}`);
                    }
                }
            }
        }
        expect(failures).toEqual([]);
    });

    it.each(STANDALONE_ROOTS)('clones the standalone %s root with no violation', (type) => {
        const roots = probesByType(nodeProbes()).get(type);
        expect(roots, `missing probe for ${type}`).toBeDefined();
        for (const root of roots ?? []) {
            expect(InvariantChecker.checkClone(root)).toEqual([]);
        }
    });

    it('reports an unknown discriminator as a clone violation', () => {
        const violations = InvariantChecker.checkClone({ type: 'Bogus' } as unknown as AnyNode);
        expect(violations.map((violation) => violation.invariant)).toEqual([InvariantId.Clone]);
        expect(violations[0]?.detail).toContain('Unknown node type: Bogus');
    });
});
