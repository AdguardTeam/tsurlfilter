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

/**
 * Built entry of the package under test.
 */
const BUILT_ENTRY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist/index.js');

// Both projects list `@adguard/agtree` in the dependency optimizer, so Vite
// resolves the built entry before any benchmark module is loaded: without this
// check a missing build surfaces as Vite's `Failed to resolve entry for package`
// startup error, and the benchmarks never get to report it themselves.
if (!fs.existsSync(BUILT_ENTRY)) {
    throw new Error(
        `Missing built package entry ${BUILT_ENTRY}. `
        + 'Build the package first (inject a temporary version, then `pnpm build`) — '
        + 'see packages/benchmarks/DEVELOPMENT.md.',
    );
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
const SSR_OPTIMIZER_OPTIONS = {
    enabled: true,
    include: ['@adguard/agtree', 'agtree-v4', 'agtree-v5'],
    force: true,
};

export default defineConfig({
    test: {
        watch: false,
        // The `bench`/`bench:browser` scripts select these projects with
        // `--project "node*"` / `--project "browser*"`; in bench mode Vitest
        // appends ` (bench)` (and ` (chromium)` / ` (firefox)` for the browser
        // instances), so wildcards keep the scripts independent of those
        // internal suffixes.
        projects: [
            // Node benchmarks: compare the built `@adguard/agtree` bundle
            // against the npm-alias baselines (`agtree-v4` and `agtree-v5`).
            // Pre-bundle all three with esbuild so the in-project `dist` is not
            // served module-by-module while the references run as published
            // bundles. `force` re-bundles on every run so a rebuilt `dist` is
            // never measured stale through Vite's optimizer cache.
            defineProject({
                test: {
                    name: 'node',
                    include: [],
                    benchmark: {
                        include: ['test/**/*.bench.ts'],
                    },
                    deps: {
                        optimizer: {
                            ssr: SSR_OPTIMIZER_OPTIONS,
                        },
                    },
                },
            }),
            // Browser benchmarks. Every benchmark imports built packages and
            // uses inline rules or `?raw` fixtures, so all files run in
            // Chromium and Firefox.
            defineProject({
                test: {
                    name: 'browser',
                    include: [],
                    benchmark: {
                        include: ['test/**/*.bench.ts'],
                    },
                    browser: {
                        enabled: true,
                        provider: playwright(),
                        headless: true,
                        instances: [
                            { browser: 'chromium' },
                            { browser: 'firefox' },
                        ],
                    },
                },
                // Vitest 5 has no `deps.optimizer.web`: the browser Vite server
                // aggregates each project's Vite `optimizeDeps.include`.
                // `force` re-bundles on every run so a rebuilt `dist` is never
                // measured stale through Vite's optimizer cache.
                optimizeDeps: {
                    include: ['@adguard/agtree', 'agtree-v4', 'agtree-v5'],
                    force: true,
                },
            }),
        ],
    },
});
