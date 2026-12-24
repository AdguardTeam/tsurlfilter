import { describe, expect, test } from 'vitest';

import { measureNativeSearches } from '../setup/measure-operations';

describe('measureNativeSearches', () => {
    test.each<[name: string, run:() => unknown, count: number]>([
        ['indexOf', () => 'aaab'.indexOf('b'), 3],
        ['indexOf with a start', () => 'aaab'.indexOf('b', 1), 2],
        ['indexOf without a result', () => 'aaaa'.indexOf('b', 1), 3],
        ['lastIndexOf', () => 'baaa'.lastIndexOf('b'), 4],
        ['includes', () => 'aaab'.includes('b'), 3],
        ['includes with a start', () => 'aaab'.includes('b', 1), 2],
        ['includes without a result', () => 'aaaa'.includes('b', 1), 3],
        ['includes of a typed array', () => new Uint8Array([0, 0, 1]).includes(1), 2],
    ])('counts the items that %s reads', (_, run, count) => {
        const expected = run();
        let result: unknown;

        expect(measureNativeSearches(() => { result = run(); })).toBe(count);
        expect(result).toBe(expected);
    });
});
