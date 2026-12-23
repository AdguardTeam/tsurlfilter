import { describe, expect, test } from 'vitest';

import {
    CommentRuleType,
    CosmeticRuleType,
    NetworkRuleType,
    NodeType,
    RuleCategory,
} from '../../../src/nodes';
import type { CaseOptions } from '../../cases/_schema';
import { parseAst } from '../../helpers/parse';

const NETWORK_RULE = '||example.com^';
const COSMETIC_RULE = 'example.com##.ad';
const COMMENT = '! comment';

describe('ignored rule categories', () => {
    test.each<[string, CaseOptions, RuleCategory]>([
        [NETWORK_RULE, { ignoreNetwork: true }, RuleCategory.Network],
        [NETWORK_RULE, { ignoreNetwork: true, ignoreCosmetic: true }, RuleCategory.Network],
        [COSMETIC_RULE, { ignoreCosmetic: true }, RuleCategory.Cosmetic],
        [COSMETIC_RULE, { ignoreNetwork: true, ignoreCosmetic: true }, RuleCategory.Cosmetic],
    ])('%s with %j becomes a raw rule of the category %s', (input, options, kind) => {
        expect(parseAst(input, options)).toMatchObject({
            type: NodeType.RawRule,
            category: RuleCategory.Raw,
            kind,
            raw: input,
        });
    });

    test.each<[string, CaseOptions, string]>([
        [COMMENT, { ignoreNetwork: true }, CommentRuleType.CommentRule],
        [COSMETIC_RULE, { ignoreNetwork: true }, CosmeticRuleType.ElementHidingRule],
        [COMMENT, { ignoreCosmetic: true }, CommentRuleType.CommentRule],
        [NETWORK_RULE, { ignoreCosmetic: true }, NetworkRuleType.NetworkRule],
        [COMMENT, { ignoreNetwork: true, ignoreCosmetic: true }, CommentRuleType.CommentRule],
    ])('%s with %j is parsed as %s', (input, options, type) => {
        expect(parseAst(input, options).type).toBe(type);
    });

    test('a raw rule has the range of the source', () => {
        expect(parseAst(NETWORK_RULE, { ignoreNetwork: true, locations: true }))
            .toMatchObject({ type: NodeType.RawRule, start: 0, end: NETWORK_RULE.length });
    });
});
