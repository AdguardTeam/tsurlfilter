import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const { ESLint } = createRequire(import.meta.url)('eslint');
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('test-only import boundary', () => {
    it('rejects src imports of the testing entry', async () => {
        const eslint = new ESLint({ cwd: packageRoot });
        const [result] = await eslint.lintText(
            "import { poison } from '../testing';\n\npoison(new Int32Array(1));\n",
            { filePath: path.join(packageRoot, 'src/parser/rule.ts') },
        );

        expect(result.messages).toEqual(expect.arrayContaining([
            expect.objectContaining({ ruleId: 'no-restricted-imports' }),
        ]));
    });
});
