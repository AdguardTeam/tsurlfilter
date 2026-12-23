import { runInNewContext } from 'node:vm';

import { parseAst } from 'rollup/parseAst';
import { describe, expect, test } from 'vitest';

import { instrumentStepCounter, stepCounterPlugin } from '../setup/step-counter-plugin';

describe('step-counter plugin', () => {
    test('counts loop iterations and function entries', () => {
        const source = [
            'function sum(n) { let total = 0; for (let i = 0; i < n; i++) total += i; return total; }',
            'const twice = (value) => value * 2;',
            'globalThis.result = twice(sum(3));',
        ].join('\n');
        const instrumented = instrumentStepCounter(source, parseAst);
        const result = runInNewContext(`
            ${instrumented}
            globalThis.__agtreeOps.n = 0;
            globalThis.result = twice(sum(3));
            globalThis.__agtreeOps.n;
        `);
        expect(result).toBe(5);
    });

    test('instruments only package source modules', () => {
        const plugin = stepCounterPlugin();
        const { transform } = plugin;
        expect(typeof transform).toBe('function');
        if (typeof transform !== 'function') {
            return;
        }
        const source = 'export const identity = (value) => value;';
        const context = { parse: parseAst };
        const sourceId = `${process.cwd()}/src/tokenizer/tokenizer.ts`;
        const testId = `${process.cwd()}/test/complexity/complexity.test.ts`;
        const sourceResult = transform.call(context as never, source, sourceId);
        const testResult = transform.call(context as never, source, testId);
        expect(sourceResult).toMatchObject({ code: expect.stringContaining('__agtreeOps.n++') });
        expect(testResult).toBeNull();
    });
});
