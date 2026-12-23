import { test } from 'vitest';

import {
    expectDeterministic,
    expectLinear,
    ParserEntry,
    requireComplexityShape,
} from './measure-shape';

const shape = requireComplexityShape('path-header-scan');

test('path-header-scan has 10 identical counts through rule', () => {
    expectDeterministic(shape, ParserEntry.Rule);
});

test('path-header-scan is linear through rule', () => {
    expectLinear(shape, ParserEntry.Rule);
});
