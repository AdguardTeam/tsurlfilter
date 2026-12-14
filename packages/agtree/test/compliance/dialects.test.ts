import { describe, expect } from 'vitest';

import { allCases } from '../cases';
import { fromAst } from '../cases/_facts';
import { ComplianceLayer } from '../cases/_schema';
import { caseConfigurations, registerComplianceTest } from '../helpers/compliance';
import { parseAst } from '../helpers/parse';

describe('dialect compliance', () => {
    for (const testCase of allCases) {
        for (const configuration of caseConfigurations()) {
            registerComplianceTest({
                testCase,
                layer: ComplianceLayer.Dialects,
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
                    context.actual = fromAst(ast);
                    expect(ast).toHaveFacts(context.expected.facts!);
                },
            });
        }
    }
});
