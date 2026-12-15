import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { Linter } = require('eslint');

const config = require('../../../.eslintrc.cjs');

describe('test-only import boundary', () => {
    it('rejects src imports of the testing entry', () => {
        const override = config.overrides.find((entry: {
            /**
             * The files value.
             */
            files: string[];
        }) => (
            entry.files.includes('src/**/*.ts')
        ));
        const messages = new Linter().verify(
            "import { poison } from '../testing';\n\npoison(new Int32Array(1));\n",
            {
                parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
                rules: override.rules,
            },
        );

        expect(messages).toEqual(expect.arrayContaining([
            expect.objectContaining({ ruleId: 'no-restricted-imports' }),
        ]));
    });
});
