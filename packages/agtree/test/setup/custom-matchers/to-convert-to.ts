import { type MatcherState, type SyncExpectationResult } from '@vitest/expect';
import { expect } from 'vitest';

import { RuleConverter } from '../../../src/converter';
import type { NodeConversionResult } from '../../../src/converter/base-interfaces/conversion-result';
import { RuleGenerator } from '../../../src/generator';
import type { AnyRule } from '../../../src/nodes';

/**
 * Conversion targets supported by the current converter.
 */
export type ConversionTarget = 'adg' | 'ubo' | 'abp';

/**
 * Converts and compares generated rules.
 *
 * @param this Matcher state.
 * @param received Rule to convert.
 * @param expected Expected generated rules.
 * @param options Conversion options.
 * @param options.target Target syntax.
 *
 * @returns Matcher result.
 */
function toConvertTo(
    this: MatcherState,
    received: AnyRule,
    expected: string[],
    options: {
        /**
         * Conversion target.
         */
        target: ConversionTarget;
    },
): SyncExpectationResult {
    let conversion: NodeConversionResult<AnyRule>;
    if (options.target === 'adg') {
        conversion = RuleConverter.convertToAdg(received);
    } else if (options.target === 'ubo') {
        conversion = RuleConverter.convertToUbo(received);
    } else {
        conversion = RuleConverter.convertToAbp(received) as NodeConversionResult<AnyRule>;
    }
    const actual = conversion.result.map((rule) => RuleGenerator.generate(rule));
    const expectedText = this.utils.printExpected(expected);
    const actualText = this.utils.printReceived(actual);
    return {
        pass: this.equals(actual, expected),
        message: () => `Expected conversion to ${options.target}\nExpected: ${expectedText}\nActual: ${actualText}`,
    };
}

expect.extend({ toConvertTo });
