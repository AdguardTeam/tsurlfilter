import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import {
    type AnyRule,
    CosmeticRuleSeparator,
    NetworkRuleType,
    NodeType,
    RuleCategory,
} from '../../../src/nodes';
import { getErrorMessage } from '../../../src/shared/error';
import { findHostRuleComment, splitHostRule } from '../../../src/structural/network/host-candidate';
import {
    generateRule,
    listSourceRanges,
    parseAst,
    parseList,
} from '../../helpers/parse';
import { createTokenizedContext } from '../../helpers/tokenized-context';

/**
 * Matches the separators of rules whose body is a CSS declaration block.
 */
const CSS_INJECTION_SEPARATOR = /^#@?\$\??#$/;

/**
 * Calls a parser function.
 *
 * @param parse Parser function.
 *
 * @returns Its result, or the message of the error that it throws.
 */
const readResult = (parse: () => AnyRule): AnyRule | string => {
    try {
        return parse();
    } catch (error) {
        return getErrorMessage(error);
    }
};

describe('host rule', () => {
    it.each<[string, string, string[], string | undefined]>([
        ['127.0.0.1 example.com example.org', '127.0.0.1', ['example.com', 'example.org'], undefined],
        ['example.org', '0.0.0.0', ['example.org'], undefined],
        ['::1 localhost', '::1', ['localhost'], undefined],
        ['0.0.0.0 example.com # block this', '0.0.0.0', ['example.com'], 'block this'],
        ['localhost', '0.0.0.0', ['localhost'], undefined],
        ['ads.example.com', '0.0.0.0', ['ads.example.com'], undefined],
        ['ads.js', '0.0.0.0', ['ads.js'], undefined],
        ['Ads.Example.COM', '0.0.0.0', ['Ads.Example.COM'], undefined],
        ['xn--e1afmkfd.xn--p1ai', '0.0.0.0', ['xn--e1afmkfd.xn--p1ai'], undefined],
        [`${'a'.repeat(63)}.com`, '0.0.0.0', [`${'a'.repeat(63)}.com`], undefined],
        ['fe80::1%lo0 localhost', 'fe80::1%lo0', ['localhost'], undefined],
        ['0.0.0.0 Example.com _dmarc.example.org', '0.0.0.0', ['Example.com', '_dmarc.example.org'], undefined],
        ['127.0.0.1\texample.com', '127.0.0.1', ['example.com'], undefined],
        ['0.0.0.0 пример.рф', '0.0.0.0', ['пример.рф'], undefined],
        ['0.0.0.0 ПРИМЕР.РФ', '0.0.0.0', ['ПРИМЕР.РФ'], undefined],
        // The text after the first `#` is a comment, whatever it contains.
        ['0.0.0.0 example.com ## x', '0.0.0.0', ['example.com'], '# x'],
        ['0.0.0.0 example.com # a$$b', '0.0.0.0', ['example.com'], 'a$$b'],
        ['0.0.0.0 example.com # $script,a b', '0.0.0.0', ['example.com'], '$script,a b'],
        ['0.0.0.0 example.com#comment', '0.0.0.0', ['example.com'], 'comment'],
        ['0.0.0.0 example.com##.ad', '0.0.0.0', ['example.com'], '#.ad'],
        ['example.com # $script,a b', '0.0.0.0', ['example.com'], '$script,a b'],
        ['example.com #comment$script, image', '0.0.0.0', ['example.com'], 'comment$script, image'],
        ['example.com #foo##bar', '0.0.0.0', ['example.com'], 'foo##bar'],
        ['example.com #', '0.0.0.0', ['example.com'], ''],
    ])('splits %s into its parts', (input, ip, hostnames, comment) => {
        const rule = parseAst(input, { hostRules: true });
        if (rule.type !== NetworkRuleType.HostRule) {
            throw new Error(`Expected a host rule, got ${rule.type}`);
        }

        expect(rule.ip).toEqual({ type: NodeType.Value, value: ip });
        expect(rule.hostnames.children.map(({ value }) => value)).toEqual(hostnames);
        expect(rule.comment?.value).toBe(comment);
    });

    it('locates the inline comment with its marker', () => {
        const input = '0.0.0.0 example.com # block this';
        const rule = parseAst(input, { hostRules: true, locations: true });

        expect(listSourceRanges(input, rule)).toEqual([
            ['HostRule', '0.0.0.0 example.com # block this', 0, 32],
            ['Value', '0.0.0.0', 0, 7],
            ['Value', 'example.com', 8, 19],
            ['Value', '# block this', 20, 32],
        ]);
        expect(generateRule(rule)).toBe(input);
    });

    it.each([
        '||example.org^$script',
        'example.org^',
        '127.0.0.1',
        '_200x250.png',
        'a',
        'example.c',
        'example.c0',
        '-example.com',
        'example-.com',
        'example..com',
        'example.com.',
        `${'a'.repeat(64)}.com`,
        `${'a.'.repeat(126)}aa`,
        'example.com example.org',
        '0.0.0.0 example..com',
        'example.com#ad',
        'пример.рф',
    ])('reads %s as a network rule', (input) => {
        expect(parseAst(input, { hostRules: true })).toMatchObject({
            type: NetworkRuleType.NetworkRule,
            category: RuleCategory.Network,
        });
    });

    it.each([
        '##.ad',
        'example.com##.ad',
        'example.com#@#.ad',
        ...Object.values(CosmeticRuleSeparator).map((separator) => (
            `example.com ${separator}${CSS_INJECTION_SEPARATOR.test(separator) ? 'div { color: red }' : 'div'}`
        )),
        '# comment',
        '! comment',
    ])(
        'reads %s in the same way with and without host rules',
        (input) => {
            expect(readResult(() => parseAst(input, { hostRules: true }))).toEqual(readResult(() => parseAst(input)));
        },
    );

    it.each(['::1 -#', '0.0.0.0 - # c', '0.0.0.0 example.com b..c #x y', 'example.com#ad'])(
        'keeps the text after # when %s is not a host rule',
        (input) => {
            const rule = parseAst(input, { hostRules: true });

            expect(rule).toMatchObject({ type: NetworkRuleType.NetworkRule, pattern: { value: input } });
            expect(parseList(input, { hostRules: true }).children[0]).toEqual(rule);
            expect(generateRule(rule)).toBe(input);
        },
    );

    it('reads a line in the same way in a filter list', () => {
        for (const input of [
            '0.0.0.0 example.com ## x',
            '0.0.0.0 example.com#x',
            'localhost # $script,a b',
            'example.com #foo##bar',
            'example.com #comment$script, image',
            'fe80::1%lo0 localhost',
        ]) {
            const [rule] = parseList(input, { hostRules: true }).children;

            expect(rule).toEqual(parseAst(input, { hostRules: true }));
        }
    });

    it.each([
        '0.0.0.0 example.com',
        '0.0.0.0 example.com#comment',
        'example.com # comment',
        'example.com #foo##bar',
        'localhost',
        'example.com#ad',
        'example.com##.ad',
        '||example.com^$script',
    ])('reads %s in the same way from a range of tokens', (input) => {
        const before = '||example.org^$script';
        const source = `${before}\n${input}`;
        const ctx = createTokenizedContext(source);
        const startTi = createTokenizedContext(`${before}\n`).tokenCount;
        const options = { parseHostRules: true };

        expect(new RuleParserPipeline().parseRange(ctx, startTi, ctx.tokenCount, 0, options))
            .toEqual(new RuleParserPipeline().parse(input, options));

        const located = new RuleParserPipeline()
            .parseRange(ctx, startTi, ctx.tokenCount, 0, { ...options, isLocIncluded: true });
        expect([located.start, located.end]).toEqual([before.length + 1, source.length]);
    });

    it.each(['127.0.0.1 example.com', 'example.org'])('reads %s as a network rule by default', (input) => {
        const ctx = createTokenizedContext(input);

        expect(parseAst(input).type).toBe(NetworkRuleType.NetworkRule);
        expect(new RuleParserPipeline().parseRange(ctx, 0, ctx.tokenCount, 0).type).toBe(NetworkRuleType.NetworkRule);
    });

    it('finds a comment only in a host rule', () => {
        const find = (source: string): number => {
            const ctx = createTokenizedContext(source);
            return findHostRuleComment(ctx, 0, ctx.tokenCount);
        };

        expect(find('a.com #b')).toBe(4);
        expect(find('a.com')).toBe(-1);
        expect(find('a.com ##b')).toBe(-1);
        expect(find('||a.com #b')).toBe(-1);
    });

    it('splits a text into ranges', () => {
        expect(splitHostRule('::1 a.com #b', 0, 12)).toEqual({
            ip: { start: 0, end: 3 },
            hostnames: [{ start: 4, end: 9 }],
            comment: { start: 10, end: 12 },
        });
        expect(splitHostRule('a.com', 0, 5)).toEqual({
            ip: null,
            hostnames: [{ start: 0, end: 5 }],
            comment: null,
        });
        expect(splitHostRule('', 0, 0)).toBeNull();
        expect(splitHostRule(' ', 0, 1)).toBeNull();
    });
});
