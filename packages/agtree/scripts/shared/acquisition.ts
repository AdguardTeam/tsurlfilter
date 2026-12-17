/* eslint-disable no-await-in-loop -- Sequential downloads make cache fallback and integrity checks deterministic. */

import { createHash, randomUUID } from 'node:crypto';
import {
    mkdir,
    readFile,
    rename,
    rm,
    writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { AcquisitionError } from './acquisition-error';
import {
    type CorpusFileRequest,
    CorpusFileRole,
    corpusLockSchema,
    type DifferentialLock,
    type LockedFile,
    type LockedRepository,
    LockFile,
    LockSchema,
    repositoryNameSchema,
    type UboDifferentialLock,
    uboDifferentialLockSchema,
} from './lock';
import { OperationStatus } from './status';
import { type AcquisitionTransport, type SparseCheckoutRequest } from './transport';
import { TransportUnavailableError } from './transport-error';

export {
    type AcquisitionRequestOptions,
    type AcquisitionResponse,
    type AcquisitionTransport,
    type SparseCheckoutRequest,
} from './transport';

const REQUEST_TIMEOUT_MS = 60_000;
const REQUEST_ATTEMPTS = 5;
const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Cache use observed during acquisition.
 */
export enum AcquisitionCacheState {
    Cold = 'cold',
    Warm = 'warm',
    Mixed = 'mixed',
}

/**
 * Repository metadata stored in a corpus manifest.
 */
export interface CorpusManifestRepository {
    /**
     * Repository Git URL.
     */
    url: string;

    /**
     * Locked commit SHA.
     */
    commit: string;

    /**
     * Parser entry path, if applicable.
     */
    entry?: string;
}

/**
 * File metadata stored in a corpus manifest.
 */
export type CorpusManifestFile = LockedFile & {
    /**
     * Repository key for this file.
     */
    repository: string;
};

/**
 * Stable description of acquired bytes.
 */
export interface CorpusManifest {
    /**
     * Manifest format identifier.
     */
    schema: 'agtree-corpus-manifest/1';

    /**
     * SHA-256 of the serialized lock.
     */
    lockSha256: string;

    /**
     * Repository metadata keyed by repository name.
     */
    repositories: Record<string, CorpusManifestRepository>;

    /**
     * Acquired file metadata.
     */
    files: CorpusManifestFile[];
}

/**
 * Acquisition or verification outcome.
 */
export interface AcquisitionResult {
    /**
     * Public operation status.
     */
    status: OperationStatus;

    /**
     * Cache use observed during the operation.
     */
    state: AcquisitionCacheState;

    /**
     * Lock-specific cache directory.
     */
    cacheDirectory: string;

    /**
     * Manifest file path.
     */
    manifestPath: string;

    /**
     * Manifest derived from the lock.
     */
    manifest: CorpusManifest;

    /**
     * Error detail, if the operation failed.
     */
    error?: string;
}

/**
 * Repository revision added or removed in a candidate lock.
 */
export interface CorpusAcquisitionDiffRevision {
    /**
     * Repository key.
     */
    repository: string;

    /**
     * Added or removed commit SHA.
     */
    commit: string;
}

/**
 * Repository revision changed in a candidate lock.
 */
export interface CorpusAcquisitionDiffRevisionChange {
    /**
     * Repository key.
     */
    repository: string;

    /**
     * Pinned commit SHA.
     */
    before: string;

    /**
     * Candidate commit SHA.
     */
    after: string;
}

/**
 * Revision differences between two locks.
 */
export interface CorpusAcquisitionDiffRevisions {
    /**
     * Repositories present only in the candidate lock.
     */
    added: CorpusAcquisitionDiffRevision[];

    /**
     * Repositories present only in the pinned lock.
     */
    removed: CorpusAcquisitionDiffRevision[];

    /**
     * Repositories with different commit SHAs.
     */
    changed: CorpusAcquisitionDiffRevisionChange[];
}

/**
 * File added or removed in a candidate lock.
 */
export type CorpusAcquisitionDiffFile = LockedFile & {
    /**
     * Repository key for this file.
     */
    repository: string;
};

/**
 * File size and content digest.
 */
export interface CorpusAcquisitionDiffDigest {
    /**
     * File size in bytes.
     */
    bytes: number;

    /**
     * File content SHA-256.
     */
    sha256: string;
}

/**
 * File content changed in a candidate lock.
 */
export interface CorpusAcquisitionDiffFileChange {
    /**
     * Repository key.
     */
    repository: string;

    /**
     * Repository-relative file path.
     */
    path: string;

    /**
     * Pinned file digest.
     */
    before: CorpusAcquisitionDiffDigest;

    /**
     * Candidate file digest.
     */
    after: CorpusAcquisitionDiffDigest;
}

/**
 * File differences between two locks.
 */
export interface CorpusAcquisitionDiffFiles {
    /**
     * Files present only in the candidate lock.
     */
    added: CorpusAcquisitionDiffFile[];

    /**
     * Files present only in the pinned lock.
     */
    removed: CorpusAcquisitionDiffFile[];

    /**
     * Files with different sizes or content hashes.
     */
    changed: CorpusAcquisitionDiffFileChange[];
}

/**
 * Added, removed, and changed entries between two locks.
 */
export interface CorpusAcquisitionDiff {
    /**
     * Repository revision differences.
     */
    revisions: CorpusAcquisitionDiffRevisions;

    /**
     * File differences.
     */
    files: CorpusAcquisitionDiffFiles;
}

/**
 * Latest-mode outcome. The source lock is never changed.
 */
export interface LatestAcquisitionResult extends AcquisitionResult {
    /**
     * Validated candidate lock.
     */
    candidateLock: DifferentialLock;

    /**
     * Candidate lock file path.
     */
    candidateLockPath: string;

    /**
     * Differences between the source and candidate locks.
     */
    diff: CorpusAcquisitionDiff;
}

/**
 * Shared acquisition options.
 */
export interface AcquisitionOptions {
    /**
     * Validated source lock.
     */
    lock: DifferentialLock;

    /**
     * Shared cache root.
     */
    cacheRoot: string;

    /**
     * Injected network and Git transport.
     */
    transport: AcquisitionTransport;

    /**
     * Optional GitHub access token.
     */
    githubToken?: string;

    /**
     * Optional backoff delay function.
     */
    sleep?: (milliseconds: number) => Promise<void>;
}

/**
 * Latest acquisition options.
 */
export interface LatestAcquisitionOptions extends AcquisitionOptions {
    /**
     * Files requested from each repository.
     */
    requestedFiles: CorpusFileRequest[];

    /**
     * Exact revision overrides keyed by repository name.
     */
    revisions?: Record<string, string>;

    /**
     * Whether to discover the uBO parser static import closure.
     */
    discoverUboClosure?: boolean;
}

/**
 * Verified cache and pinned upstream acquisition.
 */
export class CorpusAcquisition {
    /**
     * Returns the platform cache root without creating it.
     *
     * @param environment Process environment.
     *
     * @returns Cache root containing lock-specific directories.
     */
    public static defaultCacheRoot(environment: NodeJS.ProcessEnv = process.env): string {
        if (environment.XDG_CACHE_HOME) {
            return path.join(environment.XDG_CACHE_HOME, 'agtree-differential');
        }
        return path.join(PACKAGE_ROOT, 'node_modules', '.cache', 'agtree-differential');
    }

    /**
     * Acquires every locked file and writes a deterministic manifest.
     *
     * @param options Lock, cache, and injected transport.
     *
     * @returns Acquisition outcome.
     */
    public static async acquire(options: AcquisitionOptions): Promise<AcquisitionResult> {
        const cacheDirectory = CorpusAcquisition.cacheDirectory(options.cacheRoot, options.lock);
        const manifestPath = path.join(cacheDirectory, 'manifest.json');
        let cached = 0;
        let downloaded = 0;
        try {
            if (CorpusAcquisition.lockedFiles(options.lock).length === 0) {
                throw new AcquisitionError('The lock contains no files', OperationStatus.Failed);
            }
            for (const [repositoryName, repository] of Object.entries(options.lock.repositories)) {
                if (repository.files.length === 0) {
                    continue;
                }
                let cloned = false;
                for (const file of repository.files) {
                    try {
                        await CorpusAcquisition.readVerifiedFile({
                            lock: options.lock,
                            cacheRoot: options.cacheRoot,
                            repository: repositoryName,
                            path: file.path,
                        });
                        cached += 1;
                        continue;
                    } catch (error) {
                        if (CorpusAcquisition.errorStatus(error) !== OperationStatus.InfraUnavailable) {
                            throw error;
                        }
                    }
                    try {
                        await CorpusAcquisition.downloadFile(
                            cacheDirectory,
                            repositoryName,
                            repository,
                            file,
                            options,
                        );
                        downloaded += 1;
                    } catch (error) {
                        if (CorpusAcquisition.errorStatus(error) !== OperationStatus.InfraUnavailable
                            || !options.transport.sparseCheckout || cloned) {
                            throw error;
                        }
                        cloned = true;
                        try {
                            downloaded += await CorpusAcquisition.sparseFallback(
                                cacheDirectory,
                                repositoryName,
                                repository,
                                options,
                            );
                        } catch (fallbackError) {
                            if (fallbackError instanceof AcquisitionError
                                && fallbackError.status === OperationStatus.Failed) {
                                throw fallbackError;
                            }
                            throw error;
                        }
                        break;
                    }
                }
            }
            const manifest = CorpusAcquisition.makeManifest(options.lock);
            await CorpusAcquisition.writeAtomic(manifestPath, `${JSON.stringify(manifest, null, 4)}\n`);
            return {
                status: OperationStatus.Passed,
                state: CorpusAcquisition.cacheState(cached, downloaded),
                cacheDirectory,
                manifestPath,
                manifest,
            };
        } catch (error) {
            return {
                status: CorpusAcquisition.errorStatus(error),
                state: CorpusAcquisition.cacheState(cached, downloaded),
                cacheDirectory,
                manifestPath,
                manifest: CorpusAcquisition.makeManifest(options.lock),
                error: CorpusAcquisition.errorMessage(error),
            };
        }
    }

    /**
     * Verifies every cached byte without network access.
     *
     * @param options Lock and cache root. Transport is optional and unused.
     *
     * @returns Verification outcome.
     */
    public static async verify(
        options: Pick<AcquisitionOptions, 'lock' | 'cacheRoot'> & Partial<AcquisitionOptions>,
    ): Promise<AcquisitionResult> {
        const cacheDirectory = CorpusAcquisition.cacheDirectory(options.cacheRoot, options.lock);
        const manifestPath = path.join(cacheDirectory, 'manifest.json');
        try {
            const files = CorpusAcquisition.lockedFiles(options.lock);
            if (files.length === 0) {
                throw new AcquisitionError('The lock contains no files', OperationStatus.Failed);
            }
            for (const file of files) {
                await CorpusAcquisition.readVerifiedFile({
                    lock: options.lock,
                    cacheRoot: options.cacheRoot,
                    repository: file.repository,
                    path: file.path,
                });
            }
            await CorpusAcquisition.verifyManifest(manifestPath, options.lock);
            return {
                status: OperationStatus.Passed,
                state: AcquisitionCacheState.Warm,
                cacheDirectory,
                manifestPath,
                manifest: CorpusAcquisition.makeManifest(options.lock),
            };
        } catch (error) {
            return {
                status: CorpusAcquisition.errorStatus(error),
                state: AcquisitionCacheState.Cold,
                cacheDirectory,
                manifestPath,
                manifest: CorpusAcquisition.makeManifest(options.lock),
                error: CorpusAcquisition.errorMessage(error),
            };
        }
    }

    /**
     * Reads one corpus file after checking its locked size and SHA-256.
     *
     * @param options Lock and file identity.
     * @param options.lock Validated lock.
     * @param options.cacheRoot Shared cache root.
     * @param options.repository Repository name.
     * @param options.path Locked file path.
     *
     * @returns Verified file bytes.
     */
    public static async readVerifiedFile(options: {
        lock: DifferentialLock;
        cacheRoot: string;
        repository: string;
        path: string;
    }): Promise<Buffer> {
        const repository = options.lock.repositories[options.repository];
        const file = repository?.files.find((candidate) => candidate.path === options.path);
        if (!repository || !file) {
            throw new AcquisitionError(
                `File is not present in the lock: ${options.repository}/${options.path}`,
                OperationStatus.Failed,
            );
        }
        const filePath = CorpusAcquisition.filePath(
            CorpusAcquisition.cacheDirectory(options.cacheRoot, options.lock),
            options.repository,
            file.path,
        );
        let body: Buffer;
        try {
            body = await readFile(filePath);
        } catch (error) {
            if (CorpusAcquisition.isNodeError(error) && error.code === 'ENOENT') {
                throw new AcquisitionError(
                    `Cached file is unavailable: ${options.path}`,
                    OperationStatus.InfraUnavailable,
                );
            }
            throw new AcquisitionError(
                `Cannot read cached file ${options.path}: ${CorpusAcquisition.errorMessage(error)}`,
                OperationStatus.Failed,
            );
        }
        CorpusAcquisition.verifyBytes(body, file, options.path);
        return body;
    }

    /**
     * Checks the stored manifest against the pinned lock.
     *
     * @param manifestPath Manifest file path.
     * @param lock Validated lock.
     *
     * @throws If the manifest is missing or does not describe the locked corpus.
     */
    private static async verifyManifest(manifestPath: string, lock: DifferentialLock): Promise<void> {
        let body: string;
        try {
            body = await readFile(manifestPath, 'utf8');
        } catch (error) {
            if (CorpusAcquisition.isNodeError(error) && error.code === 'ENOENT') {
                throw new AcquisitionError(
                    'Acquisition manifest is missing; run corpus:acquire first',
                    OperationStatus.InfraUnavailable,
                );
            }
            throw new AcquisitionError(
                `Cannot read acquisition manifest: ${CorpusAcquisition.errorMessage(error)}`,
                OperationStatus.Failed,
            );
        }
        const expected = `${JSON.stringify(CorpusAcquisition.makeManifest(lock), null, 4)}\n`;
        if (body !== expected) {
            throw new AcquisitionError(
                'Acquisition manifest does not match the pinned lock',
                OperationStatus.Failed,
            );
        }
    }

    /**
     * Resolves HEAD, downloads requested files, and writes a separate candidate lock.
     *
     * @param options Source lock, requested files, and injected transport.
     *
     * @returns Candidate outcome. The source lock remains unchanged.
     */
    public static async acquireLatest(options: LatestAcquisitionOptions): Promise<LatestAcquisitionResult> {
        const candidateLock = JSON.parse(JSON.stringify(options.lock)) as DifferentialLock;
        const rolelessRequests: CorpusFileRequest[] = [];
        for (const [name, repository] of Object.entries(options.lock.repositories)) {
            for (const file of repository.files) {
                if (!file.role) {
                    rolelessRequests.push({
                        repository: name,
                        path: file.path,
                    });
                }
            }
        }
        for (const repository of Object.values(candidateLock.repositories)) {
            repository.files = [];
        }
        let cacheDirectory = CorpusAcquisition.cacheDirectory(options.cacheRoot, candidateLock);
        let stagingDirectory = CorpusAcquisition.stagingDirectory(cacheDirectory);
        const candidateResult: LatestAcquisitionResult = {
            status: OperationStatus.Failed,
            state: AcquisitionCacheState.Cold,
            cacheDirectory,
            manifestPath: path.join(cacheDirectory, 'manifest.json'),
            manifest: CorpusAcquisition.makeManifest(candidateLock),
            candidateLock,
            candidateLockPath: path.join(cacheDirectory, 'candidate.lock.json'),
            diff: CorpusAcquisition.makeDiff(options.lock, candidateLock),
        };
        try {
            for (const name of Object.keys(options.revisions ?? {})) {
                if (!Object.hasOwn(candidateLock.repositories, name)) {
                    throw new AcquisitionError(
                        `Unknown revision override repository: ${name}`,
                        OperationStatus.Failed,
                    );
                }
            }
            for (const [name, repository] of Object.entries(candidateLock.repositories)) {
                const override = options.revisions?.[name];
                if (override && !/^[0-9a-f]{40}$/.test(override)) {
                    throw new AcquisitionError(`Invalid revision override for ${name}`, OperationStatus.Failed);
                }
                if (!override && !options.transport.lsRemote) {
                    throw new AcquisitionError('Latest transport cannot resolve HEAD', OperationStatus.Failed);
                }
                const commit = override ?? await options.transport.lsRemote!(repository.url, 'HEAD');
                if (!/^[0-9a-f]{40}$/.test(commit)) {
                    throw new AcquisitionError(`Invalid HEAD revision for ${name}`, OperationStatus.Failed);
                }
                repository.commit = commit;
            }
            cacheDirectory = CorpusAcquisition.cacheDirectory(options.cacheRoot, candidateLock);
            stagingDirectory = CorpusAcquisition.stagingDirectory(cacheDirectory);
            await rm(stagingDirectory, { recursive: true, force: true });
            if (options.discoverUboClosure) {
                const lock = candidateLock as UboDifferentialLock;
                const files = await CorpusAcquisition.downloadUboCandidateClosure(
                    stagingDirectory,
                    lock.repositories.uBO,
                    options,
                );
                lock.repositories.uBO.files.push(...files);
            }
            const requests = new Map<string, CorpusFileRequest>();
            for (const request of options.requestedFiles) {
                requests.set(`${request.repository}\0${request.path}`, request);
            }
            for (const request of rolelessRequests) {
                const key = `${request.repository}\0${request.path}`;
                if (!requests.has(key)) {
                    requests.set(key, request);
                }
            }
            const platformReferences: Buffer[] = [];
            for (const request of requests.values()) {
                const repository = candidateLock.repositories[request.repository];
                if (!repository) {
                    throw new AcquisitionError(
                        `Unknown requested repository: ${request.repository}`,
                        OperationStatus.Failed,
                    );
                }
                const body = await CorpusAcquisition.requestWithRetry(
                    `${repository.rawUrl}/${repository.commit}/${request.path}`,
                    options,
                );
                if (request.role === CorpusFileRole.AdGuardPlatform) {
                    platformReferences.push(body);
                }
                const file: LockedFile = {
                    path: request.path,
                    bytes: body.length,
                    sha256: createHash('sha256').update(body).digest('hex'),
                    ...(request.role ? { role: request.role } : {}),
                };
                await CorpusAcquisition.writeAtomic(
                    CorpusAcquisition.filePath(stagingDirectory, request.repository, request.path),
                    body,
                );
                repository.files.push(file);
            }
            if (platformReferences.length === 1) {
                CorpusAcquisition.refreshDiffPath(candidateLock, platformReferences[0].toString('utf8'));
            }
            for (const repository of Object.values(candidateLock.repositories)) {
                repository.files.sort((left, right) => left.path.localeCompare(right.path));
            }
            const validated = candidateLock.schema === LockSchema.Corpus
                ? corpusLockSchema.parse(candidateLock)
                : uboDifferentialLockSchema.parse(candidateLock);
            cacheDirectory = CorpusAcquisition.cacheDirectory(options.cacheRoot, validated);
            candidateResult.candidateLock = validated;
            candidateResult.cacheDirectory = cacheDirectory;
            candidateResult.candidateLockPath = path.join(cacheDirectory, 'candidate.lock.json');
            candidateResult.manifestPath = path.join(cacheDirectory, 'manifest.json');
            candidateResult.manifest = CorpusAcquisition.makeManifest(validated);
            candidateResult.diff = CorpusAcquisition.makeDiff(options.lock, validated);
            for (const file of CorpusAcquisition.lockedFiles(validated)) {
                try {
                    await CorpusAcquisition.readVerifiedFile({
                        lock: validated,
                        cacheRoot: options.cacheRoot,
                        repository: file.repository,
                        path: file.path,
                    });
                    continue;
                } catch (error) {
                    if (CorpusAcquisition.errorStatus(error) !== OperationStatus.InfraUnavailable) {
                        throw error;
                    }
                }
                const source = CorpusAcquisition.filePath(stagingDirectory, file.repository, file.path);
                const body = await readFile(source);
                CorpusAcquisition.verifyBytes(body, file, file.path);
                await CorpusAcquisition.writeAtomic(
                    CorpusAcquisition.filePath(cacheDirectory, file.repository, file.path),
                    body,
                );
            }
            await CorpusAcquisition.writeAtomic(candidateResult.candidateLockPath, LockFile.stringify(validated));
            await CorpusAcquisition.writeAtomic(
                candidateResult.manifestPath,
                `${JSON.stringify(candidateResult.manifest, null, 4)}\n`,
            );
            candidateResult.status = OperationStatus.Passed;
        } catch (error) {
            candidateResult.status = CorpusAcquisition.errorStatus(error);
            candidateResult.error = CorpusAcquisition.errorMessage(error);
        } finally {
            await rm(stagingDirectory, { recursive: true, force: true });
        }
        return candidateResult;
    }

    /**
     * Acquires uBO modules and rejects anything outside a relative static closure.
     *
     * @param options UBO lock, cache, and injected transport.
     *
     * @returns Acquisition outcome after closure validation.
     */
    public static async acquireUboStaticClosure(options: AcquisitionOptions): Promise<AcquisitionResult> {
        const result = await CorpusAcquisition.acquire(options);
        if (result.status !== OperationStatus.Passed) {
            return result;
        }
        return CorpusAcquisition.validateUboStaticClosure(options.lock, options.cacheRoot, result);
    }

    /**
     * Verifies cached uBO modules and their static closure without network access.
     *
     * @param options UBO lock and cache root.
     *
     * @returns Verification outcome after closure validation.
     */
    public static async verifyUboStaticClosure(
        options: Pick<AcquisitionOptions, 'lock' | 'cacheRoot'>,
    ): Promise<AcquisitionResult> {
        const result = await CorpusAcquisition.verify(options);
        if (result.status !== OperationStatus.Passed) {
            return result;
        }
        return CorpusAcquisition.validateUboStaticClosure(options.lock, options.cacheRoot, result);
    }

    /**
     * Validates the locked uBO static import closure.
     *
     * @param lock UBO lock.
     * @param cacheRoot Shared cache root.
     * @param result Successful file acquisition or verification result.
     *
     * @returns Closure validation outcome.
     */
    private static async validateUboStaticClosure(
        lock: DifferentialLock,
        cacheRoot: string,
        result: AcquisitionResult,
    ): Promise<AcquisitionResult> {
        try {
            const uboLock = lock as UboDifferentialLock;
            const repository = uboLock.repositories.uBO;
            if (uboLock.schema !== LockSchema.UboDifferential || !repository?.entry) {
                throw new AcquisitionError('A uBO lock with an entry is required', OperationStatus.Failed);
            }
            const queue = [repository.entry];
            const visited = new Set<string>();
            while (queue.length > 0) {
                const modulePath = queue.shift()!;
                if (visited.has(modulePath)) {
                    continue;
                }
                visited.add(modulePath);
                const file = repository.files.find((candidate) => candidate.path === modulePath);
                if (!file || file.role !== CorpusFileRole.UboModule) {
                    throw new AcquisitionError(`Static closure is not locked: ${modulePath}`, OperationStatus.Failed);
                }
                const body = await CorpusAcquisition.readVerifiedFile({
                    lock: uboLock,
                    cacheRoot,
                    repository: 'uBO',
                    path: modulePath,
                });
                const imports = CorpusAcquisition.moduleImports(body.toString('utf8'));
                if (imports.dynamic) {
                    throw new AcquisitionError(`Dynamic import refused in ${modulePath}`, OperationStatus.Failed);
                }
                for (const specifier of imports.specifiers) {
                    queue.push(CorpusAcquisition.resolveModulePath(modulePath, specifier));
                }
            }
            for (const file of repository.files) {
                if (file.role === CorpusFileRole.UboModule && !visited.has(file.path)) {
                    throw new AcquisitionError(
                        `Locked module is outside the static closure: ${file.path}`,
                        OperationStatus.Failed,
                    );
                }
            }
            return result;
        } catch (error) {
            return {
                ...result,
                status: CorpusAcquisition.errorStatus(error),
                error: CorpusAcquisition.errorMessage(error),
            };
        }
    }

    /**
     * Discovers and downloads a candidate uBO static import closure.
     *
     * @param stagingDirectory Candidate staging directory.
     * @param repository UBO repository with a parser entry.
     * @param options Transport options.
     *
     * @returns Locked modules and license.
     */
    private static async downloadUboCandidateClosure(
        stagingDirectory: string,
        repository: LockedRepository,
        options: AcquisitionOptions,
    ): Promise<LockedFile[]> {
        if (!repository.entry) {
            throw new AcquisitionError('A uBO parser entry is required', OperationStatus.Failed);
        }
        const files: LockedFile[] = [];
        const queue = [repository.entry];
        const visited = new Set<string>();
        while (queue.length > 0) {
            const modulePath = queue.shift()!;
            if (visited.has(modulePath)) {
                continue;
            }
            visited.add(modulePath);
            const body = await CorpusAcquisition.requestWithRetry(
                `${repository.rawUrl}/${repository.commit}/${modulePath}`,
                options,
            );
            await CorpusAcquisition.writeAtomic(
                CorpusAcquisition.filePath(stagingDirectory, 'uBO', modulePath),
                body,
            );
            files.push({
                path: modulePath,
                bytes: body.length,
                sha256: createHash('sha256').update(body).digest('hex'),
                role: CorpusFileRole.UboModule,
            });
            const imports = CorpusAcquisition.moduleImports(body.toString('utf8'));
            if (imports.dynamic) {
                throw new AcquisitionError(`Dynamic import refused in ${modulePath}`, OperationStatus.Failed);
            }
            for (const specifier of imports.specifiers) {
                queue.push(CorpusAcquisition.resolveModulePath(modulePath, specifier));
            }
        }
        const licensePath = 'LICENSE.txt';
        const license = await CorpusAcquisition.requestWithRetry(
            `${repository.rawUrl}/${repository.commit}/${licensePath}`,
            options,
        );
        await CorpusAcquisition.writeAtomic(
            CorpusAcquisition.filePath(stagingDirectory, 'uBO', licensePath),
            license,
        );
        files.push({
            path: licensePath,
            bytes: license.length,
            sha256: createHash('sha256').update(license).digest('hex'),
            role: CorpusFileRole.UboLicense,
        });
        return files;
    }

    /**
     * Downloads one file and renames its verified partial file atomically.
     *
     * @param cacheDirectory Lock cache directory.
     * @param repositoryName Lock repository name.
     * @param repository Repository lock.
     * @param file Expected file.
     * @param options Transport options.
     */
    private static async downloadFile(
        cacheDirectory: string,
        repositoryName: string,
        repository: LockedRepository,
        file: LockedFile,
        options: AcquisitionOptions,
    ): Promise<void> {
        const body = await CorpusAcquisition.requestWithRetry(
            `${repository.rawUrl}/${repository.commit}/${file.path}`,
            options,
        );
        const destination = CorpusAcquisition.filePath(cacheDirectory, repositoryName, file.path);
        const partial = CorpusAcquisition.partialPath(destination);
        await mkdir(path.dirname(destination), { recursive: true });
        await rm(partial, { force: true });
        try {
            await writeFile(partial, body, { flag: 'wx' });
            CorpusAcquisition.verifyBytes(body, file, file.path);
            await rename(partial, destination);
        } catch (error) {
            await rm(partial, { force: true });
            throw error;
        }
    }

    /**
     * Uses sparse Git checkout after raw request failures.
     *
     * @param cacheDirectory Lock cache directory.
     * @param repositoryName Lock repository name.
     * @param repository Repository lock.
     * @param options Transport options.
     *
     * @returns Number of files copied into the cache.
     */
    private static async sparseFallback(
        cacheDirectory: string,
        repositoryName: string,
        repository: LockedRepository,
        options: AcquisitionOptions,
    ): Promise<number> {
        const destination = CorpusAcquisition.sparseDirectory(cacheDirectory, repositoryName);
        const request: SparseCheckoutRequest = {
            url: repository.url,
            commit: repository.commit,
            paths: repository.files.map((file) => file.path),
            destination,
            filter: 'blob:none',
            sparse: true,
        };
        let copied = 0;
        try {
            await options.transport.sparseCheckout!(request);
            for (const file of repository.files) {
                const target = CorpusAcquisition.filePath(cacheDirectory, repositoryName, file.path);
                try {
                    const cached = await readFile(target);
                    CorpusAcquisition.verifyBytes(cached, file, file.path);
                    continue;
                } catch (error) {
                    if (CorpusAcquisition.errorStatus(error) !== OperationStatus.InfraUnavailable
                        && !(CorpusAcquisition.isNodeError(error) && error.code === 'ENOENT')) {
                        throw error;
                    }
                }
                const source = CorpusAcquisition.confinedPath(destination, file.path);
                const body = await readFile(source);
                CorpusAcquisition.verifyBytes(body, file, file.path);
                await CorpusAcquisition.writeAtomic(target, body);
                copied += 1;
            }
        } finally {
            await rm(destination, { recursive: true, force: true });
        }
        return copied;
    }

    /**
     * Requests a URL with bounded retries and exponential backoff.
     *
     * @param url Resource URL.
     * @param options Transport and retry options.
     *
     * @returns Downloaded bytes.
     */
    private static async requestWithRetry(url: string, options: AcquisitionOptions): Promise<Buffer> {
        const sleep = options.sleep ?? ((milliseconds: number) => new Promise<void>((resolve) => {
            setTimeout(resolve, milliseconds);
        }));
        let lastError: unknown;
        for (let attempt = 0; attempt < REQUEST_ATTEMPTS; attempt += 1) {
            try {
                const parsedUrl = new URL(url);
                const canAuthorize = parsedUrl.protocol === 'https:'
                    && parsedUrl.hostname === 'raw.githubusercontent.com';
                const response = await options.transport.request(url, {
                    timeoutMs: REQUEST_TIMEOUT_MS,
                    headers: {
                        'user-agent': 'agtree-differential',
                        accept: 'application/vnd.github+json',
                        ...(options.githubToken && canAuthorize
                            ? { authorization: `Bearer ${options.githubToken}` }
                            : {}),
                    },
                });
                if (response.status === 404) {
                    throw new AcquisitionError(`HTTP 404 for ${url}`, OperationStatus.Failed);
                }
                if (response.status < 200 || response.status >= 300) {
                    throw new Error(`HTTP ${response.status} for ${url}`);
                }
                return response.body;
            } catch (error) {
                if (error instanceof AcquisitionError && error.status === OperationStatus.Failed) {
                    throw error;
                }
                // A transport that refuses to reach the network by design never
                // recovers through retries, so report it immediately.
                if (error instanceof TransportUnavailableError) {
                    throw error;
                }
                lastError = error;
            }
            if (attempt < REQUEST_ATTEMPTS - 1) {
                await sleep(500 * 2 ** attempt);
            }
        }
        throw new AcquisitionError(
            `Request failed after ${REQUEST_ATTEMPTS} attempts: ${CorpusAcquisition.errorMessage(lastError)}`,
            OperationStatus.InfraUnavailable,
        );
    }

    /**
     * Writes bytes through a same-directory partial file.
     *
     * @param destination Final path.
     * @param body File contents.
     */
    private static async writeAtomic(destination: string, body: string | Buffer): Promise<void> {
        const partial = CorpusAcquisition.partialPath(destination);
        await mkdir(path.dirname(destination), { recursive: true });
        await rm(partial, { force: true });
        try {
            await writeFile(partial, body, { flag: 'wx' });
            await rename(partial, destination);
        } catch (error) {
            await rm(partial, { force: true });
            throw error;
        }
    }

    /**
     * Builds a partial path that no concurrent acquisition can collide with.
     *
     * @param destination Final path.
     *
     * @returns Unique same-directory partial path.
     */
    private static partialPath(destination: string): string {
        return `${destination}.${process.pid}-${randomUUID()}.partial`;
    }

    /**
     * Builds a candidate staging directory unique to this acquisition.
     *
     * @param cacheDirectory Candidate lock cache directory.
     *
     * @returns Unique staging directory path.
     */
    private static stagingDirectory(cacheDirectory: string): string {
        return `${cacheDirectory}.candidate.${process.pid}-${randomUUID()}.partial`;
    }

    /**
     * Replaces pinned Diff-Path headers with the downloaded reference value.
     *
     * @param lock Candidate corpus lock with one platform reference.
     * @param reference Downloaded platform reference text.
     *
     * @throws If a pinned Diff-Path cannot be read back from the reference.
     */
    private static refreshDiffPath(lock: DifferentialLock, reference: string): void {
        if (!('providers' in lock)) {
            return;
        }
        const pinned = Object.values(lock.providers).filter((configuration) => configuration.diffPath);
        if (pinned.length === 0) {
            return;
        }
        const diffPath = reference
            .split(/\r?\n/)
            .map((line) => line.trim())
            .find((line) => line.startsWith('! Diff-Path: '));
        if (!diffPath) {
            throw new AcquisitionError(
                'The downloaded platform reference has no Diff-Path header',
                OperationStatus.Failed,
            );
        }
        for (const configuration of pinned) {
            configuration.diffPath = diffPath;
        }
    }

    /**
     * Checks exact file size and SHA-256.
     *
     * @param body Downloaded or cached bytes.
     * @param file Expected lock entry.
     * @param fileId Display path.
     */
    private static verifyBytes(body: Buffer, file: LockedFile, fileId: string): void {
        const sha256 = createHash('sha256').update(body).digest('hex');
        if (body.length !== file.bytes || sha256 !== file.sha256) {
            throw new AcquisitionError(
                `Tampered or invalid file ${fileId}: expected ${file.bytes} bytes and sha256 ${file.sha256}`,
                OperationStatus.Failed,
            );
        }
    }

    /**
     * Compares pinned and candidate revisions and file content.
     *
     * @param pinned Source lock.
     * @param candidate Candidate lock.
     *
     * @returns Added, removed, and changed entries.
     */
    private static makeDiff(pinned: DifferentialLock, candidate: DifferentialLock): CorpusAcquisitionDiff {
        const diff: CorpusAcquisitionDiff = {
            revisions: { added: [], removed: [], changed: [] },
            files: { added: [], removed: [], changed: [] },
        };
        const repositoryNames = new Set([
            ...Object.keys(pinned.repositories),
            ...Object.keys(candidate.repositories),
        ]);
        for (const repository of [...repositoryNames].sort()) {
            const before = pinned.repositories[repository];
            const after = candidate.repositories[repository];
            if (!before && after) {
                diff.revisions.added.push({ repository, commit: after.commit });
            } else if (before && !after) {
                diff.revisions.removed.push({ repository, commit: before.commit });
            } else if (before && after && before.commit !== after.commit) {
                diff.revisions.changed.push({ repository, before: before.commit, after: after.commit });
            }
        }
        const beforeFiles = new Map(CorpusAcquisition.lockedFiles(pinned)
            .map((file) => [`${file.repository}\0${file.path}`, file]));
        const afterFiles = new Map(CorpusAcquisition.lockedFiles(candidate)
            .map((file) => [`${file.repository}\0${file.path}`, file]));
        const fileKeys = new Set([...beforeFiles.keys(), ...afterFiles.keys()]);
        for (const key of [...fileKeys].sort()) {
            const before = beforeFiles.get(key);
            const after = afterFiles.get(key);
            if (!before && after) {
                diff.files.added.push(after);
            } else if (before && !after) {
                diff.files.removed.push(before);
            } else if (before && after && (before.bytes !== after.bytes || before.sha256 !== after.sha256)) {
                diff.files.changed.push({
                    repository: after.repository,
                    path: after.path,
                    before: { bytes: before.bytes, sha256: before.sha256 },
                    after: { bytes: after.bytes, sha256: after.sha256 },
                });
            }
        }
        return diff;
    }

    /**
     * Builds deterministic manifest data from a lock.
     *
     * @param lock Validated lock.
     *
     * @returns Manifest data.
     */
    private static makeManifest(lock: DifferentialLock): CorpusManifest {
        const repositories: CorpusManifest['repositories'] = {};
        for (const name of Object.keys(lock.repositories).sort()) {
            const repository = lock.repositories[name];
            repositories[name] = {
                url: repository.url,
                commit: repository.commit,
                ...(repository.entry ? { entry: repository.entry } : {}),
            };
        }
        return {
            schema: 'agtree-corpus-manifest/1',
            lockSha256: LockFile.sha256(lock),
            repositories,
            files: CorpusAcquisition.lockedFiles(lock)
                .map((file) => ({ ...file }))
                .sort((left, right) => left.repository.localeCompare(right.repository)
                    || left.path.localeCompare(right.path)),
        };
    }

    /**
     * Flattens repository locks into file identities.
     *
     * @param lock Lock data.
     *
     * @returns File entries with repository names.
     */
    private static lockedFiles(lock: DifferentialLock): Array<LockedFile & { repository: string }> {
        return Object.entries(lock.repositories).flatMap(([repository, data]) => (
            data.files.map((file) => ({ ...file, repository }))
        ));
    }

    /**
     * Returns the lock-specific cache path.
     *
     * @param cacheRoot Shared cache root.
     * @param lock Lock data.
     *
     * @returns Cache directory.
     */
    private static cacheDirectory(cacheRoot: string, lock: DifferentialLock): string {
        return path.join(cacheRoot, LockFile.sha256(lock));
    }

    /**
     * Builds a safe path inside a repository cache.
     *
     * @param cacheDirectory Lock cache directory.
     * @param repository Repository name.
     * @param filePath Locked relative path.
     *
     * @returns Absolute cache path.
     */
    private static filePath(cacheDirectory: string, repository: string, filePath: string): string {
        repositoryNameSchema.parse(repository);
        const repositoriesRoot = path.resolve(cacheDirectory, 'repositories');
        const repositoryRoot = CorpusAcquisition.confinedPath(repositoriesRoot, repository);
        return CorpusAcquisition.confinedPath(repositoryRoot, filePath);
    }

    /**
     * Builds a confined sparse checkout path for recursive operations.
     *
     * @param cacheDirectory Lock cache directory.
     * @param repository Repository name.
     *
     * @returns Absolute sparse checkout path.
     */
    private static sparseDirectory(cacheDirectory: string, repository: string): string {
        repositoryNameSchema.parse(repository);
        const repositoriesRoot = path.resolve(cacheDirectory, 'repositories');
        return CorpusAcquisition.confinedPath(repositoriesRoot, `${repository}.sparse.partial`);
    }

    /**
     * Resolves one relative path and asserts that it stays inside its base.
     *
     * @param base Base directory.
     * @param relativePath Relative file or directory path.
     *
     * @returns Confined absolute path.
     */
    private static confinedPath(base: string, relativePath: string): string {
        const resolvedBase = path.resolve(base);
        const destination = path.resolve(resolvedBase, ...relativePath.split('/'));
        const relative = path.relative(resolvedBase, destination);
        if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
            throw new AcquisitionError(`Path escapes cache confinement: ${relativePath}`, OperationStatus.Failed);
        }
        return destination;
    }

    /**
     * Resolves one repository-local static module specifier.
     *
     * @param modulePath Importing module path.
     * @param specifier Static import specifier.
     *
     * @returns Normalized repository-relative module path.
     */
    private static resolveModulePath(modulePath: string, specifier: string): string {
        if ((!specifier.startsWith('./') && !specifier.startsWith('../')) || specifier.endsWith('/')) {
            throw new AcquisitionError(
                `Invalid relative module specifier in ${modulePath}: ${specifier}`,
                OperationStatus.Failed,
            );
        }
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(modulePath), specifier));
        if (resolved.startsWith('../') || path.posix.isAbsolute(resolved)) {
            throw new AcquisitionError(`Import escapes the repository: ${specifier}`, OperationStatus.Failed);
        }
        if (!path.posix.extname(resolved)) {
            throw new AcquisitionError(
                `Relative module specifier does not name a file in ${modulePath}: ${specifier}`,
                OperationStatus.Failed,
            );
        }
        return resolved;
    }

    /**
     * Extracts static relative imports and detects dynamic imports.
     *
     * @param source Module source.
     *
     * @returns Import specifiers and dynamic-import marker.
     */
    private static moduleImports(source: string): { specifiers: string[]; dynamic: boolean } {
        const sourceFile = ts.createSourceFile(
            'module.js',
            source,
            ts.ScriptTarget.Latest,
            true,
            ts.ScriptKind.JS,
        );
        const specifiers: string[] = [];
        let dynamic = false;
        for (const statement of sourceFile.statements) {
            if ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement))
                && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
                specifiers.push(statement.moduleSpecifier.text);
            }
        }
        const visit = (node: ts.Node): void => {
            if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
                dynamic = true;
            }
            ts.forEachChild(node, visit);
        };
        visit(sourceFile);
        return { specifiers, dynamic };
    }

    /**
     * Converts cache counters to a public state.
     *
     * @param cached Verified cached file count.
     * @param downloaded Newly acquired file count.
     *
     * @returns Cache state.
     */
    private static cacheState(cached: number, downloaded: number): AcquisitionCacheState {
        if (downloaded === 0 && cached > 0) {
            return AcquisitionCacheState.Warm;
        }
        if (cached > 0 && downloaded > 0) {
            return AcquisitionCacheState.Mixed;
        }
        return AcquisitionCacheState.Cold;
    }

    /**
     * Maps errors to public statuses.
     *
     * @param error Unknown error.
     *
     * @returns Public operation status.
     */
    private static errorStatus(error: unknown): OperationStatus {
        if (error instanceof AcquisitionError) {
            return error.status;
        }
        if (error instanceof TransportUnavailableError) {
            return OperationStatus.InfraUnavailable;
        }
        if (CorpusAcquisition.isNodeError(error) && error.code === 'ENOENT') {
            return OperationStatus.InfraUnavailable;
        }
        return OperationStatus.Failed;
    }

    /**
     * Converts unknown errors to safe display text.
     *
     * @param error Unknown error.
     *
     * @returns Error message.
     */
    private static errorMessage(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }

    /**
     * Narrows a Node system error.
     *
     * @param error Unknown error.
     *
     * @returns True for an object with a Node error code.
     */
    private static isNodeError(error: unknown): error is NodeJS.ErrnoException {
        return error instanceof Error && 'code' in error;
    }
}
