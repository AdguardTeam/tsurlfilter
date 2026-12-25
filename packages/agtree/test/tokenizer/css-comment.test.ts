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
        ['/* a/', 5, 5, false],
        ['/***', 4, 4, false],
        ['/* a */', 6, 6, false],
        ['/**/', 2, 2, false],
        ['/**/', 3, 3, false],
        [String.raw`/*\*/a`, 6, 5, true],
    ])('finds the end of %s in %d characters', (text, end, expected, isClosed) => {
        expect(findCssCommentEnd(text, 0, end)).toBe(expected);
        expect(isCssCommentClosed(text, 0, expected)).toBe(isClosed);
    });

    it('finds the end of a comment inside a text', () => {
        expect(findCssCommentEnd('a /**/ b', 2, 8)).toBe(6);
        expect(isCssCommentClosed('a /**/ b', 2, 6)).toBe(true);
        expect(isCssCommentClosed('a /*/', 2, 5)).toBe(false);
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
