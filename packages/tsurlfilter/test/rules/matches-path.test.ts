/**
 * @file The `$path` modifier of a converted rule applies to the same paths as the
 * `:matches-path()` operator of uBlock Origin.
 */

import { describe, expect, it } from 'vitest';

import { RawRuleConverter } from '@adguard/agtree';

import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import { createCosmeticRule } from '../helpers/rule-creator';

/**
 * Paths of the checked pages. They are in lower case, because `$path` ignores the
 * case.
 */
const PATHS = [
    '/',
    '/?a=b',
    '/a',
    '/a/',
    '/ab',
    '/ab/',
    '/ab/c',
    '/abab',
    '/abd',
    '/x/abd/i',
    '/x/ab',
    '/a b',
    '/a.b',
    '/a|b',
    '/a^b',
    '/a$b',
    '/a*b,c',
    '/azb,c',
    '/a,b/',
    '/x/a,b/c',
    '/a[b]',
    '/a(b)',
    '/a\\b',
    '//',
    '/%c3%a9',
];

describe('converted :matches-path()', () => {
    /**
     * Argument of the operator, and the regexp that uBlock Origin makes of it: a
     * text between slashes, with the optional flags `i`, `m` and `u`, is a regexp,
     * and any other text is searched as it is.
     */
    const CASES: [argument: string, regexp: RegExp][] = [
        ['a', /a/],
        ['/', /\//],
        ['//', /\/\//],
        ['/ab', /\/ab/],
        ['ab/', /ab\//],
        ['a,b/', /a,b\//],
        ['/a,b', /\/a,b/],
        ['/a*b,c', /\/a\*b,c/],
        ['/a*b', /\/a\*b/],
        ['/a^', /\/a\^/],
        ['|/a', /\|\/a/],
        ['a|', /a\|/],
        ['||a', /\|\|a/],
        ['a.b', /a\.b/],
        ['a$b', /a\$b/],
        ['a[b]', /a\[b\]/],
        ['a(b)', /a\(b\)/],
        ['a\\b', /a\\b/],
        ['/é', /\/%c3%a9/],
        ['"/a b"', /\/a b/],
        ["'/a,b'", /\/a,b/],
        ["''", /^/],
        ['/abd/i', /abd/],
        ['/ABD/i', /abd/],
        ['/^\\/ab$/m', /^\/ab$/],
        ['/abd/g', /\/abd\/g/],
        ['/ab/', /ab/],
        ['/^\\/ab$/', /^\/ab$/],
        ['/^\\/$/', /^\/$/],
        ['/^/', /^/],
        ['/$/', /$/],
        ['/^\\/x|b$/', /^\/x|b$/],
        ['/b*$/', /b*$/],
        ['/(ab)\\1/', /(ab)\1/],
        ['/(?<!b)$/', /(?<!b)$/],
        ['/ab\\b/', /ab\b/],
        ['/[a,b]{2}\\//', /[a,b]{2}\//],
        ['/a/b/', /a\/b/],
        ['/^((?!ab).)*$/', /^((?!ab).)*$/],
        ['/é/', /%c3%a9/],
    ];

    /**
     * Finds the paths that a converted rule applies to.
     *
     * @param rule Rule in uBlock Origin syntax.
     *
     * @returns Paths.
     */
    const getPaths = (rule: string): string[] => {
        const { result: [converted] } = RawRuleConverter.convertToAdg(rule);
        const cosmeticRule = createCosmeticRule(converted);

        return PATHS.filter((path) => cosmeticRule.match(
            new Request(`https://example.com${path}`, '', RequestType.Document),
        ));
    };

    it.each(CASES)('%s applies as in uBlock Origin', (argument, regexp) => {
        expect(getPaths(`##.ad:matches-path(${argument})`)).toEqual(PATHS.filter((path) => regexp.test(path)));
    });

    it.each(CASES)('negated %s applies as in uBlock Origin', (argument, regexp) => {
        expect(getPaths(`##.ad:not(:matches-path(${argument}))`)).toEqual(PATHS.filter((path) => !regexp.test(path)));
    });
});
