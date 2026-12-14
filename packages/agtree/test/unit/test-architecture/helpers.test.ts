import { describe, expect, it } from 'vitest';

import { findOccurrence, rangeForSubstring } from '../../helpers/ranges';

describe('range helpers', () => {
    it('finds positive and negative one-based occurrences', () => {
        expect(findOccurrence('a.b.a', 'a', 1)).toBe(0);
        expect(findOccurrence('a.b.a', 'a', 2)).toBe(4);
        expect(findOccurrence('a.b.a', 'a', -1)).toBe(4);
        expect(findOccurrence('a.b.a', 'a', -2)).toBe(0);
    });

    it('rejects zero, missing and out-of-range occurrences', () => {
        expect(() => findOccurrence('a', 'a', 0)).toThrow(/non-zero/i);
        expect(() => findOccurrence('a', 'x', 1)).toThrow(/not found/i);
        expect(() => findOccurrence('a', 'a', 2)).toThrow(/not found/i);
    });

    it('returns a source range and its exact substring', () => {
        expect(rangeForSubstring('||example.com^', 'example.com', 1)).toEqual({
            start: 2,
            end: 13,
            text: 'example.com',
        });
    });
});
