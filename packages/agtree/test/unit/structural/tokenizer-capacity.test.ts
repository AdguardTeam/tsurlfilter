import { describe, expect, test } from 'vitest';

import { Tokenizer } from '../../../src/tokenizer/tokenizer';

describe('tokenizer capacity', () => {
    test('stops at the capacity and leaves the rest of the source', () => {
        const source = 'a b c d e f g';
        const tokenizer = new Tokenizer(5);
        tokenizer.setSource(source);

        expect(tokenizer.tokenCount).toBe(5);
        expect(tokenizer.offset).toBe(5);
        expect(tokenizer.offset).toBeLessThan(source.length);
    });

    test('consumes a source that fits', () => {
        const source = 'a b c';
        const tokenizer = new Tokenizer(100);
        tokenizer.setSource(source);

        expect(tokenizer.tokenCount).toBe(5);
        expect(tokenizer.offset).toBe(source.length);
    });

    test.each([
        ['a source that fits', 'a'.repeat(100), 1, 100],
        ['a source that does not fit', 'a b c d e f g', 10, 10],
    ])('gives the same result when it runs again on %s', (_, source, tokenCount, offset) => {
        const tokenizer = new Tokenizer(10);
        tokenizer.setSource(source);
        expect([tokenizer.tokenCount, tokenizer.offset]).toEqual([tokenCount, offset]);

        tokenizer.offset = 0;
        tokenizer.tokenize();
        expect([tokenizer.tokenCount, tokenizer.offset]).toEqual([tokenCount, offset]);
    });
});

describe('tokenizer growth', () => {
    test('growCapacity() lets the next run from the start consume the whole source', () => {
        const source = 'a,b,c,d,e';
        const tokenizer = new Tokenizer(4);
        tokenizer.setSource(source);
        expect(tokenizer.tokenCount).toBe(4);
        expect(tokenizer.offset).toBeLessThan(source.length);
        const types = Array.from(tokenizer.types);
        const ends = Array.from(tokenizer.ends);

        tokenizer.growCapacity(16);
        expect(tokenizer.types).toHaveLength(16);
        expect(tokenizer.ends).toHaveLength(16);
        // The tokens read before the growth are kept.
        expect(Array.from(tokenizer.types.slice(0, 4))).toEqual(types);
        expect(Array.from(tokenizer.ends.slice(0, 4))).toEqual(ends);

        tokenizer.offset = 0;
        tokenizer.tokenize();
        expect(tokenizer.offset).toBe(source.length);
        expect(tokenizer.tokenCount).toBe(9);
    });

    test('reset() restores the constructor capacity after growth', () => {
        const tokenizer = new Tokenizer(8);
        tokenizer.growCapacity(64);
        expect(tokenizer.types).toHaveLength(64);
        expect(tokenizer.ends).toHaveLength(64);

        tokenizer.reset();
        expect(tokenizer.types).toHaveLength(8);
        expect(tokenizer.ends).toHaveLength(8);
        expect(tokenizer.tokenCount).toBe(0);
        expect(tokenizer.offset).toBe(0);
    });
});
