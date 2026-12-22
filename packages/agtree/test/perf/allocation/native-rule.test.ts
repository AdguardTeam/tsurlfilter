import { beforeAll, test } from 'vitest';

import type { AllocationMeasurement } from '../measure-allocation';

import {
    expectNativeLinear,
    expectNativeStable,
    measureNativeAllocation,
    NativeEntry,
} from './native-workloads';

let measurements: AllocationMeasurement[];

beforeAll(async () => {
    measurements = await measureNativeAllocation(NativeEntry.Rule);
});

test('native rule allocation samples are identical in 10 runs', () => {
    expectNativeStable(NativeEntry.Rule, measurements);
});

test.fails('[library-defect] scriptlet-escaped-quotes allocation through rule — remove known if this passes', () => {
    expectNativeLinear(NativeEntry.Rule, measurements);
});
