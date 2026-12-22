import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { HostRuleAstBuilder } from '../../../src/ast-builder/network/host-rule';
import { NetworkRuleType, RuleCategory } from '../../../src/nodes';
import { generateRule, listSourceRanges, parseAst } from '../../helpers/parse';

describe('host rule', () => {
    it.each<[string, string, string[], string | undefined]>([
        ['127.0.0.1 example.com example.org', '127.0.0.1', ['example.com', 'example.org'], undefined],
        ['example.org', '0.0.0.0', ['example.org'], undefined],
        ['::1 localhost', '::1', ['localhost'], undefined],
        ['0.0.0.0 example.com # block this', '0.0.0.0', ['example.com'], 'block this'],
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

    it.each(['||example.org^$script', 'example.org^', '127.0.0.1'])('reads %s as a network rule', (input) => {
        expect(parseAst(input, { hostRules: true })).toMatchObject({
            type: NetworkRuleType.NetworkRule,
            category: RuleCategory.Network,
        });
    });

    it('does not run the host parser when host rules are disabled', () => {
        const parse = vi.spyOn(HostRuleAstBuilder, 'parse');

        expect(parseAst('127.0.0.1 example.com').type).toBe(NetworkRuleType.NetworkRule);
        parseAst('||example.org^$script');
        parseAst('example.org');

        expect(parse).not.toHaveBeenCalled();
        parse.mockRestore();
    });
});
