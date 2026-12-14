import { describe, expect } from 'vitest';

import { allCases } from '../cases';
import { ComplianceLayer } from '../cases/_schema';
import { caseConfigurations, registerComplianceTest } from '../helpers/compliance';
import { generateRule, parseAst } from '../helpers/parse';

/**
 * Normalizes insignificant whitespace for whitespace round trips.
 *
 * @param input Text to normalize.
 *
 * @returns Normalized text.
 */
function normalizeWhitespace(input: string): string {
    return input.replace(/\s+/g, ' ').trim();
}

describe('round-trip compliance', () => {
    for (const testCase of allCases) {
        for (const configuration of caseConfigurations()) {
            registerComplianceTest({
                testCase,
                layer: ComplianceLayer.RoundTrip,
                configuration,
                run: (context) => {
                    if (context.expected.error) {
                        expect(() => parseAst(testCase.input, testCase.options, configuration)).toThrowSyntaxError(
                            testCase.input,
                            context.expected.error,
                        );
                        return;
                    }
                    const ast = parseAst(testCase.input, testCase.options, configuration);
                    const generated = generateRule(ast);
                    context.actual = generated;
                    if (context.expected.roundTrip === 'exact') {
                        expect(generated).toBe(testCase.input);
                    } else if (context.expected.roundTrip === 'whitespace') {
                        expect(normalizeWhitespace(generated)).toBe(normalizeWhitespace(testCase.input));
                    } else {
                        expect(generated).toBeTypeOf('string');
                    }
                },
            });
        }
    }
});
