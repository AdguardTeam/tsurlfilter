import { describe, expect } from 'vitest';

import { allCases } from '../cases';
import { fromAst } from '../cases/_facts';
import { ComplianceLayer } from '../cases/_schema';
import { caseConfigurations, registerComplianceTest } from '../helpers/compliance';
import { parseList } from '../helpers/parse';

describe('list compliance', () => {
    for (const testCase of allCases) {
        for (const configuration of caseConfigurations()) {
            for (const nested of [false, true]) {
                describe(nested ? 'inside a list' : 'alone', () => {
                    registerComplianceTest({
                        testCase,
                        layer: ComplianceLayer.List,
                        configuration,
                        run: (context) => {
                            const prefix = nested ? '! header\n' : '';
                            const suffix = nested ? '\n! footer' : '';
                            const input = `${prefix}${testCase.input}${suffix}`;
                            if (nested && context.expectedRange) {
                                context.expectedRange.start += prefix.length;
                                context.expectedRange.end += prefix.length;
                            }
                            if (context.expected.error) {
                                expect(() => parseList(input, testCase.options, false, configuration))
                                    .toThrowSyntaxError(input, context.expected.error);
                                return;
                            }
                            const list = parseList(input, testCase.options, false, configuration);
                            const ast = list.children[nested ? 1 : 0];
                            context.actual = fromAst(ast);
                            expect(ast).toHaveFacts(context.expected.facts!);
                        },
                    });
                });
            }
        }
    }
});
