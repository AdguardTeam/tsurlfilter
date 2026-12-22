import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import packageJson from '../../package.json';
import {
    BENCHMARK_CONFIG,
    BROWSER_PROJECT,
    CONSUMER_ENTRY_SPECIFIERS,
    NODE_PROJECT,
    OPTIMIZED_BENCHMARK_PACKAGES,
} from '../../vitest.bench.config';

import { BenchmarkPackage } from './benchmark-package';

const temporaryPackages: string[] = [];

afterEach(async () => {
    vi.unstubAllGlobals();
    vi.resetModules();
    await Promise.all(temporaryPackages.splice(0).map((root) => BenchmarkPackage.remove(root)));
});

describe('benchmark configuration', () => {
    it.each([
        'vitest.bench.config.ts',
        'vitest.families.bench.config.ts',
    ])('stops %s with a build instruction when the package is not built', async (config) => {
        const root = await BenchmarkPackage.create(false);
        temporaryPackages.push(root);

        await expect(BenchmarkPackage.collect(root, { config, project: 'node*' }))
            .rejects.toThrow(/Missing built package entry.*Build the package first/);
    }, 120_000);

    it('collects the same benchmarks for every browser of the browser command', async () => {
        const root = await BenchmarkPackage.create(true);
        temporaryPackages.push(root);

        const browsers = await BenchmarkPackage.collect(root, await BenchmarkPackage.command('bench:browser'));

        expect(browsers.map(({ project }) => project)).toEqual([
            'browser (chromium) (bench)',
            'browser (firefox) (bench)',
            'browser (webkit) (bench)',
        ]);
        for (const { files } of browsers) {
            expect(files).toContain('test/parser.bench.ts');
            expect(files).not.toContain('test/families.bench.ts');
        }
    }, 120_000);

    it('runs the browser benchmarks in a cross-origin isolated page', () => {
        expect(BROWSER_PROJECT.test.setupFiles).toEqual(['./test/perf/browser-setup.ts']);
        expect(BENCHMARK_CONFIG.test.projects).toContain(BROWSER_PROJECT);
        expect(BENCHMARK_CONFIG.server.headers).toEqual({
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'require-corp',
        });
    });

    it('stops a browser run without cross-origin isolation', async () => {
        vi.stubGlobal('crossOriginIsolated', false);
        await expect(import('./browser-setup')).rejects.toThrow(/expected false to be true/);

        vi.resetModules();
        vi.stubGlobal('crossOriginIsolated', true);
        await expect(import('./browser-setup')).resolves.toBeDefined();
    });

    it('runs consumer scenarios only in browsers and loads only published entries', () => {
        expect(NODE_PROJECT.test.benchmark.exclude).toContain('test/consumer.bench.ts');
        expect(BROWSER_PROJECT.test.benchmark.exclude).not.toContain('test/consumer.bench.ts');

        const published = Object.keys(packageJson.exports);
        expect(Object.keys(CONSUMER_ENTRY_SPECIFIERS)).toContain('.');
        for (const [entry, specifier] of Object.entries(CONSUMER_ENTRY_SPECIFIERS)) {
            expect(published).toContain(entry);
            expect(specifier).toBe(`@adguard/agtree${entry.slice(1)}`);
        }
        expect(new Set(BROWSER_PROJECT.optimizeDeps.include)).toEqual(
            new Set([...OPTIMIZED_BENCHMARK_PACKAGES, ...Object.values(CONSUMER_ENTRY_SPECIFIERS)]),
        );

        const [plugin] = BROWSER_PROJECT.plugins;
        const id = plugin.resolveId('virtual:agtree-consumer-entries');
        expect(plugin.resolveId('./other')).toBeUndefined();
        expect(plugin.load(id!)).toContain('".": () => import("@adguard/agtree")');
        expect(plugin.load('./other')).toBeUndefined();
    });
});
