import { test } from 'vitest';

import { expectDeterministic, expectLinear, getParserEntries } from './measure-shape';
import { COMPLEXITY_SHAPES, QuadraticMetric } from './shapes';

/**
 * Number of `linear-*.test.ts` files. The shapes are split between them, so
 * that Vitest can measure them in parallel.
 */
const SHARD_COUNT = 4;

/**
 * Registers the linearity tests of one shard.
 *
 * @param shard Zero-based shard index.
 */
export function testLinearShapes(shard: number): void {
    const shapes = COMPLEXITY_SHAPES
        .filter(({ quadraticMetric }) => quadraticMetric !== QuadraticMetric.Steps)
        .filter((_, index) => index % SHARD_COUNT === shard);
    for (const shape of shapes) {
        for (const entry of getParserEntries(shape)) {
            test(`${shape.id} operation count through ${entry}`, () => {
                expectDeterministic(shape, entry);
                expectLinear(shape, entry);
            });
        }
    }
}
