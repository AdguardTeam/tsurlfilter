import { createHash } from 'node:crypto';
import {
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { type AcquisitionTransport, CorpusAcquisition } from '../../scripts/shared/acquisition';
import { CorpusCli } from '../../scripts/shared/corpus-cli';
import {
    CorpusFileRole,
    type CorpusLock,
    corpusLockSchema,
    LockFile,
    LockSchema,
    uboDifferentialLockSchema,
} from '../../scripts/shared/lock';
import { AdGuardEngineProvider, FilterListRepository, FilterListsProvider } from '../../scripts/shared/providers';
import { OperationStatus } from '../../scripts/shared/status';

const CORPUS_LOCK_PATH = new URL('corpus.lock.json', import.meta.url);
const UBO_LOCK_PATH = new URL('ubo-differential.lock.json', import.meta.url);
const temporaryDirectories: string[] = [];

const readJson = (url: URL): unknown => JSON.parse(readFileSync(url, 'utf8'));
const readFixture = (name: string): Buffer => readFileSync(new URL(`fixtures/${name}`, import.meta.url));

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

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

    it('loads the pinned public filter lists', async () => {
        const lock = await LockFile.readFilterLists(fileURLToPath(new URL('filter-lists.lock.json', import.meta.url)));

        expect(Object.keys(lock.repositories)).toEqual(Object.values(FilterListRepository));
        for (const [name, { files }] of Object.entries(lock.repositories)) {
            const paths = files.map((file) => file.path);
            expect(paths.length).toBeGreaterThan(0);
            // Every locked file is a list that the discovery finds again.
            expect(FilterListsProvider.select(name, paths)).toHaveLength(paths.length);
        }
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

    it('fails verification when a locked platform output has no provider pair', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-corpus-cli-'));
        temporaryDirectories.push(directory);
        const bodies = new Map<string, Buffer>([
            ['filters/filter_2_Base/filter.txt', readFixture('adguard-base-intermediate.txt')],
            ['filters/filter_2_Base/metadata.json', readFixture('adguard-base-metadata.json')],
            ['filters/filter_2_Base/revision.json', readFixture('adguard-base-revision.json')],
            ['platforms/windows/filters/2.txt', readFixture('adguard-base-windows-diff.txt')],
            ['platforms/mac/filters/2.txt', Buffer.from('Unknown platform output\n')],
        ]);
        const roles = new Map<string, CorpusFileRole>([
            ['filters/filter_2_Base/filter.txt', CorpusFileRole.AdGuardIntermediate],
            ['filters/filter_2_Base/metadata.json', CorpusFileRole.AdGuardMetadata],
            ['filters/filter_2_Base/revision.json', CorpusFileRole.AdGuardRevision],
            ['platforms/windows/filters/2.txt', CorpusFileRole.AdGuardPlatform],
            ['platforms/mac/filters/2.txt', CorpusFileRole.AdGuardPlatform],
        ]);
        const lock: CorpusLock = {
            schema: LockSchema.Corpus,
            providers: {
                'adguard-base-windows': { diffPath: '! Diff-Path: ../patches/2/2-s-0-3600.patch' },
            },
            repositories: {
                FiltersRegistry: {
                    url: 'https://github.com/AdguardTeam/FiltersRegistry.git',
                    rawUrl: 'https://raw.githubusercontent.com/AdguardTeam/FiltersRegistry',
                    commit: 'cccccccccccccccccccccccccccccccccccccccc',
                    files: [...bodies].map(([filePath, body]) => ({
                        path: filePath,
                        bytes: body.length,
                        sha256: createHash('sha256').update(body).digest('hex'),
                        role: roles.get(filePath)!,
                    })),
                },
            },
        };
        const lockPath = path.join(directory, 'corpus.lock.json');
        const cacheRoot = path.join(directory, 'cache');
        writeFileSync(lockPath, LockFile.stringify(lock));
        const parsedLock = await LockFile.read(lockPath) as CorpusLock;
        const transport: AcquisitionTransport = {
            request: vi.fn(async (url: string) => {
                const [, body] = [...bodies].find(([filePath]) => url.endsWith(filePath)) ?? [];
                return { status: body ? 200 : 404, body: body ?? Buffer.alloc(0) };
            }),
        };
        const acquired = await CorpusAcquisition.acquire({ lock: parsedLock, cacheRoot, transport });
        expect(acquired.status).toBe(OperationStatus.Passed);
        const output: string[] = [];
        const write = vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string) => {
            output.push(chunk);
            return true;
        }) as typeof process.stdout.write);
        try {
            const code = await CorpusCli.main([
                'verify',
                '--offline',
                '--lock',
                lockPath,
                '--cache-root',
                cacheRoot,
            ], {});

            expect(code).toBe(1);
            expect(JSON.parse(output.join(''))).toMatchObject({
                status: OperationStatus.Failed,
                error: expect.stringMatching(/provider pair.*platforms\/mac\/filters\/2\.txt/),
            });
        } finally {
            write.mockRestore();
        }
    });
});
