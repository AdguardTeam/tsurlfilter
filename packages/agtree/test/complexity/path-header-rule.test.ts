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

test.fails('[AG-63802] path-header-scan through rule — remove known if this passes', () => {
    expectLinear(shape, ParserEntry.Rule);
});
