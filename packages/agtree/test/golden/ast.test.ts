import { describe, expect, it } from 'vitest';

import {
    CommentRuleType,
    CosmeticRuleType,
    ListItemNodeType,
    ListNodeType,
    NetworkRuleType,
    NodeType,
} from '../../src/nodes';
import { parseGolden } from '../helpers/golden';

import fixtures from './ast.json';
import { goldenInputs } from './inputs';

const UNPRODUCED_TYPES = new Set([
    NodeType.ConfigNode,
    NodeType.CssAtRule,
    NodeType.CssAtRulePrelude,
    CommentRuleType.ConfigCommentRule,
    NodeType.UboSelector,
]);

/**
 * Collects every node discriminator in an AST.
 *
 * @param value Value to traverse.
 * @param types Discriminators found so far.
 *
 * @returns The collected discriminators.
 */
function collectTypes(value: unknown, types = new Set<string>()): Set<string> {
    if (Array.isArray(value)) {
        for (const item of value) { collectTypes(item, types); }
    } else if (value && typeof value === 'object') {
        const record = value as Record<string, unknown>;
        if (typeof record.type === 'string') { types.add(record.type); }
        for (const child of Object.values(record)) { collectTypes(child, types); }
    }
    return types;
}

describe('literal AST goldens', () => {
    for (const input of goldenInputs) {
        it(`[${input.id}] full AST with and without locations`, () => {
            const expected = fixtures.find((fixture) => fixture.id === input.id);
            expect(expected, `Missing golden fixture ${input.id}`).toBeDefined();
            expect(parseGolden(input, false)).toEqual(expected!.withoutLocations);
            expect(parseGolden(input, true)).toEqual(expected!.withLocations);
        });
    }

    it('covers every produced node type and excludes only types without a producer', () => {
        const expected = new Set([
            ...Object.values(NodeType),
            ...Object.values(CommentRuleType),
            ...Object.values(CosmeticRuleType),
            ...Object.values(NetworkRuleType),
            ...Object.values(ListNodeType),
            ...Object.values(ListItemNodeType),
        ]);
        for (const type of UNPRODUCED_TYPES) { expected.delete(type); }
        expected.delete('Unknown');

        const actual = new Set<string>();
        for (const fixture of fixtures) {
            collectTypes(fixture.withoutLocations, actual);
            collectTypes(fixture.withLocations, actual);
        }
        expect([...actual].sort()).toEqual([...expected].sort());
    });
});
