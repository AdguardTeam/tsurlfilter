import { createHash } from 'node:crypto';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { AcquisitionCacheState, type AcquisitionTransport, CorpusAcquisition } from '../../scripts/shared/acquisition';
import {
    CorpusFileRole,
    type CorpusLock,
    LockFile,
    LockSchema,
    type UboDifferentialLock,
} from '../../scripts/shared/lock';
import { OfflineAcquisitionTransport } from '../../scripts/shared/offline-transport';
import { OperationStatus } from '../../scripts/shared/status';

const COMMIT = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const NEXT_COMMIT = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const FILE_PATH = 'filters/filter_2_Base/filter.txt';
const FILE_BODY = Buffer.from('||example.com^\n');
const FILE_SHA256 = createHash('sha256').update(FILE_BODY).digest('hex');
const sleep = async (): Promise<void> => {};
const temporaryDirectories: string[] = [];

const makeTemporaryDirectory = (): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-acquisition-'));
    temporaryDirectories.push(directory);
    return directory;
};

const makeLock = (body = FILE_BODY): CorpusLock => ({
    schema: LockSchema.Corpus,
    providers: {},
    repositories: {
        FiltersRegistry: {
            url: 'https://github.com/AdguardTeam/FiltersRegistry.git',
            rawUrl: 'https://raw.githubusercontent.com/AdguardTeam/FiltersRegistry',
            commit: COMMIT,
            files: [{
                path: FILE_PATH,
                bytes: body.length,
                sha256: createHash('sha256').update(body).digest('hex'),
                role: CorpusFileRole.AdGuardIntermediate,
            }],
        },
    },
});

const makeUboLock = (entryBody: string, dependencyBody = 'export const value = 1;\n'): UboDifferentialLock => {
    const files = [
        ['src/js/static-filtering-parser.js', entryBody, CorpusFileRole.UboModule],
        ['src/js/dependency.js', dependencyBody, CorpusFileRole.UboModule],
        ['LICENSE.txt', 'Synthetic test license.\n', CorpusFileRole.UboLicense],
    ] as const;

    return {
        schema: LockSchema.UboDifferential,
        repositories: {
            uBO: {
                url: 'https://github.com/gorhill/uBlock.git',
                rawUrl: 'https://raw.githubusercontent.com/gorhill/uBlock',
                commit: COMMIT,
                entry: 'src/js/static-filtering-parser.js',
                files: files.map(([filePath, text, role]) => ({
                    path: filePath,
                    bytes: Buffer.byteLength(text),
                    sha256: createHash('sha256').update(text).digest('hex'),
                    role,
                })),
            },
            uAssets: {
                url: 'https://github.com/uBlockOrigin/uAssets.git',
                rawUrl: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets',
                commit: COMMIT,
                files: [],
            },
        },
    };
};

const successfulTransport = (body = FILE_BODY): AcquisitionTransport => ({
    request: vi.fn(async () => ({ status: 200, body })),
});

const uboSource = (url: string, entry: string, dependency = 'export const value = 1;\n'): string => {
    if (url.endsWith('static-filtering-parser.js')) {
        return entry;
    }
    if (url.endsWith('dependency.js')) {
        return dependency;
    }
    return 'Synthetic test license.\n';
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('corpus acquisition', () => {
    it('produces identical manifests and uses a verified warm cache', async () => {
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        const transport = successfulTransport();
        const options = {
            lock: makeLock(),
            cacheRoot,
            transport,
            sleep,
        };

        const cold = await CorpusAcquisition.acquire(options);
        const firstManifest = readFileSync(cold.manifestPath!);
        const warm = await CorpusAcquisition.acquire(options);
        const secondManifest = readFileSync(warm.manifestPath!);

        expect(cold.status).toBe(OperationStatus.Passed);
        expect(cold.state).toBe(AcquisitionCacheState.Cold);
        expect(warm.status).toBe(OperationStatus.Passed);
        expect(warm.state).toBe(AcquisitionCacheState.Warm);
        expect(secondManifest.equals(firstManifest)).toBe(true);
        expect(transport.request).toHaveBeenCalledTimes(1);
        expect(warm.manifest.files).toHaveLength(1);
    });

    it('refuses a tampered cached file without downloading a replacement', async () => {
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        const transport = successfulTransport();
        const options = {
            lock: makeLock(),
            cacheRoot,
            transport,
            sleep,
        };
        const acquired = await CorpusAcquisition.acquire(options);
        const cachedPath = path.join(
            acquired.cacheDirectory!,
            'repositories',
            'FiltersRegistry',
            FILE_PATH,
        );
        writeFileSync(cachedPath, 'tampered');

        const verified = await CorpusAcquisition.verify({ lock: makeLock(), cacheRoot });
        const reacquired = await CorpusAcquisition.acquire(options);

        expect(verified.status).toBe(OperationStatus.Failed);
        expect(verified.error).toMatch(/sha256|Tampered/i);
        expect(reacquired.status).toBe(OperationStatus.Failed);
        expect(transport.request).toHaveBeenCalledTimes(1);
        expect(readFileSync(cachedPath, 'utf8')).toBe('tampered');
    });

    it('confines repository keys before file writes and sparse deletion', async () => {
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        const lock = makeLock();
        const repository = lock.repositories.FiltersRegistry;
        lock.repositories = { '../../escaped': repository };
        const transport: AcquisitionTransport = {
            ...successfulTransport(),
            sparseCheckout: vi.fn(),
        };

        const result = await CorpusAcquisition.acquire({
            lock,
            cacheRoot,
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/repository|confinement|outside/i);
        expect(transport.request).not.toHaveBeenCalled();
        expect(transport.sparseCheckout).not.toHaveBeenCalled();
        expect(existsSync(path.join(cacheRoot, 'escaped'))).toBe(false);
    });

    it('returns infra-unavailable for a cold offline cache', async () => {
        const transport: AcquisitionTransport = {
            request: vi.fn(async () => {
                throw new Error('offline');
            }),
        };

        const result = await CorpusAcquisition.acquire({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.InfraUnavailable);
        expect(result.state).toBe(AcquisitionCacheState.Cold);
        expect(result.status).not.toBe(OperationStatus.Passed);
        expect(transport.request).toHaveBeenCalledTimes(5);
    });

    it('keeps infra-unavailable when the sparse fallback is also offline', async () => {
        const transport: AcquisitionTransport = {
            request: vi.fn(async () => {
                throw new Error('offline');
            }),
            sparseCheckout: vi.fn(async () => {
                throw new Error('git offline');
            }),
        };

        const result = await CorpusAcquisition.acquire({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.InfraUnavailable);
        expect(result.status).not.toBe(OperationStatus.Passed);
        expect(transport.request).toHaveBeenCalledTimes(5);
        expect(transport.sparseCheckout).toHaveBeenCalledOnce();
    });

    it('removes partial data when downloaded content fails integrity checks', async () => {
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        const result = await CorpusAcquisition.acquire({
            lock: makeLock(),
            cacheRoot,
            transport: successfulTransport(Buffer.from('wrong content')),
            sleep,
        });
        const repositoryDirectory = path.join(
            result.cacheDirectory!,
            'repositories',
            'FiltersRegistry',
            'filters',
            'filter_2_Base',
        );

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/sha256|integrity/i);
        expect(readdirSync(repositoryDirectory)).toEqual([]);
    });

    it('retries five times and uses a 60 second timeout and optional token', async () => {
        const request = vi.fn()
            .mockResolvedValueOnce({ status: 500, body: Buffer.alloc(0) })
            .mockResolvedValueOnce({ status: 502, body: Buffer.alloc(0) })
            .mockResolvedValueOnce({ status: 503, body: Buffer.alloc(0) })
            .mockResolvedValueOnce({ status: 504, body: Buffer.alloc(0) })
            .mockResolvedValueOnce({ status: 200, body: FILE_BODY });
        const transport: AcquisitionTransport = { request };

        const result = await CorpusAcquisition.acquire({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            githubToken: 'test-token',
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(request).toHaveBeenCalledTimes(5);
        expect(request.mock.calls[0][1]).toMatchObject({
            timeoutMs: 60_000,
            headers: {
                authorization: 'Bearer test-token',
            },
        });
    });

    it('does not send a GitHub token to a non-GitHub raw host', async () => {
        const lock = makeLock();
        lock.repositories.FiltersRegistry.rawUrl = 'https://example.org/corpus';
        const transport = successfulTransport();

        const result = await CorpusAcquisition.acquire({
            lock,
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            githubToken: 'test-token',
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(transport.request).toHaveBeenCalledOnce();
        expect(vi.mocked(transport.request).mock.calls[0][1].headers).not.toHaveProperty('authorization');
    });

    it('fails immediately on 404 without retries or clone fallback', async () => {
        const sparseCheckout = vi.fn();
        const transport: AcquisitionTransport = {
            request: vi.fn(async () => ({ status: 404, body: Buffer.alloc(0) })),
            sparseCheckout,
        };

        const result = await CorpusAcquisition.acquire({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(transport.request).toHaveBeenCalledTimes(1);
        expect(sparseCheckout).not.toHaveBeenCalled();
    });

    it('uses a blobless sparse checkout after transport retries fail', async () => {
        const sparseCheckout: NonNullable<AcquisitionTransport['sparseCheckout']> = vi.fn((request) => {
            const destination = path.join(request.destination, FILE_PATH);
            rmSync(path.dirname(destination), { recursive: true, force: true });
            mkdirSync(path.dirname(destination), { recursive: true });
            writeFileSync(destination, FILE_BODY);
            return Promise.resolve();
        });
        const transport: AcquisitionTransport = {
            request: vi.fn(async () => ({ status: 503, body: Buffer.alloc(0) })),
            sparseCheckout,
        };

        const result = await CorpusAcquisition.acquire({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(transport.request).toHaveBeenCalledTimes(5);
        expect(sparseCheckout).toHaveBeenCalledOnce();
        expect(sparseCheckout).toHaveBeenCalledWith(expect.objectContaining({
            commit: COMMIT,
            paths: [FILE_PATH],
            filter: 'blob:none',
            sparse: true,
        }));
    });

    it('writes a candidate lock with injected latest revisions', async () => {
        const lock = makeLock();
        lock.repositories.FiltersRegistry.files = [];
        const transport: AcquisitionTransport = {
            ...successfulTransport(),
            lsRemote: vi.fn(async () => NEXT_COMMIT),
        };

        const result = await CorpusAcquisition.acquireLatest({
            lock,
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            requestedFiles: [{
                repository: 'FiltersRegistry',
                path: FILE_PATH,
                role: CorpusFileRole.AdGuardIntermediate,
            }],
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(transport.lsRemote).toHaveBeenCalledWith(lock.repositories.FiltersRegistry.url, 'HEAD');
        expect(result.candidateLock.repositories.FiltersRegistry.commit).toBe(NEXT_COMMIT);
        expect(result.candidateLock.repositories.FiltersRegistry.files[0].sha256).toBe(FILE_SHA256);
        expect(lock.repositories.FiltersRegistry.commit).toBe(COMMIT);
        expect(readFileSync(result.candidateLockPath, 'utf8')).toContain(NEXT_COMMIT);
    });
    it('places a final candidate for offline verify and emits its complete diff', async () => {
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        const lock = makeLock();
        const removedBody = Buffer.from('||removed.example.org^\n');
        const removedFile = {
            path: 'removed.txt',
            bytes: removedBody.length,
            sha256: createHash('sha256').update(removedBody).digest('hex'),
            role: CorpusFileRole.AdGuardMetadata,
        };
        lock.repositories.FiltersRegistry.files.push(removedFile);
        const nextBody = Buffer.from('||changed.example.com^\n');
        const addedBody = Buffer.from('||added.example.org^\n');
        const transport: AcquisitionTransport = {
            request: vi.fn(async (url) => ({
                status: 200,
                body: url.endsWith('added.txt') ? addedBody : nextBody,
            })),
        };

        const result = await CorpusAcquisition.acquireLatest({
            lock,
            cacheRoot,
            requestedFiles: [
                {
                    repository: 'FiltersRegistry',
                    path: FILE_PATH,
                    role: CorpusFileRole.AdGuardIntermediate,
                },
                {
                    repository: 'FiltersRegistry',
                    path: 'added.txt',
                    role: CorpusFileRole.AdGuardIntermediate,
                },
            ],
            revisions: { FiltersRegistry: NEXT_COMMIT },
            transport,
            sleep,
        });
        const offline = await CorpusAcquisition.verify({ lock: result.candidateLock, cacheRoot });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.cacheDirectory).toBe(path.join(cacheRoot, LockFile.sha256(result.candidateLock)));
        expect(offline.status).toBe(OperationStatus.Passed);
        expect(result.diff).toEqual({
            revisions: {
                added: [],
                removed: [],
                changed: [{ repository: 'FiltersRegistry', before: COMMIT, after: NEXT_COMMIT }],
            },
            files: {
                added: [expect.objectContaining({ repository: 'FiltersRegistry', path: 'added.txt' })],
                removed: [expect.objectContaining({ repository: 'FiltersRegistry', path: 'removed.txt' })],
                changed: [{
                    repository: 'FiltersRegistry',
                    path: FILE_PATH,
                    before: { bytes: FILE_BODY.length, sha256: FILE_SHA256 },
                    after: {
                        bytes: nextBody.length,
                        sha256: createHash('sha256').update(nextBody).digest('hex'),
                    },
                }],
            },
        });
    });

    it('downloads pinned roleless include inputs into a candidate at the candidate commit', async () => {
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        const lock = makeLock();
        const partsPath = 'filters/filter_2_Base/parts/extra.txt';
        const oldParts = Buffer.from('||old.example.org^\n');
        const newParts = Buffer.from('||new.example.org^\n');
        lock.repositories.FiltersRegistry.files.push({
            path: partsPath,
            bytes: oldParts.length,
            sha256: createHash('sha256').update(oldParts).digest('hex'),
        });
        const transport: AcquisitionTransport = {
            request: vi.fn(async (url) => {
                if (url.includes(NEXT_COMMIT) && url.endsWith(partsPath)) {
                    return { status: 200, body: newParts };
                }
                if (url.endsWith(FILE_PATH)) {
                    return { status: 200, body: FILE_BODY };
                }
                return { status: 404, body: Buffer.alloc(0) };
            }),
        };

        const result = await CorpusAcquisition.acquireLatest({
            lock,
            cacheRoot,
            requestedFiles: [{
                repository: 'FiltersRegistry',
                path: FILE_PATH,
                role: CorpusFileRole.AdGuardIntermediate,
            }],
            revisions: { FiltersRegistry: NEXT_COMMIT },
            transport,
            sleep,
        });
        const offline = await CorpusAcquisition.verify({ lock: result.candidateLock, cacheRoot });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.candidateLock.repositories.FiltersRegistry.files).toEqual(expect.arrayContaining([
            expect.objectContaining({
                path: partsPath,
                bytes: newParts.length,
                sha256: createHash('sha256').update(newParts).digest('hex'),
            }),
        ]));
        expect(result.candidateLock.repositories.FiltersRegistry.files
            .find((file) => file.path === partsPath)).not.toHaveProperty('role');
        expect(lock.repositories.FiltersRegistry.files
            .find((file) => file.path === partsPath)?.sha256)
            .toBe(createHash('sha256').update(oldParts).digest('hex'));
        expect(transport.request).toHaveBeenCalledWith(
            expect.stringContaining(`${NEXT_COMMIT}/${partsPath}`),
            expect.anything(),
        );
        expect(offline.status).toBe(OperationStatus.Passed);
    });

    it('rejects a revision override for a repository outside the lock', async () => {
        const transport: AcquisitionTransport = {
            ...successfulTransport(),
            lsRemote: vi.fn(async () => NEXT_COMMIT),
        };

        const result = await CorpusAcquisition.acquireLatest({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            requestedFiles: [{ repository: 'FiltersRegistry', path: FILE_PATH }],
            revisions: { FiltersRegistryTypo: NEXT_COMMIT },
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/unknown revision override/i);
        expect(transport.lsRemote).not.toHaveBeenCalled();
        expect(transport.request).not.toHaveBeenCalled();
    });

    it('refreshes a pinned Diff-Path from the downloaded platform reference', async () => {
        const referenceBody = Buffer.from([
            '! Checksum: changed',
            '! Diff-Path: ../patches/2/2-s-1797005619-3600.patch',
            '! Title: AdGuard Base',
            '',
        ].join('\r\n'));
        const lock = makeLock();
        lock.providers = { 'adguard-base-windows': { diffPath: '! Diff-Path: ../patches/2/2-s-1-3600.patch' } };
        const transport: AcquisitionTransport = {
            ...successfulTransport(referenceBody),
            lsRemote: vi.fn(async () => NEXT_COMMIT),
        };

        const result = await CorpusAcquisition.acquireLatest({
            lock,
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            requestedFiles: [{
                repository: 'FiltersRegistry',
                path: 'platforms/windows/filters/2.txt',
                role: CorpusFileRole.AdGuardPlatform,
            }],
            revisions: { FiltersRegistry: NEXT_COMMIT },
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect((result.candidateLock as CorpusLock).providers).toEqual({
            'adguard-base-windows': { diffPath: '! Diff-Path: ../patches/2/2-s-1797005619-3600.patch' },
        });
        expect(readFileSync(result.candidateLockPath, 'utf8')).toContain('2-s-1797005619-3600.patch');
        expect(lock.providers).toEqual({
            'adguard-base-windows': { diffPath: '! Diff-Path: ../patches/2/2-s-1-3600.patch' },
        });
    });

    it('fails a candidate when the pinned Diff-Path is no longer in the reference', async () => {
        const lock = makeLock();
        lock.providers = { 'adguard-base-windows': { diffPath: '! Diff-Path: ../patches/2/2-s-1-3600.patch' } };

        const result = await CorpusAcquisition.acquireLatest({
            lock,
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            requestedFiles: [{
                repository: 'FiltersRegistry',
                path: 'platforms/windows/filters/2.txt',
                role: CorpusFileRole.AdGuardPlatform,
            }],
            revisions: { FiltersRegistry: NEXT_COMMIT },
            transport: successfulTransport(),
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/diff-path/i);
    });

    it('stops immediately when the transport refuses the network', async () => {
        const sleepSpy = vi.fn(async () => {});

        const result = await CorpusAcquisition.acquire({
            lock: makeLock(),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport: new OfflineAcquisitionTransport(),
            sleep: sleepSpy,
        });

        expect(result.status).toBe(OperationStatus.InfraUnavailable);
        expect(sleepSpy).not.toHaveBeenCalled();
    });

    it('verifies the acquisition manifest alongside the cached bytes', async () => {
        const cacheRoot = path.join(makeTemporaryDirectory(), 'cache');
        const lock = makeLock();
        const acquired = await CorpusAcquisition.acquire({
            lock,
            cacheRoot,
            transport: successfulTransport(),
            sleep,
        });
        rmSync(acquired.manifestPath);
        const missing = await CorpusAcquisition.verify({ lock, cacheRoot });
        writeFileSync(acquired.manifestPath, '{"schema":"tampered"}\n');
        const tampered = await CorpusAcquisition.verify({ lock, cacheRoot });

        expect(acquired.status).toBe(OperationStatus.Passed);
        expect(missing.status).toBe(OperationStatus.InfraUnavailable);
        expect(missing.error).toMatch(/manifest/i);
        expect(tampered.status).toBe(OperationStatus.Failed);
        expect(tampered.error).toMatch(/manifest/i);
    });
});

describe('uBO static closure acquisition', () => {
    it('acquires and checks a relative static import closure', async () => {
        const lock = makeUboLock("import { value } from './dependency.js';\nexport const parser = value;\n");
        const transport: AcquisitionTransport = {
            request: vi.fn(async (url) => {
                const file = lock.repositories.uBO.files.find((candidate) => url.endsWith(candidate.path));
                if (!file) {
                    return { status: 404, body: Buffer.alloc(0) };
                }
                const entry = "import { value } from './dependency.js';\nexport const parser = value;\n";
                return { status: 200, body: Buffer.from(uboSource(url, entry)) };
            }),
        };

        const result = await CorpusAcquisition.acquireUboStaticClosure({
            lock,
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(transport.request).toHaveBeenCalledTimes(3);
    });

    it.each([
        ['.foo', 'src/js/.foo'],
        ['.../foo', 'src/js/.../foo'],
        ['./dependency', 'src/js/dependency'],
    ])('rejects invalid or directory-only module specifier %s', async (specifier, resolvedPath) => {
        const entry = `import { value } from '${specifier}';\nexport const parser = value;\n`;
        const lock = makeUboLock(entry);
        lock.repositories.uBO.files[1].path = resolvedPath;
        const transport: AcquisitionTransport = {
            request: vi.fn(async (url) => {
                if (url.endsWith('static-filtering-parser.js')) {
                    return { status: 200, body: Buffer.from(entry) };
                }
                if (url.endsWith('LICENSE.txt')) {
                    return { status: 200, body: Buffer.from('Synthetic test license.\n') };
                }
                return { status: 200, body: Buffer.from('export const value = 1;\n') };
            }),
        };

        const result = await CorpusAcquisition.acquireUboStaticClosure({
            lock,
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/module specifier|relative.*file/i);
    });

    it('refuses any dynamic import in the static closure', async () => {
        const entry = "export const parser = 1;\nconst load = () => import('./dependency.js');\n";
        const transport: AcquisitionTransport = {
            request: vi.fn(async (url) => {
                return { status: 200, body: Buffer.from(uboSource(url, entry)) };
            }),
        };

        const result = await CorpusAcquisition.acquireUboStaticClosure({
            lock: makeUboLock(entry),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/dynamic import/i);
    });

    it('rejects a comment-separated dynamic import', async () => {
        const entry = [
            "import { value } from './dependency.js';",
            "const load = () => import/* comment */('./dependency.js');",
            'export const parser = value;',
            '',
        ].join('\n');
        const transport: AcquisitionTransport = {
            request: vi.fn(async (url) => ({ status: 200, body: Buffer.from(uboSource(url, entry)) })),
        };

        const result = await CorpusAcquisition.acquireUboStaticClosure({
            lock: makeUboLock(entry),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.error).toMatch(/dynamic import/i);
    });

    it('allows import text in comments and string literals', async () => {
        const entry = [
            "import { value } from './dependency.js';",
            'const text = "import(\'./missing.js\')";',
            "// import('./missing.js')",
            'export const parser = text;',
            '',
        ].join('\n');
        const transport: AcquisitionTransport = {
            request: vi.fn(async (url) => ({ status: 200, body: Buffer.from(uboSource(url, entry)) })),
        };

        const result = await CorpusAcquisition.acquireUboStaticClosure({
            lock: makeUboLock(entry),
            cacheRoot: path.join(makeTemporaryDirectory(), 'cache'),
            transport,
            sleep,
        });

        expect(result.status).toBe(OperationStatus.Passed);
    });
});
