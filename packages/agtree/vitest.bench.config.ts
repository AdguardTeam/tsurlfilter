/**
 * @file Benchmark-only Vitest configuration.
 *
 * Kept separate from `vitest.config.ts` so the dependency optimizer (which
 * pre-bundles the built `@adguard/agtree` package and the released baselines)
 * is never applied to ordinary unit tests: `pnpm test` must work right after
 * installation, before `dist` exists. Benchmarks require a built package, so
 * run `pnpm build` before `pnpm bench` / `pnpm bench:browser`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// eslint-disable-next-line import/no-extraneous-dependencies
import { playwright } from '@vitest/browser-playwright';
// eslint-disable-next-line import/no-extraneous-dependencies
import { defineConfig, defineProject } from 'vitest/config';

import { BenchmarkBrowser } from './scripts/perf/browser';

/**
 * Built packages optimized for every benchmark runtime.
 */
export const OPTIMIZED_BENCHMARK_PACKAGES = ['@adguard/agtree', 'agtree-v4', 'agtree-v5'];

/**
 * Built entry of the package under test.
 */
const BUILT_ENTRY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist/index.js');

/**
 * Stops a benchmark run when the package under test is not built.
 *
 * Every project lists `@adguard/agtree` in the dependency optimizer, so Vite
 * resolves the built entry before any benchmark module is loaded. Without this
 * check a missing build surfaces as Vite's `Failed to resolve entry for package`
 * startup error, and the benchmarks never get to report it themselves.
 *
 * @param entryPath Built entry point.
 */
export function assertBuiltEntry(entryPath: string = BUILT_ENTRY): void {
    if (!fs.existsSync(entryPath)) {
        throw new Error(
            `Missing built package entry ${entryPath}. `
            + 'Build the package first (inject a temporary version, then `pnpm build`) — '
            + 'see packages/benchmarks/DEVELOPMENT.md.',
        );
    }
}

/**
 * SSR dependency-optimizer options for the Node benchmark project.
 *
 * Vite's SSR dep optimizer honors `force` at runtime
 * (`environment.config.optimizeDeps.force`), but Vitest 5's
 * `DepsOptimizationOptions` type does not declare it. Keeping the object in a
 * variable still type-checks the declared options while letting the
 * runtime-supported `force` through.
 */
export const SSR_OPTIMIZER_OPTIONS = {
    enabled: true,
    include: OPTIMIZED_BENCHMARK_PACKAGES,
    force: true,
};

/**
 * Node project for benchmarks over the built package and released baselines.
 */
export const NODE_PROJECT = {
    test: {
        name: 'node',
        include: [],
        benchmark: {
            include: ['test/**/*.bench.ts'],
            exclude: ['test/families.bench.ts'],
        },
        deps: {
            optimizer: {
                ssr: SSR_OPTIMIZER_OPTIONS,
            },
        },
    },
};

/**
 * Browser project for benchmarks over the same built artifacts.
 */
export const BROWSER_PROJECT = {
    test: {
        name: 'browser',
        include: [],
        setupFiles: ['./test/perf/browser-setup.ts'],
        testTimeout: 600_000,
        benchmark: {
            include: ['test/**/*.bench.ts'],
            exclude: ['test/families.bench.ts'],
        },
        browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [
                {
                    browser: BenchmarkBrowser.Chromium,
                    name: 'browser (chromium)',
                    provider: playwright(),
                },
                {
                    browser: BenchmarkBrowser.Firefox,
                    name: 'browser (firefox)',
                    provider: playwright({
                        launchOptions: {
                            firefoxUserPrefs: {
                                'privacy.reduceTimerPrecision': false,
                            },
                        },
                    }),
                },
                {
                    browser: BenchmarkBrowser.WebKit,
                    name: 'browser (webkit)',
                    provider: playwright(),
                },
            ],
        },
    },
    // Vitest 5 has no `deps.optimizer.web`: the browser Vite server aggregates
    // each project's Vite `optimizeDeps.include`. `force` prevents a rebuilt
    // `dist` from being measured stale through Vite's optimizer cache.
    optimizeDeps: {
        include: OPTIMIZED_BENCHMARK_PACKAGES,
        force: true,
    },
};

/**
 * Complete benchmark configuration.
 */
export const BENCHMARK_CONFIG = {
    server: {
        headers: {
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'require-corp',
        },
    },
    test: {
        watch: false,
        // The `bench` and `bench:browser` scripts select these projects with
        // `--project "node*"` and `--project "browser*"`. Wildcards also match
        // the benchmark and browser suffixes added by Vitest.
        projects: [
            // Pre-bundle all three packages with esbuild so the in-project
            // `dist` is not served module-by-module while the references run as
            // published bundles. `force` prevents stale optimizer results.
            defineProject(NODE_PROJECT),
            defineProject(BROWSER_PROJECT),
        ],
    },
};

// Vitest calls the function only when it loads this file as its configuration.
// Tests can import the constants above before `dist` exists.
export default defineConfig(() => {
    assertBuiltEntry();
    return BENCHMARK_CONFIG;
});
