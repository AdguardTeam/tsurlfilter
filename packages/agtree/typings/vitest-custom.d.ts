/**
 * @file Custom types for Vitest to extend `expect` function with custom matchers.
 *
 * @see https://vitest.dev/guide/extending-matchers
 */

// eslint-disable-next-line import/no-extraneous-dependencies
import 'vitest';

import { type ErrorExpectation, type Facts } from '../test/cases/_schema';
import { type ToBeConvertedProperly } from '../test/setup/custom-matchers/check-conversion';
import { type ToBeConvertedProperlyNew } from '../test/setup/custom-matchers/check-conversion-new';
import { type ConversionTarget } from '../test/setup/custom-matchers/to-convert-to';

// Note: first argument is passed to `expect`, so we need to remove it
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RemoveFirstArg<T> = T extends (arg0: any, ...args: infer U) => infer R ? (...args: U) => R : never;

declare module 'vitest' {
    // `R`/`T` are required to match Vitest's `Matchers<R, T>` interface for
    // declaration merging, and are otherwise unused by this matcher.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    interface Matchers<R, T> {
        toBeConvertedProperly: RemoveFirstArg<ToBeConvertedProperly>;
        toBeConvertedProperlyNew: RemoveFirstArg<ToBeConvertedProperlyNew>;
        toConvertTo(expected: string[], options: { target: ConversionTarget }): R;
        toHaveFacts(expected: Facts): R;
        toThrowSyntaxError(input: string, expected: ErrorExpectation): R;
    }
}
