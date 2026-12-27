import { describe, expect, it } from 'vitest';

import { ModifierListParser, ModifierParser, NetworkRuleParser } from '../../../src/parser';
import { TokenType } from '../../../src/tokenizer/token-types';
import { createTokenizedContext } from '../../helpers/tokenized-context';

/**
 * Writes the record of one network rule to a buffer.
 *
 * @param source Rule text.
 *
 * @returns Record buffer.
 */
function parse(source: string): Int32Array {
    const ctx = createTokenizedContext(source);
    NetworkRuleParser.parse(ctx);
    return ctx.data;
}

describe('network rule record', () => {
    it('stores a rule without modifiers', () => {
        const source = '||example.org^';
        const data = parse(source);

        expect(NetworkRuleParser.isException(data)).toBe(false);
        expect(NetworkRuleParser.hasSeparator(data)).toBe(false);
        expect(ModifierListParser.getCount(data)).toBe(0);
        expect(NetworkRuleParser.getPattern(source, data)).toBe(source);
        expect(NetworkRuleParser.patternEquals(source, data, '||example.org^')).toBe(true);
        expect(NetworkRuleParser.patternEquals(source, data, '||example.com^')).toBe(false);
    });

    it('stores the separator offset', () => {
        const data = parse('||example.org^$third-party');

        expect(NetworkRuleParser.hasSeparator(data)).toBe(true);
        expect(NetworkRuleParser.getSeparatorIndex(data)).toBe(14);
    });

    it('does not store the white space before the rule', () => {
        const source = ' \t||example.org^';

        expect(NetworkRuleParser.getPattern(source, parse(source))).toBe('||example.org^');
    });

    it('stores modifier names, values, and negation', () => {
        const source = '@@||example.org^$~third-party,domain=example.com,script';
        const data = parse(source);

        expect(NetworkRuleParser.isException(data)).toBe(true);
        expect(ModifierListParser.getCount(data)).toBe(3);
        expect([0, 1, 2].map((index) => ({
            name: ModifierParser.getName(source, data, index),
            hasValue: ModifierParser.hasValue(data, index),
            value: ModifierParser.getValue(source, data, index),
            negated: ModifierParser.isNegated(data, index),
        }))).toEqual([
            {
                name: 'third-party', hasValue: false, value: null, negated: true,
            },
            {
                name: 'domain', hasValue: true, value: 'example.com', negated: false,
            },
            {
                name: 'script', hasValue: false, value: null, negated: false,
            },
        ]);
    });

    it('rejects a modifier list without modifiers', () => {
        const ctx = createTokenizedContext('||example.org^$');

        expect(() => ModifierListParser.parse(ctx, ctx.tokenCount, 0, 0)).toThrow('Empty modifiers are not allowed');
    });

    it('looks modifiers up by name', () => {
        const source = '||example.org^$third-party,domain=example.com,script';
        const data = parse(source);
        const names = ['third-party', 'domain', 'script', 'image'];

        expect(names.map((name) => ModifierListParser.findIndex(source, data, name))).toEqual([0, 1, 2, -1]);
        expect(names.map((name) => ModifierListParser.hasNamed(source, data, name)))
            .toEqual([true, true, true, false]);
        expect(ModifierParser.nameEquals(source, data, 2, 'script')).toBe(true);
        expect(ModifierParser.nameEquals(source, data, 2, 'image')).toBe(false);
    });

    it.each([
        ['||example.com^$script,image', 'image'],
        ['||example.com^$script,image$/a', 'image$/a'],
    ])('does not use the `$` before the range in %s', (source, pattern) => {
        const ctx = createTokenizedContext(source);
        NetworkRuleParser.parse(ctx, ctx.types.indexOf(TokenType.Comma) + 1);

        expect(NetworkRuleParser.hasSeparator(ctx.data)).toBe(false);
        expect(NetworkRuleParser.getPattern(source, ctx.data)).toBe(pattern);
    });
});
