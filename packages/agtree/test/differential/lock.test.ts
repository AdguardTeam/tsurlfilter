import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
    CorpusFileRole,
    corpusLockSchema,
    LockSchema,
    uboDifferentialLockSchema,
} from '../../scripts/shared/lock';
import { AdGuardEngineProvider } from '../../scripts/shared/providers';

const CORPUS_LOCK_PATH = new URL('corpus.lock.json', import.meta.url);
const UBO_LOCK_PATH = new URL('ubo-differential.lock.json', import.meta.url);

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
    it('loads the expanded AdGuard corpus lock and pairs every locked platform output', () => {
        const lock = corpusLockSchema.parse(readJson(CORPUS_LOCK_PATH));
        const outputs = lock.repositories.FiltersRegistry.files.filter((file) => (
            file.role === CorpusFileRole.AdGuardPlatform || file.path.startsWith('platforms/')
        ));

        expect(lock.schema).toBe(LockSchema.Corpus);
        expect(outputs.length).toBeGreaterThan(0);
        for (const output of outputs) {
            const pair = AdGuardEngineProvider.pairs.find((candidate) => candidate.outputPath === output.path);
            expect(pair, output.path).toBeDefined();
            if (!pair) {
                continue;
            }
            expect(lock.providers[AdGuardEngineProvider.configurationKey(pair)]).toBeDefined();
        }
    });

    it('loads a uBO lock with a locked parser module entry and only direct filter lists', () => {
        const lock = uboDifferentialLockSchema.parse(readJson(UBO_LOCK_PATH));
        const repository = lock.repositories.uBO;
        const entry = repository.files.find((file) => file.path === repository.entry);

        expect(lock.schema).toBe(LockSchema.UboDifferential);
        expect(entry?.role).toBe(CorpusFileRole.UboModule);
        expect(repository.files.every((file) => file.bytes > 0)).toBe(true);
        expect(lock.repositories.uAssets.files.every((file) => file.role === CorpusFileRole.UboList)).toBe(true);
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
