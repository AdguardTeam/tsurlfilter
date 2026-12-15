import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import config from '../../../vitest.config';

/**
 * Vitest project fields asserted by the architecture tests.
 */
interface ProjectConfig {
    /**
     * Project name.
     */
    name?: string;

    /**
     * Test inclusion globs.
     */
    include?: string[];

    /**
     * Test exclusion globs.
     */
    exclude?: string[];

    /**
     * Test setup module paths.
     */
    setupFiles?: string[];

    /**
     * Vitest worker pool.
     */
    pool?: string;

    /**
     * Whether files may run in parallel.
     */
    fileParallelism?: boolean;

    /**
     * Maximum worker count.
     */
    maxWorkers?: number;

    /**
     * Node arguments passed to workers.
     */
    execArgv?: string[];
}

describe('Vitest projects and Stage A commands', () => {
    it('configures default, serial and complexity projects', () => {
        const projects = config.test?.projects as Array<{
            /**
             * The test value.
             */
            test: ProjectConfig;
        }>;
        expect(projects.map((project) => project.test.name)).toEqual(['default', 'serial', 'complexity']);

        const [defaultProject, serialProject] = projects;
        expect(defaultProject.test.exclude).toEqual(expect.arrayContaining([
            'test/memory/**',
            'test/resources/selector-complexity.test.ts',
            'test/filter-list/pipeline.test.ts',
            'test/complexity/**',
        ]));
        expect(serialProject.test.include).toEqual(expect.arrayContaining([
            'test/memory/**/*.test.ts',
            'test/resources/selector-complexity.test.ts',
            'test/filter-list/pipeline.test.ts',
        ]));
        expect(serialProject.test.pool).toBe('forks');
        expect(serialProject.test.fileParallelism).toBe(false);
        expect(serialProject.test.maxWorkers).toBe(1);
        expect(serialProject.test.execArgv).toEqual(['--expose-gc']);
    });

    it('uses Istanbul only on the default project', () => {
        expect(config.test?.coverage).toMatchObject({
            provider: 'istanbul',
            include: ['src/**/*.ts'],
            exclude: ['src/**/*.d.ts', 'src/testing/**'],
            reporter: ['text-summary', 'json-summary', 'json', 'html'],
            reportOnFailure: true,
        });
        expect(config.test?.coverage).not.toHaveProperty('thresholds');
    });

    it('declares only the Stage A test commands', () => {
        const packageJson = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
        const { scripts } = packageJson;

        expect(scripts.test).toContain('vitest run');
        expect(scripts['test:unit']).toContain('test/unit');
        expect(scripts['test:unit']).toContain('test/api');
        expect(scripts['test:integration']).toContain('test/compliance');
        expect(scripts['test:integration']).toContain('test/equivalence');
        expect(scripts['test:e2e']).toContain('test/e2e');
        expect(scripts['test:regression']).toContain('\\[regression\\]');
        expect(scripts['test:coverage']).toContain('--project default');
        expect(scripts.coverage).toBeUndefined();
        for (const laterCommand of [
            'test:corpus',
            'test:fuzz',
            'test:package',
            'test:browser-smoke',
            'docs:drift',
        ]) {
            expect(scripts[laterCommand]).toBeUndefined();
        }
    });

    it('pins Istanbul and removes V8 coverage from agtree', () => {
        const packageJson = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
        const workspace = readFileSync(new URL('../../../../../pnpm-workspace.yaml', import.meta.url), 'utf8');

        expect(packageJson.devDependencies['@vitest/coverage-istanbul']).toBe('catalog:');
        expect(packageJson.devDependencies['@vitest/coverage-v8']).toBeUndefined();
        expect(workspace).toMatch(/'@vitest\/coverage-istanbul': 5\.0\.0/);
    });
});
