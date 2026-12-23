import { type SyncExpectationResult } from '@vitest/expect';
import { expect } from 'vitest';

import type { ErrorExpectation } from '../../cases/_schema';
import { rangeForSubstring, type SourceRange } from '../../helpers/ranges';

/**
 * Unknown error fields inspected by the matcher.
 */
interface ErrorShape {
    /**
     * Potential syntax error code.
     */
    code?: unknown;

    /**
     * Potential inclusive error offset.
     */
    start?: unknown;

    /**
     * Potential exclusive error offset.
     */
    end?: unknown;

    /**
     * Potential human-readable error message.
     */
    message?: unknown;
}

/**
 * Reads a printable source range from an unknown error.
 *
 * @param error Thrown value.
 * @param input Source text.
 *
 * @returns Actual source range, if present.
 */
function actualRange(error: ErrorShape, input: string): SourceRange | undefined {
    if (typeof error.start !== 'number' || typeof error.end !== 'number') {
        return undefined;
    }
    if (error.start < 0 || error.end < error.start || error.end > input.length) {
        return undefined;
    }
    return {
        start: error.start,
        end: error.end,
        text: input.slice(error.start, error.end),
    };
}

/**
 * Checks a coded syntax error and its exact source range.
 *
 * @param received Function expected to throw.
 * @param input Source text passed to the function.
 * @param expected Expected code and substring.
 *
 * @returns Matcher result.
 */
function toThrowSyntaxError(
    received: () => unknown,
    input: string,
    expected: ErrorExpectation,
): SyncExpectationResult {
    const expectedRange = rangeForSubstring(input, expected.at, expected.occurrence ?? 1);
    let thrown: unknown;
    try {
        received();
    } catch (error: unknown) {
        thrown = error;
    }
    const error = (thrown ?? {}) as ErrorShape;
    const range = actualRange(error, input);
    const pass = Boolean(thrown)
        && error.code === expected.code
        && range?.start === expectedRange.start
        && range.end === expectedRange.end;
    const expectedOffsets = `${expectedRange.start}..${expectedRange.end}`;
    const expectedText = `${expected.code} at expected range: ${expectedOffsets} ${JSON.stringify(expectedRange.text)}`;
    const actualText = range
        ? `${String(error.code)} at actual range: ${range.start}..${range.end} ${JSON.stringify(range.text)}`
        : `${String(error.code)} without a valid range`;
    return {
        pass,
        message: () => [
            `Expected syntax error: ${expectedText}`,
            `Actual syntax error: ${actualText}`,
            `Message: ${String(error.message)}`,
        ].join('\n'),
    };
}

expect.extend({ toThrowSyntaxError });
