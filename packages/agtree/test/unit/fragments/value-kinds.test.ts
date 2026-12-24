import { describe, expect, test } from 'vitest';

import {
    type NetworkRule,
    NetworkRuleType,
    NodeType,
    ValueKind,
} from '../../../src/nodes';
import { parseAst, parseModifierComponent } from '../../helpers/parse';

/**
 * Parses a network rule.
 *
 * @param input Rule text.
 *
 * @returns Parsed network rule.
 */
const parseNetworkRule = (input: string): NetworkRule => {
    const rule = parseAst(input);
    if (rule.type !== NetworkRuleType.NetworkRule) {
        throw new Error('The input is not a network rule');
    }
    return rule;
};

describe('modifier value kinds', () => {
    test.each<[string, string, string, ValueKind | undefined]>([
        ['domain=example.com', 'domain', 'example.com', ValueKind.DomainList],
        ['denyallow=example.com', 'denyallow', 'example.com', ValueKind.DomainList],
        ['from=example.com', 'from', 'example.com', ValueKind.DomainList],
        ['to=example.com', 'to', 'example.com', ValueKind.DomainList],
        ['csp=default-src self', 'csp', 'default-src self', ValueKind.Csp],
        ['permissions=geolocation=()', 'permissions', 'geolocation=()', ValueKind.Csp],
        ['redirect=noopjs', 'redirect', 'noopjs', ValueKind.Resource],
        ['rewrite=abp-resource:blank-js', 'rewrite', 'abp-resource:blank-js', ValueKind.Resource],
        ['redirect-rule=noopjs', 'redirect-rule', 'noopjs', ValueKind.Resource],
        ['app=/some.*regex/', 'app', '/some.*regex/', ValueKind.Regex],
        ['app=/some.*regex/i', 'app', '/some.*regex/i', ValueKind.Regex],
        // As in a network rule pattern, only the first and the last `/` decide.
        ['app=/foo/bar/', 'app', '/foo/bar/', ValueKind.Regex],
        ['app=/foo/bar', 'app', '/foo/bar', undefined],
        // Several items are not one regexp
        ['path=/a/|/b/', 'path', '/a/|/b/', undefined],
        ['path=/foo/bar|/baz/', 'path', '/foo/bar|/baz/', undefined],
        ['path=/a/ /b/', 'path', '/a/ /b/', undefined],
        ['path=/a/b|c/', 'path', '/a/b|c/', ValueKind.Regex],
        [String.raw`path=/a/b\|/c/`, 'path', String.raw`/a/b\|/c/`, ValueKind.Regex],
    ])('%s', (input, name, value, kind) => {
        const modifier = parseModifierComponent(input);

        expect(modifier.name.value).toBe(name);
        expect(modifier.value?.value).toBe(value);
        expect(modifier.value?.kind).toBe(kind);
    });

    test.each(['third-party', 'important', 'script'])('%s has no value to classify', (input) => {
        const modifier = parseModifierComponent(input);

        expect(modifier.name.value).toBe(input);
        expect(modifier.value).toBeUndefined();
    });

    test.each<[string, string, string | undefined, ValueKind | undefined]>([
        ['||example.com^$domain=bad.com', 'domain', 'bad.com', ValueKind.DomainList],
        ['||example.com^$redirect=noopjs', 'redirect', 'noopjs', ValueKind.Resource],
        ['||example.com^$third-party', 'third-party', undefined, undefined],
    ])('are the same in the network rule %s', (input, name, value, kind) => {
        const { modifiers } = parseNetworkRule(input);

        expect(modifiers?.children).toHaveLength(1);
        expect(modifiers?.children[0].name.value).toBe(name);
        expect(modifiers?.children[0].value?.value).toBe(value);
        expect(modifiers?.children[0].value?.kind).toBe(kind);
    });
});

describe('modifier node types', () => {
    test.each<[string, NodeType, ValueKind | undefined]>([
        ['domain=a.com|~b.net', NodeType.Raw, ValueKind.DomainList],
        ["csp=script-src 'self'", NodeType.Raw, ValueKind.Csp],
        ['redirect=nooptext', NodeType.Value, ValueKind.Resource],
        ['removeparam=/tracking/i', NodeType.Value, ValueKind.Regex],
        ['method=get', NodeType.Value, undefined],
    ])('the value of %s is a %s node of the kind %s', (input, type, kind) => {
        const { modifiers } = parseNetworkRule(`||example.com^$${input}`);

        expect(modifiers?.children).toHaveLength(1);
        expect(modifiers?.children[0].value?.type).toBe(type);
        expect(modifiers?.children[0].value?.kind).toBe(kind);
    });

    test('the name of a modifier is an identifier', () => {
        expect(parseNetworkRule('||example.com^$script').modifiers?.children[0].name)
            .toMatchObject({ value: 'script', kind: ValueKind.Identifier });
    });
});

describe('network pattern kinds', () => {
    test.each<[string, string, ValueKind]>([
        [String.raw`/ads\.js/`, String.raw`/ads\.js/`, ValueKind.Regex],
        [String.raw`/ads\.js/i`, String.raw`/ads\.js/i`, ValueKind.Pattern],
        [String.raw`/ads\.js/$third-party`, String.raw`/ads\.js/`, ValueKind.Regex],
        [String.raw`/banner\d+/`, String.raw`/banner\d+/`, ValueKind.Regex],
        ['||example.com^', '||example.com^', ValueKind.Pattern],
        ['/ads/banner.js', '/ads/banner.js', ValueKind.Pattern],
        // Only the first and the last `/` decide.
        ['/ads/banner/', '/ads/banner/', ValueKind.Regex],
        ['/ads/banner$script', '/ads/banner', ValueKind.Pattern],
        ['///', '///', ValueKind.Regex],
        ['//', '//', ValueKind.Pattern],
        [String.raw`/a\/`, String.raw`/a\/`, ValueKind.Pattern],
        [String.raw`/a\\/`, String.raw`/a\\/`, ValueKind.Regex],
        ['/banner/ x$script', '/banner/ x', ValueKind.Pattern],
    ])('%s', (input, value, kind) => {
        expect(parseNetworkRule(input).pattern).toMatchObject({ value, kind });
    });
});
