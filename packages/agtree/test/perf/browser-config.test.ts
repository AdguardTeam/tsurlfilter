import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import packageJson from '../../package.json';
import { BenchmarkBrowser } from '../../scripts/perf/browser';
import {
    BENCHMARK_CONFIG,
    BROWSER_PROJECT,
    NODE_PROJECT,
    OPTIMIZED_BENCHMARK_PACKAGES,
} from '../../vitest.bench.config';

describe('browser benchmark configuration', () => {
    it('keeps the existing project selectors and adds all browser engines', () => {
        expect(NODE_PROJECT.test.name).toBe('node');
        expect(BROWSER_PROJECT.test.name).toBe('browser');
        expect(NODE_PROJECT.test.include).toEqual([]);
        expect(BROWSER_PROJECT.test.include).toEqual([]);
        expect(NODE_PROJECT.test.benchmark.include).toEqual(['test/**/*.bench.ts']);
        expect(BROWSER_PROJECT.test.benchmark.include).toEqual(['test/**/*.bench.ts']);
        expect(BROWSER_PROJECT.test.browser.instances.map((instance) => ({
            browser: instance.browser,
            name: instance.name,
        }))).toEqual([
            { browser: 'chromium', name: 'browser (chromium)' },
            { browser: 'firefox', name: 'browser (firefox)' },
            { browser: 'webkit', name: 'browser (webkit)' },
        ]);
        expect(packageJson.scripts.bench).toContain('--project "node*"');
        expect(packageJson.scripts['bench:browser']).toContain('--project "browser*"');
    });

    it('optimizes the built package and released baselines on every run', () => {
        expect(OPTIMIZED_BENCHMARK_PACKAGES).toEqual([
            '@adguard/agtree',
            'agtree-v4',
            'agtree-v5',
        ]);
        expect(NODE_PROJECT.test.deps.optimizer.ssr).toEqual({
            enabled: true,
            include: OPTIMIZED_BENCHMARK_PACKAGES,
            force: true,
        });
        expect(BROWSER_PROJECT.optimizeDeps).toEqual({
            include: OPTIMIZED_BENCHMARK_PACKAGES,
            force: true,
        });
    });

    it('requires cross-origin isolation and checks it in every browser', () => {
        expect(BENCHMARK_CONFIG.server.headers).toEqual({
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'require-corp',
        });
        expect(BROWSER_PROJECT.test.setupFiles).toEqual(['./test/perf/browser-setup.ts']);

        const setup = readFileSync(new URL('./browser-setup.ts', import.meta.url), 'utf8');
        expect(setup).toMatch(/expect\(globalThis\.crossOriginIsolated\)\.toBe\(true\)/);
    });

    it('allows long benchmarks and disables Firefox timer precision reduction', () => {
        expect(BROWSER_PROJECT.test.testTimeout).toBe(600_000);

        const firefox = BROWSER_PROJECT.test.browser.instances.find(
            (instance) => instance.browser === BenchmarkBrowser.Firefox,
        );
        expect(firefox?.provider?.options.launchOptions?.firefoxUserPrefs).toMatchObject({
            'privacy.reduceTimerPrecision': false,
        });
    });
});
