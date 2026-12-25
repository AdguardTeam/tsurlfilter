/**
 * @file Tests for convenience parsing utilities.
 */
import { describe, expect, test } from 'vitest';

import {
    parseAppList,
    parseDomainList,
    parseMethodList,
    parseModifier,
    parseStealthOptionList,
} from '../../src/ast-utils/parsing';
import { COMMA, PIPE_MODIFIER_SEPARATOR } from '../../src/utils/constants';

describe('parseDomainList', () => {
    test('parses a small domain list', () => {
        const result = parseDomainList('example.com|~example.org');

        expect(result.children.map((c) => c.value)).toEqual(['example.com', 'example.org']);
        expect(result.children.map((c) => c.exception)).toEqual([false, true]);
    });

    test.each([
        { count: 400, separator: PIPE_MODIFIER_SEPARATOR },
        { count: 400, separator: COMMA },
        { count: 1000, separator: PIPE_MODIFIER_SEPARATOR },
    ] as const)(
        'does not truncate a large list of $count domains (separator "$separator")',
        ({ count, separator }) => {
            const domains = Array.from({ length: count }, (_, i) => `sub${i}.example${i}.com`);
            const value = domains.join(separator);

            const result = parseDomainList(value, 0, separator);

            // Every domain must be present — the token buffer used to stop at
            // 1024 tokens, silently dropping trailing domains.
            expect(result.children).toHaveLength(count);
            expect(result.children.map((c) => c.value)).toEqual(domains);
        },
    );

    test('preserves a trailing exception domain in a large list', () => {
        const domains = Array.from({ length: 400 }, (_, i) => `sub${i}.example${i}.com`);
        // Last domain is an exclusion; truncation used to drop it and broaden scope.
        const value = `${domains.join(PIPE_MODIFIER_SEPARATOR)}|~tail-exclusion.example.com`;

        const result = parseDomainList(value);

        expect(result.children).toHaveLength(domains.length + 1);
        const last = result.children[result.children.length - 1];
        expect(last.value).toBe('tail-exclusion.example.com');
        expect(last.exception).toBe(true);
    });

    test('allows white space around the separator', () => {
        expect(parseDomainList('example.com | ~example.org').children).toMatchObject([
            { value: 'example.com', exception: false },
            { value: 'example.org', exception: true },
        ]);
    });

    test('parses a negated regex domain as one exception item', () => {
        // F-001: the regex was split at the embedded `|`, so the exclusion
        // became two permitted literals.
        const result = parseDomainList('~/(^|\\.)example\\.com/', 0, '|');

        expect(result.children).toHaveLength(1);
        expect(result.children[0].value).toBe('/(^|\\.)example\\.com/');
        expect(result.children[0].exception).toBe(true);
    });

    test('keeps a negated regex item next to literal domains', () => {
        const result = parseDomainList('example.com|~/(^|\\.)example\\.org/', 0, '|');

        expect(result.children.map((c) => ({ value: c.value, exception: c.exception }))).toEqual([
            { value: 'example.com', exception: false },
            { value: '/(^|\\.)example\\.org/', exception: true },
        ]);
    });

    describe('regex items in the list validator', () => {
        test.each([
            { value: '/(a||b)/', expected: ['/(a||b)/'] },
            { value: '~/(a||b)/', expected: ['/(a||b)/'] },
            { value: '/a~b/', expected: ['/a~b/'] },
            { value: '/a\\/b/|example.com', expected: ['/a\\/b/', 'example.com'] },
            { value: '/x/i|/y/m', expected: ['/x/i', '/y/m'] },
            { value: 'example.com|/(x||y)/', expected: ['example.com', '/(x||y)/'] },
        ])('does not split $value at separators inside the regex', ({ value, expected }) => {
            expect(parseDomainList(value, 0, '|').children.map((c) => c.value)).toEqual(expected);
        });

        test('does not split a regex item at the comma separator', () => {
            const result = parseDomainList('/(a,b)/', 0, ',');

            expect(result.children.map((c) => c.value)).toEqual(['/(a,b)/']);
        });

        test('still rejects an unterminated regex with a separator inside', () => {
            // No closing slash: the legacy validator sees the `||`.
            expect(() => parseDomainList('/(a||b', 0, '|')).toThrow('Empty value specified in the list');
        });

        test('does not read the separators of the previous list', () => {
            expect(() => parseDomainList('/a||')).toThrow('Empty value specified in the list');
            expect(() => parseDomainList('/a|')).toThrow('Unclosed regexp literal, no closing delimiter found');
        });
    });
});

describe('parseAppList', () => {
    test('parses a pipe-separated app list with negation', () => {
        const list = parseAppList('Example.exe|com.example.osx|~Bad.exe');
        expect(list.type).toBe('AppList');
        expect(list.separator).toBe('|');
        expect(list.children).toEqual([
            { type: 'App', value: 'Example.exe', exception: false },
            { type: 'App', value: 'com.example.osx', exception: false },
            { type: 'App', value: 'Bad.exe', exception: true },
        ]);
    });

    test('does not apply the regex-list exception to app lists', () => {
        // Apps never contain regexes, so the legacy list errors stay.
        expect(() => parseAppList('a||b')).toThrow('Empty value specified in the list');
        expect(parseAppList('My App ~ Beta|x~~y|a~|b').children.map(({ value }) => value))
            .toEqual(['My App ~ Beta', 'x~~y', 'a~', 'b']);
        expect(() => parseAppList('/(a||b)/')).toThrow('Empty value specified in the list');
    });
});

test.each([
    ['GET~|POST', 'Exception marker cannot be followed by a separator'],
    ['a~~b', 'Exception marker cannot be followed by another exception marker'],
    ['a|b~', 'Exception marker must be followed by a value'],
])('method and stealth option lists reject %s', (value, message) => {
    expect(() => parseMethodList(value)).toThrow(message);
    expect(() => parseStealthOptionList(value)).toThrow(message);
});

describe('parseMethodList', () => {
    test('parses a pipe-separated method list with negation', () => {
        const list = parseMethodList('get|post|~put');
        expect(list.type).toBe('MethodList');
        expect(list.children).toEqual([
            { type: 'Method', value: 'get', exception: false },
            { type: 'Method', value: 'post', exception: false },
            { type: 'Method', value: 'put', exception: true },
        ]);
    });
});

describe('parseStealthOptionList', () => {
    test('parses a pipe-separated stealth option list', () => {
        const list = parseStealthOptionList('referrer|~dpi');
        expect(list.type).toBe('StealthOptionList');
        expect(list.children).toEqual([
            { type: 'StealthOption', value: 'referrer', exception: false },
            { type: 'StealthOption', value: 'dpi', exception: true },
        ]);
    });
});

describe('parseModifier', () => {
    test('parses a bare modifier', () => {
        const mod = parseModifier('match-case');
        expect(mod.type).toBe('Modifier');
        expect(mod.name.value).toBe('match-case');
        expect(mod.exception).toBe(false);
        expect(mod.value).toBeUndefined();
    });

    test('parses a negated modifier', () => {
        const mod = parseModifier('~third-party');
        expect(mod.name.value).toBe('third-party');
        expect(mod.exception).toBe(true);
    });

    test('parses a modifier with a value', () => {
        const mod = parseModifier('domain=example.com|~example.org');
        expect(mod.name.value).toBe('domain');
        expect(mod.value?.value).toBe('example.com|~example.org');
        expect(mod.exception).toBe(false);
    });
});
