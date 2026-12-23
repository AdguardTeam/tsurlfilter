import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { PerformanceUnavailableError } from '../../scripts/perf/artifacts';
import { BenchmarkList, PerformanceDatasets } from '../../scripts/perf/datasets';
import { BenchmarkFamily } from '../../scripts/perf/families';
import { FrozenDatasetStore } from '../../scripts/perf/frozen-store';

import {
    type FrozenFixture,
    mutateLock,
    mutateManifest,
    mutateUboLock,
    writeFrozenFixture,
} from './frozen-fixture';

describe('frozen dataset integrity', () => {
    let fixture: FrozenFixture;
    let previousCacheHome: string | undefined;

    beforeEach(async () => {
        const packageRoot = await mkdtemp(path.join(tmpdir(), 'agtree-frozen-store-'));
        fixture = await writeFrozenFixture(packageRoot);
        previousCacheHome = process.env.XDG_CACHE_HOME;
        process.env.XDG_CACHE_HOME = packageRoot;
    });

    afterEach(async () => {
        if (previousCacheHome === undefined) {
            delete process.env.XDG_CACHE_HOME;
        } else {
            process.env.XDG_CACHE_HOME = previousCacheHome;
        }
        await rm(fixture.packageRoot, { recursive: true, force: true });
    });

    it('refuses a corpus file with the wrong content SHA-256', async () => {
        await writeFile(fixture.cacheFile, '! changed comment\n! second comment\n! ordinary comment\n');
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(() => store.family(BenchmarkFamily.Comment)).toThrow(/integrity verification/i);
    });

    it('refuses a corpus file with the wrong locked byte count', async () => {
        await mutateManifest(fixture, (manifest) => {
            Object.assign(manifest.corpus.files[0], { bytes: manifest.corpus.files[0].bytes + 1 });
        });
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(() => store.family(BenchmarkFamily.Comment)).toThrow(/differs from the benchmark lock/i);
    });

    it('refuses a corpus file with the wrong line count', async () => {
        await mutateManifest(fixture, (manifest) => {
            Object.assign(manifest.corpus.files[0], { lines: manifest.corpus.files[0].lines + 1 });
        });
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(() => store.family(BenchmarkFamily.Comment)).toThrow(/line count differs/i);
    });

    it('refuses a generated document with the wrong SHA-256', async () => {
        await mutateManifest(fixture, (manifest) => {
            Object.assign(manifest.generated.documents[0], { sha256: '0'.repeat(64) });
        });
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(() => store.family(BenchmarkFamily.Invalid)).toThrow(/generated document differs/i);
    });

    it('returns unavailable for a missing locked repository', async () => {
        await mutateLock(fixture, (lock) => {
            Reflect.deleteProperty(lock.repositories, 'FiltersRegistry');
        }, true);
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(() => store.suite('small')).toThrow(PerformanceUnavailableError);
    });

    it('refuses a manifest that is not tied to the lock SHA-256', async () => {
        await mutateLock(fixture, (lock) => {
            Object.assign(lock.providers, { changed: {} });
        });

        expect(() => new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot)).toThrow(/lock.*sha|sha.*lock/i);
    });

    it('refuses a manifest that is not tied to the uBO lock SHA-256', async () => {
        await mutateUboLock(fixture, (lock) => {
            Object.assign(lock.repositories.uBO, { commit: 'e'.repeat(40) });
        });

        expect(() => new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot))
            .toThrow(/ubo lock.*sha|sha.*ubo lock/i);
    });

    it('refuses a corpus digest that differs from the comprehensive suite', async () => {
        await mutateManifest(fixture, (manifest) => {
            Object.assign(manifest.corpus, { sha256: '0'.repeat(64) });
        }, false);

        expect(() => new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot))
            .toThrow(/corpus.*comprehensive|comprehensive.*corpus/i);
    });

    it('refuses file metadata that differs from a tied lock', async () => {
        await mutateLock(fixture, (lock) => {
            Object.assign(lock.repositories.FiltersRegistry.files[0], { sha256: '0'.repeat(64) });
        }, true);
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(() => store.family(BenchmarkFamily.Comment)).toThrow(/differs from the benchmark lock/i);
    });

    it('prints the acquisition command for a missing cached file', async () => {
        await rm(fixture.cacheFile);
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(() => store.family(BenchmarkFamily.Comment)).toThrow(/corpus:acquire/i);
    });

    it.each(['lines', 'bytes', 'sha256'] as const)('verifies suite %s metadata', async (property) => {
        await mutateManifest(fixture, (manifest) => {
            if (property === 'sha256') {
                Object.assign(manifest.suites.small, { sha256: '0'.repeat(64) });
            } else {
                Object.assign(manifest.suites.small, { [property]: manifest.suites.small[property] + 1 });
            }
        });
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(() => store.suite('small')).toThrow(/suite/i);
    });

    it('verifies suite bytes and hashes against the exact cached raw bytes', async () => {
        const packageRoot = await mkdtemp(path.join(tmpdir(), 'agtree-raw-suite-'));
        try {
            const rawFixture = await writeFrozenFixture(packageRoot, Buffer.from([0x66, 0x80, 0x0A]));
            const store = new FrozenDatasetStore(rawFixture.packageRoot, rawFixture.cacheRoot);

            expect(store.suite('small')).toEqual(['f\uFFFD']);
        } finally {
            await rm(packageRoot, { recursive: true, force: true });
        }
    });

    it('preserves duplicate lines in a valid complete-list suite', () => {
        const store = new FrozenDatasetStore(fixture.packageRoot, fixture.cacheRoot);

        expect(store.suite('small')).toEqual([
            '! ordinary comment',
            '! second comment',
            '! ordinary comment',
        ]);
    });
});

describe('performance dataset metadata and workloads', () => {
    let fixture: FrozenFixture;
    let previousCacheHome: string | undefined;

    beforeEach(async () => {
        const packageRoot = await mkdtemp(path.join(tmpdir(), 'agtree-frozen-selection-'));
        fixture = await writeFrozenFixture(packageRoot);
        previousCacheHome = process.env.XDG_CACHE_HOME;
        process.env.XDG_CACHE_HOME = packageRoot;
    });

    afterEach(async () => {
        if (previousCacheHome === undefined) {
            delete process.env.XDG_CACHE_HOME;
        } else {
            process.env.XDG_CACHE_HOME = previousCacheHome;
        }
        vi.restoreAllMocks();
        await rm(fixture.packageRoot, { recursive: true, force: true });
    });

    it.each([
        [[BenchmarkList.AdGuardBase, BenchmarkList.Frozen]],
        [[BenchmarkList.Frozen, BenchmarkList.AdGuardBase]],
    ])('keeps frozen metadata and consistent workloads in either list order', (lists) => {
        const selection = PerformanceDatasets.createSelection(
            lists,
            [BenchmarkFamily.Comment],
            fixture.packageRoot,
        );

        expect(selection.corpus.map((corpus) => corpus.name)).toEqual(['ag-base', 'frozen']);
        expect(selection.corpus[1].sha256).toBe(fixture.manifest.corpus.sha256);
        for (const list of lists) {
            expect(selection.workloads.filter((workload) => workload.list === list)
                .map((workload) => workload.family)).toEqual([BenchmarkFamily.Comment]);
        }
    });

    it.each([
        [[BenchmarkList.AdGuardBase, BenchmarkList.Frozen]],
        [[BenchmarkList.Frozen, BenchmarkList.AdGuardBase]],
    ])('loads All only when it is explicitly requested in either list order', (lists) => {
        const selection = PerformanceDatasets.createSelection(
            lists,
            [BenchmarkFamily.All, BenchmarkFamily.Comment],
            fixture.packageRoot,
        );

        for (const list of lists) {
            expect(selection.workloads.filter((workload) => workload.list === list)
                .map((workload) => workload.family)).toEqual([
                BenchmarkFamily.All,
                BenchmarkFamily.Comment,
            ]);
        }
    });

    it('deduplicates corpus metadata by name', () => {
        const selection = PerformanceDatasets.createSelection(
            [BenchmarkList.Frozen, BenchmarkList.AdGuardBase, BenchmarkList.Frozen],
            [BenchmarkFamily.Comment],
            fixture.packageRoot,
        );

        expect(selection.corpus.map((corpus) => corpus.name)).toEqual(['ag-base', 'frozen']);
    });

    it('sorts corpus metadata by code-unit order', () => {
        vi.spyOn(FrozenDatasetStore.prototype, 'corpusMetadata').mockReturnValue([{
            name: 'Z',
            sha256: '0'.repeat(64),
            lines: 0,
        }]);
        vi.spyOn(PerformanceDatasets, 'load').mockReturnValue({
            metadata: { name: 'a', sha256: '1'.repeat(64), lines: 0 },
            lines: [],
        });

        const selection = PerformanceDatasets.createSelection(
            [BenchmarkList.Frozen, BenchmarkList.AdGuardBase],
            [BenchmarkFamily.Comment],
            fixture.packageRoot,
        );

        expect(selection.corpus.map((corpus) => corpus.name)).toEqual(['Z', 'a']);
    });
});
