import { describe, expect, it } from 'vitest';

import { NetworkRuleType, RuleCategory } from '../../../src/nodes';
import {
    generateRule,
    listSourceRanges,
    parseAst,
    parseList,
} from '../../helpers/parse';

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
        // The text after the first `#` is a comment, whatever it contains.
        ['0.0.0.0 example.com ## x', '0.0.0.0', ['example.com'], '# x'],
        ['0.0.0.0 example.com # a$$b', '0.0.0.0', ['example.com'], 'a$$b'],
        ['0.0.0.0 example.com # $script,a b', '0.0.0.0', ['example.com'], '$script,a b'],
        ['0.0.0.0 example.com#comment', '0.0.0.0', ['example.com'], 'comment'],
        ['0.0.0.0 example.com##.ad', '0.0.0.0', ['example.com'], '#.ad'],
        ['example.com # $script,a b', '0.0.0.0', ['example.com'], '$script,a b'],
    ])('splits %s into its parts', (input, ip, hostnames, comment) => {
        const rule = parseAst(input, { hostRules: true });
        if (rule.type !== NetworkRuleType.HostRule) {
            throw new Error(`Expected a host rule, got ${rule.type}`);
        }

        expect(rule.ip.value).toBe(ip);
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
    ])('reads %s as a network rule', (input) => {
        expect(parseAst(input, { hostRules: true })).toMatchObject({
            type: NetworkRuleType.NetworkRule,
            category: RuleCategory.Network,
        });
    });

    it.each(['##.ad', 'example.com##.ad', 'example.com#@#.ad', '# comment', '! comment'])(
        'reads %s in the same way with and without host rules',
        (input) => {
            expect(parseAst(input, { hostRules: true })).toEqual(parseAst(input));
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
            'fe80::1%lo0 localhost',
        ]) {
            const [rule] = parseList(input, { hostRules: true }).children;

            expect(rule).toEqual(parseAst(input, { hostRules: true }));
        }
    });

    it.each(['127.0.0.1 example.com', 'example.org'])('reads %s as a network rule by default', (input) => {
        expect(parseAst(input).type).toBe(NetworkRuleType.NetworkRule);
    });
});
