import { test } from 'vitest';

import {
    expectDeterministic,
    expectLinear,
    ParserEntry,
    requireComplexityShape,
} from './measure-shape';

const shape = requireComplexityShape('matches-path-class-scan');

test('matches-path-class-scan has 10 identical counts through list', () => {
    expectDeterministic(shape, ParserEntry.List);
});

test('matches-path-class-scan is linear through list', () => {
    expectLinear(shape, ParserEntry.List);
});
