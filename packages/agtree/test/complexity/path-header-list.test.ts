import { test } from 'vitest';

import {
    expectDeterministic,
    expectLinear,
    ParserEntry,
    requireComplexityShape,
} from './measure-shape';

const shape = requireComplexityShape('path-header-scan');

test('path-header-scan has 10 identical counts through list', () => {
    expectDeterministic(shape, ParserEntry.List);
});

test('path-header-scan is linear through list', () => {
    expectLinear(shape, ParserEntry.List);
});
