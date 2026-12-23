import { defineConfig } from 'vitest/config';

import { stepCounterPlugin } from './test/setup/step-counter-plugin';

const SETUP_FILES = [
    './test/setup/custom-matchers/index.ts',
];

/**
 * Some tests start child processes, which takes long on a busy CI machine.
 */
const DEFAULT_TEST_TIMEOUT_MS = 300_000;

const SERIAL_TESTS = [
    'test/memory/**/*.test.ts',
    'test/resources/selector-complexity.test.ts',
    'test/filter-list/pipeline.test.ts',
];

export default defineConfig({
    test: {
        watch: false,
        passWithNoTests: true,
        projects: [
            {
                test: {
                    name: 'default',
                    include: ['test/**/*.test.ts'],
                    exclude: [
                        'test/memory/**',
                        ...SERIAL_TESTS.slice(1),
                        'test/complexity/**',
                        'test/perf/allocation/**',
                        'test/perf/work-counts/**',
                    ],
                    setupFiles: SETUP_FILES,
                    maxWorkers: 8,
                    testTimeout: DEFAULT_TEST_TIMEOUT_MS,
                    hookTimeout: DEFAULT_TEST_TIMEOUT_MS,
                },
            },
            {
                test: {
                    name: 'serial',
                    include: SERIAL_TESTS,
                    setupFiles: SETUP_FILES,
                    pool: 'forks',
                    fileParallelism: false,
                    maxWorkers: 1,
                    execArgv: ['--expose-gc'],
                },
            },
            {
                plugins: [stepCounterPlugin()],
                test: {
                    name: 'complexity',
                    include: [
                        'test/complexity/**/*.test.ts',
                        'test/perf/work-counts/**/*.test.ts',
                    ],
                    setupFiles: SETUP_FILES,
                    pool: 'forks',
                    fileParallelism: true,
                    maxWorkers: 8,
                    testTimeout: DEFAULT_TEST_TIMEOUT_MS,
                },
            },
            {
                test: {
                    name: 'allocation',
                    include: ['test/perf/allocation/**/*.test.ts'],
                    setupFiles: SETUP_FILES,
                    pool: 'forks',
                    fileParallelism: true,
                    maxWorkers: 2,
                    // Runs after the other projects, because their load disturbs the samples.
                    sequence: { groupOrder: 1 },
                    testTimeout: DEFAULT_TEST_TIMEOUT_MS,
                    hookTimeout: DEFAULT_TEST_TIMEOUT_MS,
                    execArgv: [
                        '--expose-gc',
                        '--jitless',
                        '--min-semi-space-size=256',
                        '--max-semi-space-size=256',
                        '--initial-old-space-size=1024',
                        '--no-incremental-marking',
                        '--single-threaded',
                    ],
                },
            },
        ],
        coverage: {
            provider: 'istanbul',
            include: ['src/**/*.ts'],
            exclude: [
                'src/**/*.d.ts',
                'src/testing/**',
            ],
            reporter: [
                'text-summary',
                'json-summary',
                'json',
                'html',
            ],
            reportOnFailure: true,
        },
    },
});
