import { defineConfig } from 'vitest/config';

const SETUP_FILES = [
    './test/setup/custom-matchers/index.ts',
];

/**
 * Some tests start child processes, which takes long on a busy CI machine.
 */
const DEFAULT_TEST_TIMEOUT_MS = 60_000;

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
                    ],
                    setupFiles: SETUP_FILES,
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
                test: {
                    name: 'complexity',
                    include: ['test/complexity/**/*.test.ts'],
                    setupFiles: SETUP_FILES,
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
