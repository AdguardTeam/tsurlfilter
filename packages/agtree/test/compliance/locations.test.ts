import { describe, expect } from 'vitest';

import { allCases } from '../cases';
import { fromAst } from '../cases/_facts';
import { ComplianceLayer } from '../cases/_schema';
import { caseConfigurations, registerComplianceTest } from '../helpers/compliance';
import { parseAst } from '../helpers/parse';
import { nodeForFactPath, rangeForSubstring } from '../helpers/ranges';

describe('location compliance', () => {
    for (const testCase of allCases) {
        for (const configuration of caseConfigurations()) {
            registerComplianceTest({
                testCase,
                layer: ComplianceLayer.Locations,
                configuration,
                run: (context) => {
                    const options = { ...testCase.options, locations: true };
                    if (context.expected.error) {
                        expect(() => parseAst(testCase.input, options, configuration)).toThrowSyntaxError(
                            testCase.input,
                            context.expected.error,
                        );
                        return;
                    }
                    const located = parseAst(testCase.input, options, configuration);
                    const unlocated = parseAst(testCase.input, testCase.options, configuration);
                    context.actual = fromAst(located);
                    expect(fromAst(located)).toEqual(fromAst(unlocated));
                    expect(located).toMatchObject({
                        // A byte order mark is not part of the line
                        start: testCase.input.startsWith('\uFEFF') ? 1 : 0,
                        end: testCase.input.length,
                    });
                    expect(unlocated).not.toHaveProperty('start');
                    expect(unlocated).not.toHaveProperty('end');
                    for (const [path, [substring, occurrence]] of Object.entries(context.expected.loc ?? {})) {
                        const node = nodeForFactPath(located, path);
                        const expectedRange = rangeForSubstring(testCase.input, substring, occurrence);
                        context.expectedRange = expectedRange;
                        context.actualRange = {
                            start: node.start ?? -1,
                            end: node.end ?? -1,
                            text: testCase.input.slice(node.start ?? 0, node.end ?? 0),
                        };
                        expect({ start: node.start, end: node.end }).toEqual({
                            start: expectedRange.start,
                            end: expectedRange.end,
                        });
                    }
                },
            });
        }
    }
});
