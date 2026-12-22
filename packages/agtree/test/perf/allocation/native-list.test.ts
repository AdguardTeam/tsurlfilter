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
    measurements = await measureNativeAllocation(NativeEntry.List);
});

test('native list allocation samples are identical in 10 runs', () => {
    expectNativeStable(NativeEntry.List, measurements);
});

test.fails('[library-defect] scriptlet-escaped-quotes allocation through list — remove known if this passes', () => {
    expectNativeLinear(NativeEntry.List, measurements);
});
