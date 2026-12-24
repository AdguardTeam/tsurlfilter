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
        ['example.org', -1],
        ['example.org/a/b', 11],
        ['/', 0],
        [String.raw`/example\.org/`, -1],
        [String.raw`/a\/b\/c/`, 2],
        // A character class does not contain the start of a path
        [String.raw`/[a\/]b/`, -1],
        [String.raw`/[a\/]b\/c/`, 7],
        // The last `/` ends the regular expression
        [String.raw`/a\/`, -1],
    ])('findStart(%s) is %i', (domain, expected) => {
        expect(DomainPath.findStart(domain)).toBe(expected);
    });
});
