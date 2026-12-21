import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const parser = require('@typescript-eslint/parser');
const { Linter } = require('eslint');
const jsdoc = require('eslint-plugin-jsdoc');

const config = require('../../../.eslintrc.cjs');

/**
 * Diagnostic fields asserted by the self-test.
 */
interface DiagnosticPosition {
    /**
     * Rule that produced the diagnostic.
     */
    ruleId: string;

    /**
     * One-based source line.
     */
    line: number;
}

/**
 * Lints a source string with the production JSDoc rules.
 *
 * @param source Source text to lint.
 *
 * @returns Rule id and line for every diagnostic.
 */
function lintWithJsdocRules(source: string): DiagnosticPosition[] {
    const linter = new Linter();
    linter.defineParser('@typescript-eslint/parser', parser);
    const rules: Record<string, unknown> = {};
    for (const rule of ['require-jsdoc', 'require-description']) {
        linter.defineRule(`jsdoc/${rule}`, jsdoc.rules[rule]);
        rules[`jsdoc/${rule}`] = config.rules[`jsdoc/${rule}`];
    }
    return linter.verify(source, {
        parser: '@typescript-eslint/parser',
        parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
        rules,
    }).map(({ ruleId, line }: DiagnosticPosition) => ({ ruleId, line }));
}

describe('interface property JSDoc enforcement', () => {
    it('requires property JSDoc and descriptions under the production rules', () => {
        const source = `interface Example {
    undocumented: string;
    /**
     */
    emptyDescription: string;
    /**
     * Documented property.
     */
    documented: string;
}
`;

        expect(lintWithJsdocRules(source)).toEqual([
            { ruleId: 'jsdoc/require-jsdoc', line: 2 },
            { ruleId: 'jsdoc/require-description', line: 3 },
        ]);
    });

    it('does not require JSDoc on inline type literal properties', () => {
        const source = `const value = {} as {
    name: string;
    count: number;
};

const items: Array<{ id: number }> = [];
`;

        expect(lintWithJsdocRules(source)).toEqual([]);
    });
});
