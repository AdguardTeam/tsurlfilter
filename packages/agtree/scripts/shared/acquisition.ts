/* eslint-disable no-await-in-loop -- Sequential downloads make cache fallback and integrity checks deterministic. */

import { createHash } from 'node:crypto';
import {
    mkdir,
    readFile,
    rename,
    rm,
    writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AcquisitionError } from './acquisition-error';
import {
    type CorpusFileRequest,
    CorpusFileRole,
    corpusLockSchema,
    type DifferentialLock,
    type LockedFile,
    type LockedRepository,
    LockFile,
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
 * Stable description of acquired bytes.
 */
export interface CorpusManifest {
    schema: 'agtree-corpus-manifest/1';
    lockSha256: string;
    repositories: Record<string, {
        url: string;
        commit: string;
        entry?: string;
    }>;
    files: Array<LockedFile & { repository: string }>;
}

/**
 * Acquisition or verification outcome.
 */
export interface AcquisitionResult {
    status: OperationStatus;
    state: AcquisitionCacheState;
    cacheDirectory: string;
    manifestPath: string;
    manifest: CorpusManifest;
    error?: string;
}

/**
 * Latest-mode outcome. The source lock is never changed.
 */
export interface LatestAcquisitionResult extends AcquisitionResult {
    candidateLock: DifferentialLock;
    candidateLockPath: string;
}

/**
 * Shared acquisition options.
 */
export interface AcquisitionOptions {
    lock: DifferentialLock;
    cacheRoot: string;
    transport: AcquisitionTransport;
    githubToken?: string;
    sleep?: (milliseconds: number) => Promise<void>;
}

/**
 * Latest acquisition options.
 */
export interface LatestAcquisitionOptions extends AcquisitionOptions {
    requestedFiles: CorpusFileRequest[];
    revisions?: Record<string, string>;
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
     * Resolves HEAD, downloads requested files, and writes a separate candidate lock.
     *
     * @param options Source lock, requested files, and injected transport.
     *
     * @returns Candidate outcome. The source lock remains unchanged.
     */
    public static async acquireLatest(options: LatestAcquisitionOptions): Promise<LatestAcquisitionResult> {
        const candidateLock = JSON.parse(JSON.stringify(options.lock)) as DifferentialLock;
        for (const repository of Object.values(candidateLock.repositories)) {
            repository.files = [];
        }
        const cacheDirectory = CorpusAcquisition.cacheDirectory(options.cacheRoot, candidateLock);
        const candidateLockPath = path.join(cacheDirectory, 'candidate.lock.json');
        const manifestPath = path.join(cacheDirectory, 'manifest.json');
        const candidateResult: LatestAcquisitionResult = {
            status: OperationStatus.Failed,
            state: AcquisitionCacheState.Cold,
            cacheDirectory,
            manifestPath,
            manifest: CorpusAcquisition.makeManifest(candidateLock),
            candidateLock,
            candidateLockPath,
        };
        try {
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
            for (const request of options.requestedFiles) {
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
                const file: LockedFile = {
                    path: request.path,
                    bytes: body.length,
                    sha256: createHash('sha256').update(body).digest('hex'),
                    ...(request.role ? { role: request.role } : {}),
                };
                await CorpusAcquisition.writeAtomic(
                    CorpusAcquisition.filePath(cacheDirectory, request.repository, request.path),
                    body,
                );
                repository.files.push(file);
            }
            for (const repository of Object.values(candidateLock.repositories)) {
                repository.files.sort((left, right) => left.path.localeCompare(right.path));
            }
            const validated = candidateLock.schema === corpusLockSchema.shape.schema.value
                ? corpusLockSchema.parse(candidateLock)
                : uboDifferentialLockSchema.parse(candidateLock);
            candidateResult.candidateLock = validated;
            candidateResult.manifest = CorpusAcquisition.makeManifest(validated);
            await CorpusAcquisition.writeAtomic(candidateLockPath, LockFile.stringify(validated));
            await CorpusAcquisition.writeAtomic(
                manifestPath,
                `${JSON.stringify(candidateResult.manifest, null, 4)}\n`,
            );
            candidateResult.status = OperationStatus.Passed;
        } catch (error) {
            candidateResult.status = CorpusAcquisition.errorStatus(error);
            candidateResult.error = CorpusAcquisition.errorMessage(error);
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
        const result = await CorpusAcquisition.acquire({
            ...options,
            lock: options.lock,
        });
        if (result.status !== OperationStatus.Passed) {
            return result;
        }
        try {
            const lock = options.lock as UboDifferentialLock;
            const repository = lock.repositories.uBO;
            if (lock.schema !== 'agtree-ubo-differential-lock/1' || !repository?.entry) {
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
                    lock,
                    cacheRoot: options.cacheRoot,
                    repository: 'uBO',
                    path: modulePath,
                });
                const imports = CorpusAcquisition.moduleImports(body.toString('utf8'));
                if (imports.dynamic) {
                    throw new AcquisitionError(`Dynamic import refused in ${modulePath}`, OperationStatus.Failed);
                }
                for (const specifier of imports.specifiers) {
                    if (!specifier.startsWith('.')) {
                        throw new AcquisitionError(
                            `Bare import refused in ${modulePath}: ${specifier}`,
                            OperationStatus.Failed,
                        );
                    }
                    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(modulePath), specifier));
                    if (resolved.startsWith('../') || path.posix.isAbsolute(resolved)) {
                        throw new AcquisitionError(
                            `Import escapes the repository: ${specifier}`,
                            OperationStatus.Failed,
                        );
                    }
                    queue.push(resolved);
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
        const partial = `${destination}.partial`;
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
        const destination = path.join(cacheDirectory, 'repositories', `${repositoryName}.sparse.partial`);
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
                const source = path.join(destination, ...file.path.split('/'));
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
                const response = await options.transport.request(url, {
                    timeoutMs: REQUEST_TIMEOUT_MS,
                    headers: {
                        'user-agent': 'agtree-differential',
                        accept: 'application/vnd.github+json',
                        ...(options.githubToken ? { authorization: `Bearer ${options.githubToken}` } : {}),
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
        const partial = `${destination}.partial`;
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
        return path.join(cacheDirectory, 'repositories', repository, ...filePath.split('/'));
    }

    /**
     * Extracts static relative imports and detects dynamic imports.
     *
     * @param source Module source.
     *
     * @returns Import specifiers and dynamic-import marker.
     */
    private static moduleImports(source: string): { specifiers: string[]; dynamic: boolean } {
        const specifiers: string[] = [];
        const fromPattern = /(?:^|[;\n}])\s*(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g;
        const sideEffectPattern = /(?:^|[;\n])\s*import\s*['"]([^'"]+)['"]/g;
        for (const pattern of [fromPattern, sideEffectPattern]) {
            for (const match of source.matchAll(pattern)) {
                specifiers.push(match[1] ?? match[2]);
            }
        }
        return { specifiers, dynamic: /\bimport\s*\(/.test(source) };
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
