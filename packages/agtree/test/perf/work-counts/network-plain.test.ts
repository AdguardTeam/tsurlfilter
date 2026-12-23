import { test } from 'vitest';

import { PerformanceFamily } from '../datasets';

import { expectFamilyWorkCount } from './measure-work-count';

test('network-plain stays within its +2% budget after 10 identical runs', () => {
    expectFamilyWorkCount(PerformanceFamily.NetworkPlain);
});
