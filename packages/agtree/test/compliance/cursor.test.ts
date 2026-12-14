import { describe, expect } from 'vitest';

import { allCases } from '../cases';
import { fromCursor } from '../cases/_facts';
import { ComplianceLayer } from '../cases/_schema';
import { caseConfigurations, registerComplianceTest } from '../helpers/compliance';
import { parseCursor } from '../helpers/parse';

describe('cursor compliance', () => {
    for (const testCase of allCases) {
        for (const configuration of caseConfigurations()) {
            registerComplianceTest({
                testCase,
                layer: ComplianceLayer.Cursor,
                configuration,
                run: (context) => {
                    if (context.expected.error) {
                        expect(() => parseCursor(testCase.input, testCase.options, configuration)).toThrowSyntaxError(
                            testCase.input,
                            context.expected.error,
                        );
                        return;
                    }
                    const cursor = parseCursor(testCase.input, testCase.options, configuration);
                    const facts = fromCursor(cursor);
                    context.actual = facts;
                    expect(facts).toMatchObject(context.expected.facts!);
                },
            });
        }
    }
});
