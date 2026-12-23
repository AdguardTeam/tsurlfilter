import { describe, expect, test } from 'vitest';

import type { NetworkRule } from '../../src/nodes';
import {
    findRegexClosingSlash,
    findUnescapedSlash,
    isInCharacterClass,
    isRegexPattern,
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
        expect(findRegexClosingSlash(text, 1, text.length)).toBe(expected);
    });

    test('stops at the end of the range', () => {
        expect(findRegexClosingSlash('/ab/', 1, 3)).toBe(-1);
        expect(findUnescapedSlash('ab/', 0, 2)).toBe(-1);
        expect(skipRegexFlags('gig', 0, 2)).toBe(2);
    });

    test('knows whether an offset is in a character class', () => {
        expect(isInCharacterClass('a[/]b', 0, 2)).toBe(true);
        expect(isInCharacterClass('a[/]b', 0, 4)).toBe(false);
        expect(isInCharacterClass(String.raw`a\[/`, 0, 3)).toBe(false);
    });
});
