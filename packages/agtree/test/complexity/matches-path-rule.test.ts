import { test } from 'vitest';

import {
    expectDeterministic,
    expectLinear,
    ParserEntry,
    requireComplexityShape,
} from './measure-shape';

const shape = requireComplexityShape('matches-path-class-scan');

test('matches-path-class-scan has 10 identical counts through rule', () => {
    expectDeterministic(shape, ParserEntry.Rule);
});

test.fails('[AG-63802] matches-path-class-scan through rule — remove known if this passes', () => {
    expectLinear(shape, ParserEntry.Rule);
});
