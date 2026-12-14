import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { corpusLockSchema, LockSchema, uboDifferentialLockSchema } from '../../scripts/shared/lock';

const CORPUS_LOCK_PATH = new URL('corpus.lock.json', import.meta.url);
const UBO_LOCK_PATH = new URL('ubo-differential.lock.json', import.meta.url);
const FILTERS_REGISTRY_COMMIT = 'd03feb527ce0f91efa78685a64571de4607278bb';
const UBO_COMMIT = '0dced17d5f776279ec0e7084bc657e36099efdb9';
const UASSETS_COMMIT = '52470d6a8e5d50ebd65963dc9ec7ce30e7cc8957';

const readJson = (path: URL): unknown => JSON.parse(readFileSync(path, 'utf8'));

describe('differential lock schemas', () => {
    it('loads the initial AdGuard Base lock', () => {
        const lock = corpusLockSchema.parse(readJson(CORPUS_LOCK_PATH));
        const registry = lock.repositories.FiltersRegistry;

        expect(lock.schema).toBe(LockSchema.Corpus);
        expect(registry.commit).toBe(FILTERS_REGISTRY_COMMIT);
        expect(registry.files.map((file) => file.path)).toEqual([
            'filters/filter_2_Base/filter.txt',
            'filters/filter_2_Base/metadata.json',
            'filters/filter_2_Base/revision.json',
            'platforms/windows/filters/2.txt',
        ]);
        expect(registry.files).toHaveLength(4);
    });

    it('loads the initial uBO repository pins', () => {
        const lock = uboDifferentialLockSchema.parse(readJson(UBO_LOCK_PATH));

        expect(lock.schema).toBe(LockSchema.UboDifferential);
        expect(lock.repositories.uBO.commit).toBe(UBO_COMMIT);
        expect(lock.repositories.uBO.entry).toBe('src/js/static-filtering-parser.js');
        expect(lock.repositories.uAssets.commit).toBe(UASSETS_COMMIT);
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

    it('rejects overlapping annoyance lists in one lock', () => {
        const lock = corpusLockSchema.parse(readJson(CORPUS_LOCK_PATH));
        const source = lock.repositories.FiltersRegistry.files[0];
        lock.repositories.FiltersRegistry.files.push(
            { ...source, path: 'filters/filter_14_Annoyances/filter.txt' },
            { ...source, path: 'filters/filter_18_Annoyances_Cookies/filter.txt' },
        );

        expect(() => corpusLockSchema.parse(lock)).toThrow(/14.*18|18.*14/);
    });
});
