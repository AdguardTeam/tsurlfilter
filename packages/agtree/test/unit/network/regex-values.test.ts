/**
 * @file Special characters in the regexp values of network rule modifiers.
 */

import { describe, expect, test } from 'vitest';

import { type NetworkRule, ValueKind } from '../../../src/nodes';
import { RegExpUtils } from '../../../src/utils/regexp';
import { parseAst } from '../../helpers/parse';

const parseNetworkRule = (rule: string): NetworkRule => parseAst(rule) as NetworkRule;

const CHARACTERS = [',', '$', '|', String.raw`\/`, '##', '$$', '#$#', '[/]', '[,]', '{1,3}'];
const POSITIONS = [
    (text: string): string => `/${text}b/`,
    (text: string): string => `/a${text}b/`,
    (text: string): string => `/a${text}/`,
    (text: string): string => `/a${text}b${text}c/`,
];
const MODIFIERS: [string, (regexp: string) => string][] = [
    ['removeparam', (regexp) => `removeparam=${regexp}`],
    ['removeparam with a flag', (regexp) => `removeparam=${regexp}i`],
    ['cookie', (regexp) => `cookie=${regexp}`],
    ['cookie with an option', (regexp) => `cookie=${regexp};maxAge=3600`],
    ['domain', (regexp) => `domain=${regexp}`],
    ['domain list', (regexp) => `domain=example.org|${regexp}|~${regexp}`],
    ['domain list with spaces', (regexp) => `domain=example.org| ${regexp} |~${regexp} | ${regexp}`],
    ['header', (regexp) => `header=set-cookie:${regexp}`],
    ['requestheader', (regexp) => `requestheader=set-cookie:${regexp}`],
    ['responseheader', (regexp) => `responseheader=set-cookie:${regexp}`],
    ['urlskip', (regexp) => `urlskip=${regexp}`],
    ['urlskip with a step after the regexp', (regexp) => `urlskip=${regexp} +https`],
    ['urlskip with several regexps', (regexp) => `urlskip=?url ${regexp} -base64 ${regexp}`],
    ['permissions', (regexp) => `permissions=${regexp}`],
    ['replace', (regexp) => `replace=${regexp}x,y$1/g`],
    ['urltransform', (regexp) => `urltransform=${regexp}x,y$1/`],
    ['uritransform', (regexp) => `uritransform=${regexp}x,y$1/`],
];

describe('regexp values of network rule modifiers', () => {
    describe.each(MODIFIERS)('%s', (_name, createModifier) => {
        test.each(CHARACTERS)('keeps %s in every position', (text) => {
            for (const place of POSITIONS) {
                const modifier = createModifier(place(text));

                for (const [list, count] of [
                    [modifier, 1],
                    [`${modifier},script`, 2],
                    [`script,${modifier}`, 2],
                    [`script,${modifier},third-party`, 3],
                ] as const) {
                    const rule = parseNetworkRule(`||example.com^$${list}`);
                    const actual = rule.modifiers!.children.map(({ name, value }) => (
                        value ? `${name.value}=${value.value}` : name.value
                    ));

                    expect(rule.pattern.value).toBe('||example.com^');
                    expect(actual).toHaveLength(count);
                    expect(actual.join(',')).toBe(list);
                }
            }
        });
    });

    test.each([
        ['removeparam=/a,b/ ,script', 'White space is not allowed next to a separator of the modifier list'],
        ['removeparam=/a/ ,script', 'White space is not allowed next to a separator of the modifier list'],
        ['urlskip=/a,b/ ,script', 'White space is not allowed next to a separator of the modifier list'],
    ])('rejects a space before the next modifier: %s', (list, message) => {
        expect(() => parseNetworkRule(`||example.com^$${list}`)).toThrow(message);
    });

    test.each([
        ['/a/', ValueKind.Regex],
        ['/a/i', ValueKind.Regex],
        ['/a/b/', ValueKind.Regex],
        ['/a[/]b/', ValueKind.Regex],
        [String.raw`/a\/b/`, ValueKind.Regex],
        ['/a/b', undefined],
        [String.raw`/a\/`, undefined],
        ['//', undefined],
        ['a/', undefined],
    ])('reads the kind of %s', (value, kind) => {
        expect(parseNetworkRule(`||example.com^$removeparam=${value}`).modifiers!.children[0].value).toMatchObject({
            value,
            ...(kind && { kind }),
        });
        expect(RegExpUtils.isRegexPattern(value.replace(/i$/, ''))).toBe(kind !== undefined);
    });

    test.each([
        ['removeparam', '/a/|/b/', undefined],
        ['cookie', '/a/', ValueKind.Regex],
        ['cookie', '/a;b/', ValueKind.Regex],
        ['cookie', '/a/;maxAge=1/', undefined],
        ['replace', '/a/b/', undefined],
        ['replace', '/a/b/i', undefined],
        ['urltransform', '/a/b/', undefined],
        ['uritransform', '/a/b/', undefined],
        ['urlskip', '/a/ /b/', undefined],
        ['header', '/a/', undefined],
    ])('reads the kind of $%s=%s', (name, value, kind) => {
        const [modifier] = parseNetworkRule(`||example.com^$${name}=${value}`).modifiers!.children;

        expect(modifier.value).toMatchObject({ value });
        expect(modifier.value!.kind).toBe(kind);
    });

    test('splits a value that only looks like a regexp', () => {
        const rule = parseNetworkRule('||example.com^$redirect=/a.js,script');

        expect(rule.modifiers!.children.map(({ name }) => name.value)).toEqual(['redirect', 'script']);
    });

    test('splits a step that only looks like a regexp', () => {
        const rule = parseNetworkRule('||example.com^$urlskip=/a.js +https,script');

        expect(rule.modifiers!.children.map(({ name }) => name.value)).toEqual(['urlskip', 'script']);
    });

    test('does not end the replacement at a bracket', () => {
        const rule = parseNetworkRule(
            String.raw`||example.com^$script,replace=/\[/[/,domain=example.org|example.net`,
        );

        expect(rule.modifiers!.children.map(({ name }) => name.value)).toEqual(['script', 'replace', 'domain']);
    });
});
