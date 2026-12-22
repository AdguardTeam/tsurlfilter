import { test } from 'vitest';

import { expectDeterministic, expectLinear, ParserEntry } from './measure-shape';
import { COMPLEXITY_SHAPES, QuadraticMetric } from './shapes';

const SHARD = 1;
const SHARD_COUNT = 4;

for (const shape of COMPLEXITY_SHAPES.filter(
    ({ quadraticMetric }) => quadraticMetric !== QuadraticMetric.Steps,
).filter((_, index) => index % SHARD_COUNT === SHARD)) {
    for (const entry of Object.values(ParserEntry)) {
        test(`${shape.id} operation count through ${entry}`, () => {
            expectDeterministic(shape, entry);
            expectLinear(shape, entry);
        });
    }
}
