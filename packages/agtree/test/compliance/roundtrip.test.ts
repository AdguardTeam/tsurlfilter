import { describe, expect } from 'vitest';

import { RoundTripMode } from '../../scripts/doc-example-types';
import { allCases } from '../cases';
import { ComplianceLayer } from '../cases/_schema';
import { caseConfigurations, registerComplianceTest } from '../helpers/compliance';
import { generateRule, parseAst } from '../helpers/parse';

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
                    if (context.expected.roundTrip === RoundTripMode.Exact) {
                        expect(generated).toBe(testCase.input);
                    } else if (context.expected.roundTripOutput !== undefined) {
                        expect(generated).toBe(context.expected.roundTripOutput);
                    } else {
                        expect(generated).toBeTypeOf('string');
                    }
                },
            });
        }
    }
});
