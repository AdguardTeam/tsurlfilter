import { test } from 'vitest';

import { AllocationPath } from '../baseline';

import { expectMixedFamilyAllocation } from './family-workloads';

test('mixed cursor stays within its +5% budget after 10 identical runs', async () => {
    await expectMixedFamilyAllocation(AllocationPath.Cursor);
});
