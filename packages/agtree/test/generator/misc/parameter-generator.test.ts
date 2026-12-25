import { describe, expect, test } from 'vitest';

import { ParameterGenerator } from '../../../src/generator/misc/parameter-generator';
import { CosmeticRuleType, NodeType, type Parameter } from '../../../src/nodes';
import { QuoteType } from '../../../src/utils/quotes';
import { generateRule, parseAst } from '../../helpers/parse';

const makeParam = (value: string, quoteType: QuoteType): Parameter => ({
    type: NodeType.Parameter,
    value,
    quoteType,
});

describe('ParameterGenerator', () => {
    test('emits clean value verbatim when unquoted', () => {
        expect(ParameterGenerator.generate(makeParam('abc', QuoteType.None))).toBe('abc');
    });

    test.each([
        { value: 'abc', quoteType: QuoteType.Single, expected: "'abc'" },
        { value: 'abc', quoteType: QuoteType.Double, expected: '"abc"' },
        { value: 'abc', quoteType: QuoteType.Backtick, expected: '`abc`' },
    ])('wraps clean value $value with $quoteType quotes', ({ value, quoteType, expected }) => {
        expect(ParameterGenerator.generate(makeParam(value, quoteType))).toBe(expected);
    });

    // The node contract says `value` is already unquoted, so a semantic value
    // that happens to contain the outer quote characters must be escaped and
    // wrapped — not reinterpreted as already-quoted syntax and stripped.
    test('preserves a value that starts and ends with the delimiter', () => {
        expect(ParameterGenerator.generate(makeParam("'abc'", QuoteType.Single))).toBe("'\\'abc\\''");
    });

    test.each([
        'a',
        "'a'",
        '"a"',
        "'it\\'s'",
        "'a'b'",
        String.raw`'a\\'b'`,
        String.raw`'\'`,
    ])('generates the raw parameter %s like its node', (raw) => {
        const rule = parseAst(`##+js(set, ${raw})`);
        if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
            throw new Error('Not a scriptlet rule');
        }

        expect(ParameterGenerator.generateFromRaw(raw)).toBe(raw);
        expect(ParameterGenerator.generate(rule.body.children[0].children[1]!)).toBe(raw);
    });

    test('escapes only unescaped occurrences of the selected delimiter', () => {
        expect(ParameterGenerator.generate(makeParam('a"b"c', QuoteType.Double))).toBe('"a\\"b\\"c"');
    });

    test.each([
        [QuoteType.Single, "'"],
        [QuoteType.Double, '"'],
        [QuoteType.Backtick, '`'],
    ])('the %s parameters of a generated rule keep their values', (quoteType, quote) => {
        const rule = parseAst('##+js(a, b, c)');
        if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
            throw new Error('Not a scriptlet rule');
        }

        for (const value of [0, 2, 4].flatMap((count) => {
            const backslashes = '\\'.repeat(count);
            return [`a${backslashes}${quote}b`, `a${backslashes}`, `${quote}${backslashes}${quote}`];
        })) {
            rule.body.children[0].children[1] = makeParam(value, quoteType);
            const parsed = parseAst(generateRule(rule));

            expect(parsed).toMatchObject({
                body: { children: [{ children: [{}, { value, quoteType }, { value: 'c' }] }] },
            });
        }
    });

    test('writes a parameter with an unknown quote type without quotes', () => {
        expect(ParameterGenerator.generate({ type: NodeType.Parameter, value: "a'b" } as Parameter)).toBe("a'b");
    });

    test('the arguments of a generated rule have the same values for every short text', () => {
        const getArguments = (text: string): (string | undefined)[] => {
            const rule = parseAst(text);
            if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
                throw new Error('Not a scriptlet rule');
            }
            return rule.body.children[0].children.map((parameter) => parameter?.value);
        };

        let texts = [''];
        const changed: string[] = [];
        for (let length = 1; length <= 5; length += 1) {
            texts = texts.flatMap((text) => ['a', '\\', "'", '"', ' ', ','].map((char) => text + char));
            changed.push(...texts.map((text) => `##+js(set, ${text})`).filter((text) => (
                getArguments(text).join('\n') !== getArguments(generateRule(parseAst(text))).join('\n')
            )));
        }

        expect(changed).toEqual([]);
        expect(generateRule(parseAst('##+js(set, a\\ , b)'))).toBe('##+js(set, a\\ , b)');
    });

    test('does not escape a different quote character', () => {
        expect(ParameterGenerator.generate(makeParam('a\'b', QuoteType.Double))).toBe('"a\'b"');
    });
});
