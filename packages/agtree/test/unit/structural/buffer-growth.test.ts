import { describe, expect, test } from 'vitest';

import { growInt32, growUint32, growUint8 } from '../../../src/shared/buffer-growth';

describe('buffer resizing', () => {
    test('growUint8() keeps the prefix and fills the rest with zeros', () => {
        expect(growUint8(new Uint8Array([1, 2, 3]), 6)).toEqual(new Uint8Array([1, 2, 3, 0, 0, 0]));
    });

    test('growUint8() accepts the current length', () => {
        expect(growUint8(new Uint8Array([7, 8, 9]), 3)).toEqual(new Uint8Array([7, 8, 9]));
    });

    test('growUint32() keeps the prefix and fills the rest with zeros', () => {
        expect(growUint32(new Uint32Array([10, 20, 30]), 5)).toEqual(new Uint32Array([10, 20, 30, 0, 0]));
    });

    test('growInt32() truncates the tail for a shorter length', () => {
        expect(growInt32(new Int32Array([1, 2, 3, 4, 5]), 2)).toEqual(new Int32Array([1, 2]));
    });
});
