import { describe, expect, it } from 'vitest';

import { DomainPath } from '../../../src/shared/domain-path';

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
        [String.raw`/a\\/b/`, { domain: String.raw`/a\$/`, path: String.raw`/\/b/` }],
        // The closing slash is not the start of a path
        [String.raw`/a\/`, { domain: String.raw`/a\/` }],
        [String.raw`/foo|example\.org\\/`, { domain: String.raw`/foo|example\.org\\/` }],
        [String.raw`/a\/b\\/`, { domain: '/a$/', path: String.raw`/\/b\\/` }],
    ])('split(%s)', (domain, expected) => {
        expect(DomainPath.split(domain)).toEqual(expected);
    });

    it.each([
        [String.raw`/example\.org\/x/`, true],
        [String.raw`/example\.org(\/|$)/`, false],
        // Only one part is not valid
        [String.raw`/example\.org\/x)/`, false],
        [String.raw`/(example\.org\/x/`, false],
        // The commas are escaped only because of the domain list
        [String.raw`/a{1\,2}\/x/`, true],
        [String.raw`/a{2\,1}\/x/`, false],
        [String.raw`/a\/x{2\,1}/`, false],
        // Only AdGuard apps have this syntax
        [String.raw`/(?i)a\/x++/`, true],
        // Only JavaScript has this syntax
        [String.raw`/a[^]\/x[^]/`, true],
        [String.raw`/(?i)a\/x[^]/`, false],
    ])('hasValidParts(%s) is %s', (domain, expected) => {
        expect(DomainPath.hasValidParts(domain)).toBe(expected);
    });
});
