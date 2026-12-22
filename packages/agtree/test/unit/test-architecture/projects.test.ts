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

    /**
     * Test timeout in milliseconds.
     */
    testTimeout?: number;

    /**
     * Hook timeout in milliseconds.
     */
    hookTimeout?: number;
}

describe('Vitest projects and test commands', () => {
    it('configures independent default, serial, complexity and allocation projects', () => {
        const projects = config.test?.projects as Array<{
            /**
             * The test value.
             */
            test: ProjectConfig;
        }>;
        expect(projects.map((project) => project.test.name)).toEqual([
            'default',
            'serial',
            'complexity',
            'allocation',
        ]);

        const [defaultProject, serialProject, complexityProject, allocationProject] = projects;
        expect(defaultProject.test.maxWorkers).toBe(8);
        expect(defaultProject.test.exclude).toEqual(expect.arrayContaining([
            'test/memory/**',
            'test/resources/selector-complexity.test.ts',
            'test/filter-list/pipeline.test.ts',
            'test/complexity/**',
            'test/perf/allocation/**',
            'test/perf/work-counts/**',
        ]));
        expect(serialProject.test.include).toEqual([
            'test/memory/**/*.test.ts',
            'test/resources/selector-complexity.test.ts',
            'test/filter-list/pipeline.test.ts',
        ]);
        expect(serialProject.test.pool).toBe('forks');
        expect(serialProject.test.fileParallelism).toBe(false);
        expect(serialProject.test.maxWorkers).toBe(1);
        expect(serialProject.test.execArgv).toEqual(['--expose-gc']);
        expect(serialProject.test.testTimeout).toBeUndefined();
        expect(serialProject.test.hookTimeout).toBeUndefined();
        expect(complexityProject.test.include).toEqual([
            'test/complexity/**/*.test.ts',
            'test/perf/work-counts/**/*.test.ts',
        ]);
        expect(complexityProject.test.pool).toBe('forks');
        expect(complexityProject.test.fileParallelism).toBe(true);
        expect(complexityProject.test.maxWorkers).toBe(8);
        expect(allocationProject.test.include).toEqual(['test/perf/allocation/**/*.test.ts']);
        expect(allocationProject.test.pool).toBe('forks');
        expect(allocationProject.test.fileParallelism).toBe(true);
        expect(allocationProject.test.maxWorkers).toBe(2);
        expect(complexityProject.test.maxWorkers).toBe(defaultProject.test.maxWorkers);
        expect(allocationProject.test.execArgv).toEqual([
            '--expose-gc',
            '--jitless',
            '--min-semi-space-size=256',
            '--max-semi-space-size=256',
            '--initial-old-space-size=1024',
            '--no-incremental-marking',
            '--single-threaded',
        ]);
        expect(allocationProject.test.testTimeout).toBe(300_000);
        expect(allocationProject.test.hookTimeout).toBe(300_000);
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

    it('declares the current test commands', () => {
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
        expect(scripts['test:api-types']).toContain('tsd');
        expect(scripts['test:package']).toContain('scripts/ci/check-package.mjs');
        expect(scripts['test:prod']).toContain('pnpm test:package');
        expect(scripts.coverage).toBeUndefined();
        expect(scripts['docs:drift']).toBe('tsx scripts/check-doc-examples-drift.ts');
        expect(scripts['test:corpus']).toBe('tsx scripts/run-corpus.ts');
        expect(scripts['test:fuzz']).toBe('tsx scripts/run-fuzz.ts');
        expect(scripts['test:grammar']).toBe('tsx scripts/run-grammar.ts');
        expect(scripts['test:dist:corpus']).toContain('dist-loader.mjs');
        expect(scripts['test:dist:fuzz']).toContain('dist-loader.mjs');
        expect(scripts['test:dist:grammar']).toContain('dist-loader.mjs');
        expect(scripts['test:dist:safety']).toContain('pnpm test:dist:corpus');
        expect(scripts['test:packed:safety']).toBe('pnpm build && tsx scripts/run-packed-safety.ts');
        for (const laterCommand of [
            'test:browser-smoke',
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
