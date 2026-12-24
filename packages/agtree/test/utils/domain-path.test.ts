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
        [String.raw`/example\.org\/a\/b/`, { domain: String.raw`/example\.org$/`, path: String.raw`/\/a\/b/` }],
        // One `$` at the end is enough
        [String.raw`/a$\/b/`, { domain: '/a$/', path: String.raw`/\/b/` }],
        [String.raw`/a\\$\/b/`, { domain: String.raw`/a\\$/`, path: String.raw`/\/b/` }],
        [String.raw`/a\$\/b/`, { domain: String.raw`/a\$$/`, path: String.raw`/\/b/` }],
        [String.raw`/a$|b\/c/`, { domain: '/a$|b$/', path: String.raw`/\/c/` }],
        [String.raw`/$\/b/`, { domain: '/$/', path: String.raw`/\/b/` }],
        [String.raw`/\/b/`, { domain: '/$/', path: String.raw`/\/b/` }],
        // The products divide it also in a group or in a character class
        [String.raw`/(a\/b)/`, { domain: '/(a$/', path: String.raw`/\/b)/` }],
        [String.raw`/[a\/b]/`, { domain: '/[a$/', path: String.raw`/\/b]/` }],
        [String.raw`/a\/`, { domain: '/a$/', path: String.raw`/\/` }],
    ])('split(%s)', (domain, expected) => {
        expect(DomainPath.split(domain)).toEqual(expected);
    });
});
