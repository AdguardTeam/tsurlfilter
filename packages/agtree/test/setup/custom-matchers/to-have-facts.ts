import { type MatcherState, type SyncExpectationResult } from '@vitest/expect';
import { expect } from 'vitest';

import type { AnyRule } from '../../../src/nodes';
import { fromAst } from '../../cases/_facts';
import type { Facts } from '../../cases/_schema';

/**
 * Compares expected fact keys with an AST.
 *
 * @param this Matcher state.
 * @param received Rule to inspect.
 * @param expected Expected fact subset.
 *
 * @returns Matcher result.
 */
function toHaveFacts(
    this: MatcherState,
    received: AnyRule,
    expected: Facts,
): SyncExpectationResult {
    const actual = fromAst(received);
    const pass = Object.entries(expected).every(([key, value]) => this.equals(actual[key as keyof Facts], value));
    const expectedText = this.utils.printExpected(expected);
    const actualText = this.utils.printReceived(actual);
    return {
        pass,
        message: () => `Expected facts\nExpected: ${expectedText}\nActual: ${actualText}`,
    };
}

expect.extend({ toHaveFacts });
