import { describe, expect, test } from 'vitest';

import type { NetworkRule } from '../../src/nodes';
import {
    findUnescapedSlash,
    isRegexPattern,
    RegexLiteralFinder,
    skipRegexFlags,
} from '../../src/utils/regex-pattern';
import { RegExpUtils } from '../../src/utils/regexp';
import { parseAst } from '../helpers/parse';

const parseNetworkRule = (rule: string): NetworkRule => parseAst(rule) as NetworkRule;

describe('isRegexPattern', () => {
    const rows: [string, boolean][] = [
        ['/ads/', true],
        ['/ads/banner/', true],
        ['///', true],
        [String.raw`/a\\/`, true],
        [String.raw`/a\/b/`, true],
        ['/^https://[a-z]{40,}/', true],
        ['/ads/banner', false],
        ['ads/', false],
        ['/', false],
        ['//', false],
        [String.raw`/a\/`, false],
        [String.raw`/a\\\/`, false],
        [String.raw`/\/`, false],
        ['/ads/i', false],
        ['/[/]/', true],
    ];

    test.each(rows)('%s: %s', (pattern, expected) => {
        expect(isRegexPattern(pattern)).toBe(expected);
        expect(RegExpUtils.isRegexPattern(pattern)).toBe(expected);
        expect(isRegexPattern(`x${pattern}x`, 1, pattern.length + 1)).toBe(expected);
        expect(parseNetworkRule(pattern).pattern.kind === 'Regex').toBe(expected);
        expect(parseNetworkRule(`${pattern}$script`).pattern.kind === 'Regex').toBe(expected);
    });
});

describe('regexp literal search', () => {
    test.each([
        ['/a/b', 2],
        ['/a[/]b/c', 6],
        [String.raw`/a\/b/c`, 5],
        [String.raw`/a\[/b/c`, 4],
        // The class is not closed, so the first `/` closes the literal.
        ['/a[/b/c', 3],
        ['/abc', -1],
    ])('finds the closing slash of %s at %i', (text, expected) => {
        expect(new RegexLiteralFinder().findClosingSlash(text, 1, text.length)).toBe(expected);
    });

    test('stops at the end of the range', () => {
        expect(new RegexLiteralFinder().findClosingSlash('/ab/', 1, 3)).toBe(-1);
        expect(findUnescapedSlash('ab/', 0, 2)).toBe(-1);
        expect(skipRegexFlags('gig', 0, 2)).toBe(2);
    });

    test.each([
        '/[a,/[b,/c',
        '/[a,/[b,]/x,/d/[e',
        '/a/,/[b]/,/[c/,/d[/]/',
        String.raw`/[a\]/,/[b\/]/,/\[c/[`,
        '/[a]/,/[b]/,/[c/',
    ])('finds the same end with a kept result in %s', (text) => {
        const finder = new RegexLiteralFinder();

        for (let i = 0; i < text.length; i += 1) {
            if (text[i] === '/' && text[i - 1] !== '\\') {
                expect(finder.findClosingSlash(text, i + 1, text.length))
                    .toBe(new RegexLiteralFinder().findClosingSlash(text, i + 1, text.length));
            }
        }
    });

    test('forgets the kept result', () => {
        const finder = new RegexLiteralFinder();

        expect(finder.findClosingSlash('/[ab/', 1, 5)).toBe(4);
        finder.reset();
        expect(finder.findClosingSlash('/[/]/', 1, 5)).toBe(4);
        expect(finder.findClosingSlash('/[/]/', 1, 4)).toBe(2);
    });
});
