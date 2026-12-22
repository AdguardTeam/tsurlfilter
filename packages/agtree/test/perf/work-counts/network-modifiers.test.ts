import { test } from 'vitest';

import { PerformanceFamily } from '../datasets';

import { expectFamilyWorkCount } from './measure-work-count';

test('network-modifiers stays within its +2% budget after 10 identical runs', () => {
    expectFamilyWorkCount(PerformanceFamily.NetworkModifiers);
});
