import { describe, expect, it } from 'vitest';

import { DomainPath } from '../../src/utils/domain-path';

describe('DomainPath', () => {
    it.each([
        [String.raw`/example\.org/`, true],
        ['//', true],
        ['/', false],
        ['/path', false],
        ['example.org/', false],
        ['', false],
    ])('isRegex(%s) is %s', (domain, expected) => {
        expect(DomainPath.isRegex(domain)).toBe(expected);
    });

    it.each([
        ['example.org', { domain: 'example.org' }],
        ['example.org/a/b', { domain: 'example.org', path: '/a/b' }],
        ['/', { domain: '', path: '/' }],
        [String.raw`/example\.org/`, { domain: String.raw`/example\.org/` }],
        [String.raw`/a\/b\/c/`, { domain: '/a/', path: String.raw`/\/b\/c/` }],
        // A character class does not contain the start of a path
        [String.raw`/[a\/]b/`, { domain: String.raw`/[a\/]b/` }],
        [String.raw`/[a\/]b\/c/`, { domain: String.raw`/[a\/]b/`, path: String.raw`/\/c/` }],
        // An escaped bracket does not start or end a character class
        [String.raw`/[a\]\/b]/`, { domain: String.raw`/[a\]\/b]/` }],
        [String.raw`/a\[\/b/`, { domain: String.raw`/a\[/`, path: String.raw`/\/b/` }],
        // The first backslash escapes the second one
        [String.raw`/a\\/b/`, { domain: String.raw`/a\\/b/` }],
        // The last `/` ends the regular expression
        [String.raw`/a\/`, { domain: String.raw`/a\/` }],
    ])('split(%s)', (domain, expected) => {
        expect(DomainPath.split(domain)).toEqual(expected);
    });
});
