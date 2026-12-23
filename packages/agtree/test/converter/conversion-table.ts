/**
 * @file Row types and the error check shared by the converter tables.
 */
import { expect } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { RuleConversionError } from '../../src/errors/rule-conversion-error';
import { type AnyRule } from '../../src/nodes';

/**
 * Parser options that a row can depend on.
 */
interface ConversionParserOptions {
    /**
     * Whether HTML filtering rule bodies are parsed before the conversion.
     */
    parseHtmlFilteringRuleBodies?: boolean;
}

/**
 * Successful conversion.
 */
export interface ConversionRow {
    /**
     * Rule to convert.
     */
    actual: string;

    /**
     * Generated text of every converted rule.
     */
    expected: string[];

    /**
     * Expected `isConverted` flag. Defaults to `true`.
     */
    shouldConvert?: boolean;
}

/**
 * Rejected rule.
 */
export interface ConversionErrorRow {
    /**
     * Rule to convert.
     */
    actual: string;

    /**
     * Complete error message.
     */
    error: string;

    /**
     * Expected error class. Defaults to `RuleConversionError`.
     */
    errorClass?: new (...args: never[]) => Error;
}

const parser = new RuleParserPipeline();

/**
 * Checks that parsing or converting a rule fails with the expected error.
 *
 * @param row Rejected rule and its expected error.
 * @param convert Conversion method under test.
 * @param options Parser options.
 */
export function expectConversionError<T extends AnyRule>(
    row: ConversionErrorRow,
    convert: (rule: T) => unknown,
    options: ConversionParserOptions = {},
): void {
    let error: unknown;

    try {
        convert(parser.parse(row.actual, options) as unknown as T);
    } catch (caught: unknown) {
        error = caught;
    }

    expect(error).toBeInstanceOf(row.errorClass ?? RuleConversionError);
    expect((error as Error).message).toBe(row.error);
}
