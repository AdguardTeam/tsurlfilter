import { describe, expect, it } from 'vitest';

import { findCssCommentEnd, isCssCommentClosed } from '../../src/tokenizer/css-comment';

describe('CSS comments', () => {
    it.each<[string, number, number, boolean]>([
        ['/**/', 4, 4, true],
        ['/* a */b', 8, 7, true],
        ['/*/', 3, 3, false],
        ['/*/ */', 6, 6, true],
        ['/**', 3, 3, false],
        ['/* a', 4, 4, false],
        ['/* a */', 6, 6, false],
        ['/**/', 2, 2, false],
        ['/**/', 3, 3, false],
        [String.raw`/*\*/a`, 6, 5, true],
    ])('finds the end of %s in %d characters', (text, end, expected, isClosed) => {
        expect(findCssCommentEnd(text, 0, end)).toBe(expected);
        expect(isCssCommentClosed(text, 0, expected)).toBe(isClosed);
    });

    it.each<[string, number]>([
        ['/a*/', 4],
        ['a*', 2],
        ['/', 1],
        ['/*', 1],
        ['', 0],
    ])('finds no comment in %j with the end %d', (text, end) => {
        expect(findCssCommentEnd(text, 0, end)).toBe(0);
    });
});
