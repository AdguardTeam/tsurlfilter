import { describe, expect, it } from 'vitest';

import {
    createParserContext,
    initParserContext,
    ModifierListParser,
    ModifierParser,
    NetworkRuleParser,
} from '../../../src/parser';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);
const ctx = createParserContext();

/**
 * Writes the record of one network rule to the shared buffer.
 *
 * @param source Rule text.
 *
 * @returns Shared record buffer.
 */
function parse(source: string): Int32Array {
    tokenizer.setSource(source);
    initParserContext(ctx, source, tokenizer);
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
});
