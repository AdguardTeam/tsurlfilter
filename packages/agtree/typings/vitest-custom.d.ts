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
        /**
         * Checks conversion with the legacy comparison helper.
         */
        toBeConvertedProperly: RemoveFirstArg<ToBeConvertedProperly>;

        /**
         * Checks conversion with the current comparison helper.
         */
        toBeConvertedProperlyNew: RemoveFirstArg<ToBeConvertedProperlyNew>;

        /**
         * Checks conversion to the requested dialect targets.
         */
        toConvertTo(expected: string[], options: {
            /**
             * Conversion target.
             */
            target: ConversionTarget;
        }): R;

        /**
         * Checks a subset of behavior facts.
         */
        toHaveFacts(expected: Facts): R;

        /**
         * Checks a coded syntax error and its source range.
         */
        toThrowSyntaxError(input: string, expected: ErrorExpectation): R;
    }
}
