import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { corpusLockSchema, LockSchema, uboDifferentialLockSchema } from '../../scripts/shared/lock';

const CORPUS_LOCK_PATH = new URL('corpus.lock.json', import.meta.url);
const UBO_LOCK_PATH = new URL('ubo-differential.lock.json', import.meta.url);
const FILTERS_REGISTRY_COMMIT = 'd03feb527ce0f91efa78685a64571de4607278bb';
const ADGUARD_FILTERS_COMMIT = 'e05698960376118d49d09b88dd17c5707b844bfe';
const UBO_COMMIT = '0dced17d5f776279ec0e7084bc657e36099efdb9';
const UASSETS_COMMIT = '52470d6a8e5d50ebd65963dc9ec7ce30e7cc8957';

const readJson = (path: URL): unknown => JSON.parse(readFileSync(path, 'utf8'));

const lockWithPaths = (paths: string[]): unknown => {
    const lock = corpusLockSchema.parse(readJson(CORPUS_LOCK_PATH));
    const source = lock.repositories.FiltersRegistry.files[0];
    lock.providers = {};
    lock.repositories = {
        FiltersRegistry: {
            ...lock.repositories.FiltersRegistry,
            files: paths.map((filePath) => ({ ...source, path: filePath })),
        },
    };
    return lock;
};

describe('differential lock schemas', () => {
    it('loads the expanded AdGuard corpus lock and preserves Base configuration', () => {
        const lock = corpusLockSchema.parse(readJson(CORPUS_LOCK_PATH));
        const registry = lock.repositories.FiltersRegistry;
        const paths = registry.files.map((file) => file.path);

        expect(lock.schema).toBe(LockSchema.Corpus);
        expect(registry.commit).toBe(FILTERS_REGISTRY_COMMIT);
        expect(paths).toEqual(expect.arrayContaining([
            'filters/filter_2_Base/filter.txt',
            'filters/filter_2_Base/metadata.json',
            'filters/filter_2_Base/revision.json',
            'platforms/windows/filters/2.txt',
        ]));
        expect(registry.files).toHaveLength(62);
        expect(lock.repositories.AdGuardFilters.commit).toBe(ADGUARD_FILTERS_COMMIT);
        expect(lock.repositories.AdGuardFilters.files).toHaveLength(189);
        expect(lock.repositories.uAssets.files).toHaveLength(9);
        expect(lock.providers['adguard-base-windows'].diffPath).toBe(
            '! Diff-Path: ../patches/2/2-s-1797005619-3600.patch',
        );
    });

    it('loads the initial uBO repository pins', () => {
        const lock = uboDifferentialLockSchema.parse(readJson(UBO_LOCK_PATH));

        expect(lock.schema).toBe(LockSchema.UboDifferential);
        expect(lock.repositories.uBO.commit).toBe(UBO_COMMIT);
        expect(lock.repositories.uBO.entry).toBe('src/js/static-filtering-parser.js');
        expect(lock.repositories.uBO.files.map((file) => file.path)).toEqual([
            'LICENSE.txt',
            'src/js/arglist-parser.js',
            'src/js/jsonpath.js',
            'src/js/static-filtering-parser.js',
            'src/lib/csstree/css-tree.js',
        ]);
        expect(lock.repositories.uBO.files.every((file) => file.bytes > 0)).toBe(true);
        expect(lock.repositories.uAssets.commit).toBe(UASSETS_COMMIT);
        expect(lock.repositories.uAssets.files).toHaveLength(24);
        expect(lock.repositories.uAssets.files.every((file) => file.role === 'ubo-list')).toBe(true);
        expect(lock.repositories.uAssets.files.some((file) => file.path === 'filters/badlists.txt')).toBe(false);
    });

    it('rejects a different lock format', () => {
        const lock = readJson(CORPUS_LOCK_PATH) as { schema: string };
        lock.schema = 'agtree-corpus-lock/0';

        expect(() => corpusLockSchema.parse(lock)).toThrow();
    });

    it('rejects path traversal and invalid hashes', () => {
        const lock = corpusLockSchema.parse(readJson(CORPUS_LOCK_PATH));
        lock.repositories.FiltersRegistry.files[0].path = '../outside.txt';
        lock.repositories.FiltersRegistry.files[0].sha256 = 'not-a-hash';

        expect(() => corpusLockSchema.parse(lock)).toThrow();
    });

    it.each(['../../escaped', 'bad/key', '..\\escaped'])('rejects repository key %s', (repository) => {
        const lock = corpusLockSchema.parse(readJson(CORPUS_LOCK_PATH));
        lock.repositories = { [repository]: lock.repositories.FiltersRegistry };

        expect(() => corpusLockSchema.parse(lock)).toThrow(/repository/i);
    });

    it('rejects overlapping annoyance lists in one lock', () => {
        const lock = corpusLockSchema.parse(readJson(CORPUS_LOCK_PATH));
        const source = lock.repositories.FiltersRegistry.files[0];
        lock.repositories.FiltersRegistry.files.push(
            { ...source, path: 'filters/filter_18_Annoyances_Cookies/filter.txt' },
        );

        expect(() => corpusLockSchema.parse(lock)).toThrow(/14.*18|18.*14/);
    });

    it.each([18, 19, 21, 22])('rejects source-only overlap with list %i in both directions', (filterId) => {
        const combined = 'filters/filter_14_Annoyances/filter.txt';
        const part = `filters/filter_${filterId}_Annoyances_Test/filter.txt`;

        expect(() => corpusLockSchema.parse(lockWithPaths([combined, part]))).toThrow(/14.*18|18.*14/);
        expect(() => corpusLockSchema.parse(lockWithPaths([part, combined]))).toThrow(/14.*18|18.*14/);
    });

    it.each([
        'windows',
        'extension/chromium',
        'extension/chromium-mv3',
        'extension/firefox',
    ])('rejects output-only overlap on %s in both directions', (platform) => {
        const combined = `platforms/${platform}/filters/14.txt`;
        const part = `platforms/${platform}/filters/18.txt`;

        expect(() => corpusLockSchema.parse(lockWithPaths([combined, part]))).toThrow(/14.*18|18.*14/);
        expect(() => corpusLockSchema.parse(lockWithPaths([part, combined]))).toThrow(/14.*18|18.*14/);
    });

    it('rejects overlap split between source and generated paths', () => {
        expect(() => corpusLockSchema.parse(lockWithPaths([
            'filters/filter_14_Annoyances/filter.txt',
            'platforms/extension/chromium/filters/19.txt',
        ]))).toThrow(/14.*19|19.*14/);
        expect(() => corpusLockSchema.parse(lockWithPaths([
            'filters/filter_21_Annoyances_Other/filter.txt',
            'platforms/windows/filters/14.txt',
        ]))).toThrow(/14.*21|21.*14/);
    });
});
