import { describe, expect, it } from 'vitest';

import { type NetworkRule, NetworkRuleType, ValueKind } from '../../../src/nodes';
import { createAstParser, parseAst, parseAstWithParser } from '../../helpers/parse';

/**
 * Parses one network rule.
 *
 * @param input Rule text.
 *
 * @returns Parsed rule.
 */
function parseRule(input: string): NetworkRule {
    const rule = parseAst(input);
    if (rule.type !== NetworkRuleType.NetworkRule) {
        throw new Error(`Expected a network rule, got ${rule.type}`);
    }
    return rule;
}

describe('network rule nodes', () => {
    it.each([
        ['/example\\.org\\/price[$~]/', '/example\\.org\\/price[$~]/'],
        ['/price[$,]/', '/price[$,]/'],
        ['/foo[$bar,baz]/', '/foo[$bar,baz]/'],
        ['/foo$bar,baz/', '/foo$bar,baz/'],
        ['/foo$bar=baz/', '/foo$bar=baz/'],
        ['/banner/ ', '/banner/'],
        ['/ads[/$a-z,]$/', '/ads[/$a-z,]$/'],
        ['@@/ads[/$a-z,]$/', '/ads[/$a-z,]$/'],
        ['/ads[/$domain=a.com]x$/', '/ads[/$domain=a.com]x$/'],
    ])('marks the pattern of %j as a regular expression', (input, pattern) => {
        expect(parseRule(input).pattern).toMatchObject({ value: pattern, kind: ValueKind.Regex });
    });

    it('omits the modifier list from a rule without modifiers', () => {
        const rule = parseRule('||example.org^');

        expect(rule).toMatchObject({ exception: false, pattern: { value: '||example.org^' } });
        expect(rule.modifiers).toBeUndefined();
    });

    it('omits the value of a modifier without an assignment', () => {
        const modifiers = parseRule('||example.org^$third-party,domain=example.com,script').modifiers?.children;

        expect(modifiers?.map((modifier) => modifier.value?.value)).toEqual([undefined, 'example.com', undefined]);
    });

    it.each([
        ['||example.org^$replace=/foo/bar/i', [['replace', '/foo/bar/i']]],
        ['||example.org^$replace=/foo/bar/i,script', [['replace', '/foo/bar/i'], ['script', undefined]]],
        ['||example.org^$removeparam=/a=b/', [['removeparam', '/a=b/']]],
        ['||example.org^$removeparam=/a$b=c/', [['removeparam', '/a$b=c/']]],
        ['||example.org^$removeparam=/a$b=c/,script', [['removeparam', '/a$b=c/'], ['script', undefined]]],
        ['/a$b=c/$removeparam=/a$b=c/', [['removeparam', '/a$b=c/']]],
        ['/a$/$script,domain=example.com', [['script', undefined], ['domain', 'example.com']]],
        ['/ads[/$]/$script', [['script', undefined]]],
        ['/ads[/$domain=/x/', [['domain', '/x/']]],
    ])('splits the modifiers of %j into names and values', (input, expected) => {
        const modifiers = parseRule(input).modifiers?.children;

        expect(modifiers?.map(({ name, value }) => [name.value, value?.value])).toEqual(expected);
    });

    it('replaces every field when a parser is reused', () => {
        const parser = createAstParser();

        expect(parseAstWithParser(parser, '||first.org^$script')).toMatchObject({
            exception: false,
            pattern: { value: '||first.org^' },
            modifiers: { children: [{ name: { value: 'script' } }] },
        });
        expect(parseAstWithParser(parser, '@@||second.org^$image')).toMatchObject({
            exception: true,
            pattern: { value: '||second.org^' },
            modifiers: { children: [{ name: { value: 'image' } }] },
        });
    });
});
