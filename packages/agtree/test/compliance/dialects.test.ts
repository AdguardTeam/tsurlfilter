import { describe, expect, it } from 'vitest';

import { allCases } from '../cases';
import { DialectConfiguration } from '../cases/_schema';
import { caseConfigurations, expectationFor } from '../helpers/compliance';

describe('dialect override contract', () => {
    for (const testCase of allCases) {
        it(`[${testCase.id}] declares only overrides that differ from the default`, () => {
            const base = JSON.stringify(expectationFor(testCase, DialectConfiguration.Default));
            const declared = new Set(Object.keys(testCase.dialects ?? {}));

            for (const configuration of caseConfigurations()) {
                if (configuration === DialectConfiguration.Default) {
                    continue;
                }
                const resolved = JSON.stringify(expectationFor(testCase, configuration));
                if (declared.has(configuration)) {
                    expect(resolved, `${testCase.id} declares a redundant ${configuration} override`).not.toBe(base);
                } else {
                    expect(resolved, `${testCase.id} does not inherit the default for ${configuration}`).toBe(base);
                }
            }
        });
    }
});
