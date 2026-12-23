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

test.fails('[library-defect] path-header-scan through list — remove known if this passes', () => {
    expectLinear(shape, ParserEntry.List);
});
