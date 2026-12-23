import { describe, expect, it } from 'vitest';

import { BoundedNdjsonReader } from '../../scripts/shared/ndjson';

/**
 * Reads a stream split into chunks of a fixed size.
 *
 * @param stream Complete stream text.
 * @param chunkSize Bytes in one chunk.
 *
 * @returns Completed lines.
 */
const read = (stream: string, chunkSize: number): string[] => {
    const reader = new BoundedNdjsonReader(8, 32);
    const source = Buffer.from(stream);
    const lines: string[] = [];
    for (let offset = 0; offset < source.length; offset += chunkSize) {
        lines.push(...reader.push(source.subarray(offset, offset + chunkSize)));
    }
    return [...lines, ...reader.finish()];
};

describe('BoundedNdjsonReader', () => {
    it.each([1, 7, 64])('reports the line limit crossed first with %i-byte chunks', (chunkSize) => {
        expect(() => read(`${'x'.repeat(16)}\n${'{}\n'.repeat(16)}`, chunkSize)).toThrow(/line byte limit/);
    });

    it.each([1, 7, 64])('reports the total limit crossed first with %i-byte chunks', (chunkSize) => {
        expect(() => read(`${'{}\n'.repeat(16)}${'x'.repeat(16)}\n`, chunkSize)).toThrow(/total byte limit/);
    });

    it.each([1, 7, 64])('returns every line within the limits with %i-byte chunks', (chunkSize) => {
        expect(read('{}\r\n[1]\nlast', chunkSize)).toEqual(['{}', '[1]', 'last']);
    });

    it('accepts a stream of exactly the total limit', () => {
        expect(read('1234567\n'.repeat(4), 64)).toHaveLength(4);
    });
});
