/* eslint-disable no-await-in-loop -- Provider files are read sequentially to verify each file before use. */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { type AcquisitionResult, CorpusAcquisition } from './acquisition';
import { AcquisitionError } from './acquisition-error';
import {
    type CorpusFileRequest,
    CorpusFileRole,
    type CorpusLock,
    type DifferentialLock,
    LockFile,
    LockSchema,
} from './lock';
import { NodeAcquisitionTransport } from './node-transport';
import { OfflineAcquisitionTransport } from './offline-transport';
import { type AdGuardFilterMetadata, type AdGuardFilterRevision, AdGuardProviderRegistry } from './providers/index';
import { OperationStatus } from './status';
import { TransportUnavailableError } from './transport-error';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_LOCK_PATH = path.join(PACKAGE_ROOT, 'test', 'differential', 'corpus.lock.json');

/**
 * Explicit corpus command line interface.
 */
export class CorpusCli {
    /**
     * Runs acquire or verify and returns a process exit code.
     *
     * @param argv Command arguments after the operation.
     * @param environment Process environment.
     *
     * @returns Zero for passed, one for failed, or two for unavailable infrastructure.
     */
    public static async main(argv: string[], environment: NodeJS.ProcessEnv): Promise<number> {
        const [operation, ...flags] = argv;
        try {
            const options = CorpusCli.parseFlags(flags);
            const lockPath = path.resolve(options.lock ?? DEFAULT_LOCK_PATH);
            const lock = await LockFile.read(lockPath);
            const cacheRoot = path.resolve(options['cache-root'] ?? CorpusAcquisition.defaultCacheRoot(environment));
            if (operation === 'acquire') {
                const result = await CorpusCli.acquire(lock, cacheRoot, options, environment);
                CorpusCli.print(result);
                return CorpusCli.exitCode(result.status);
            }
            if (operation === 'verify') {
                if (options.latest !== undefined || options.revision !== undefined) {
                    throw new Error('The verify command does not accept --latest or --revision');
                }
                const result = await CorpusCli.verify(lock, cacheRoot);
                CorpusCli.print(result);
                return CorpusCli.exitCode(result.status);
            }
            throw new Error('Use the corpus:acquire or corpus:verify package command');
        } catch (error) {
            const status = CorpusCli.errorStatus(error);
            CorpusCli.print({
                status,
                error: error instanceof Error ? error.message : String(error),
            });
            return CorpusCli.exitCode(status);
        }
    }

    /**
     * Runs pinned or candidate acquisition.
     *
     * @param lock Source lock.
     * @param cacheRoot Shared cache root.
     * @param options CLI options.
     * @param environment Process environment.
     *
     * @returns Acquisition result and summary counts.
     */
    private static async acquire(
        lock: DifferentialLock,
        cacheRoot: string,
        options: Record<string, string>,
        environment: NodeJS.ProcessEnv,
    ): Promise<AcquisitionResult & { files: number; bytes: number; candidateLockPath?: string }> {
        const transport = options.offline === undefined
            ? new NodeAcquisitionTransport()
            : new OfflineAcquisitionTransport();
        const common = {
            cacheRoot,
            transport,
            githubToken: environment.GITHUB_TOKEN,
        };
        if (options.latest === undefined) {
            if (options.revision !== undefined) {
                throw new Error('Use --latest with --revision');
            }
            const result = lock.schema === LockSchema.UboDifferential
                ? await CorpusAcquisition.acquireUboStaticClosure({ ...common, lock })
                : await CorpusAcquisition.acquire({ ...common, lock });
            return { ...result, ...CorpusCli.counts(result) };
        }
        const revisions = CorpusCli.parseRevisions(options.revision, lock);
        const result = await CorpusAcquisition.acquireLatest({
            ...common,
            lock,
            revisions,
            requestedFiles: CorpusCli.requestsFromLock(lock),
            discoverUboClosure: lock.schema === LockSchema.UboDifferential,
        });
        return {
            ...result,
            ...CorpusCli.counts(result),
            candidateLockPath: result.candidateLockPath,
        };
    }

    /**
     * Returns currently locked non-module paths for candidate acquisition.
     *
     * @param lock Source lock.
     *
     * @returns File requests in lock order.
     */
    private static requestsFromLock(lock: DifferentialLock): CorpusFileRequest[] {
        return Object.entries(lock.repositories).flatMap(([repositoryName, repository]) => {
            if (lock.schema === LockSchema.UboDifferential && repositoryName === 'uBO') {
                return [];
            }
            return repository.files.map((file) => ({
                repository: repositoryName,
                path: file.path,
                role: file.role,
            }));
        });
    }

    /**
     * Verifies cached bytes and, per lock type, either the uBO static import
     * closure or the complete AdGuard Base windows output.
     *
     * A corpus lock gets cached file digests, the acquisition manifest, and a
     * byte-for-byte comparison of the generated windows list against the pinned
     * reference. A uBO lock gets cached digests plus static closure validation.
     *
     * @param lock Source lock.
     * @param cacheRoot Shared cache root.
     *
     * @returns Verification result and summary counts.
     */
    private static async verify(
        lock: DifferentialLock,
        cacheRoot: string,
    ): Promise<AcquisitionResult & {
            files: number;
            bytes: number;
            lines?: number;
            firstDifference?: number | null;
            generatedSha256?: string;
            referenceSha256?: string;
        }> {
        if (lock.schema === LockSchema.UboDifferential) {
            const result = await CorpusAcquisition.verifyUboStaticClosure({ lock, cacheRoot });
            return { ...result, ...CorpusCli.counts(result) };
        }
        const result = await CorpusAcquisition.verify({ lock, cacheRoot });
        if (result.status !== OperationStatus.Passed) {
            return { ...result, ...CorpusCli.counts(result) };
        }
        const provider = AdGuardProviderRegistry.forLock(lock);
        const contents = new Map<CorpusFileRole, string>();
        for (const request of provider.lockRequests) {
            const body = await CorpusAcquisition.readVerifiedFile({
                lock,
                cacheRoot,
                repository: request.repository,
                path: request.path,
            });
            if (request.role) {
                contents.set(request.role, body.toString('utf8'));
            }
        }
        const intermediate = contents.get(CorpusFileRole.AdGuardIntermediate);
        const metadataText = contents.get(CorpusFileRole.AdGuardMetadata);
        const revisionText = contents.get(CorpusFileRole.AdGuardRevision);
        const reference = contents.get(CorpusFileRole.AdGuardPlatform);
        if (!intermediate || !metadataText || !revisionText || reference === undefined) {
            throw new Error('The Base lock does not contain all provider roles');
        }
        const verification = provider.verify({
            ...provider.getGenerateConfiguration(lock),
            intermediate,
            metadata: JSON.parse(metadataText) as AdGuardFilterMetadata,
            revision: JSON.parse(revisionText) as AdGuardFilterRevision,
            reference,
            sources: await CorpusCli.includeSources(lock, cacheRoot),
        });
        return {
            ...result,
            ...CorpusCli.counts(result),
            status: verification.status,
            bytes: verification.bytes,
            lines: verification.lines,
            firstDifference: verification.firstDifference,
            generatedSha256: verification.generatedSha256,
            referenceSha256: verification.referenceSha256,
            error: verification.status === OperationStatus.Failed ? 'Base windows output differs' : undefined,
        };
    }

    /**
     * Reads locked include inputs that belong to the provider source repository.
     *
     * Roleless files of the intermediate repository are the include inputs: an
     * intermediate that activates `!#include parts/name.txt` needs that file
     * locked under the same repository and relative to the intermediate path.
     *
     * @param lock Corpus lock.
     * @param cacheRoot Shared cache root.
     *
     * @returns Verified include texts keyed by repository-relative path.
     */
    private static async includeSources(
        lock: CorpusLock,
        cacheRoot: string,
    ): Promise<Record<string, string>> {
        const repository = AdGuardProviderRegistry.forLock(lock).sourceRepository;
        const sources: Record<string, string> = {};
        for (const file of lock.repositories[repository].files) {
            if (file.role) {
                continue;
            }
            const body = await CorpusAcquisition.readVerifiedFile({
                lock,
                cacheRoot,
                repository,
                path: file.path,
            });
            sources[file.path] = body.toString('utf8');
        }
        return sources;
    }

    /**
     * Parses CLI flags without starting any I/O.
     *
     * @param flags Raw flags.
     *
     * @returns Flag values. Boolean flags have an empty value.
     */
    private static parseFlags(flags: string[]): Record<string, string> {
        const options: Record<string, string> = {};
        for (let index = 0; index < flags.length; index += 1) {
            const flag = flags[index];
            if (!flag.startsWith('--')) {
                throw new Error(`Unexpected argument: ${flag}`);
            }
            const name = flag.slice(2);
            if (name === 'latest' || name === 'offline') {
                options[name] = '';
                continue;
            }
            if (!['lock', 'cache-root', 'revision'].includes(name)) {
                throw new Error(`Unknown option: ${flag}`);
            }
            const value = flags[index + 1];
            if (!value || value.startsWith('--')) {
                throw new Error(`Option requires a value: ${flag}`);
            }
            options[name] = value;
            index += 1;
        }
        return options;
    }

    /**
     * Parses exact revisions used to author a candidate lock.
     *
     * @param value Optional repository=commit pair, or one commit for a single repository.
     * @param lock Source lock.
     *
     * @returns Revision overrides by repository.
     */
    private static parseRevisions(value: string | undefined, lock: DifferentialLock): Record<string, string> {
        if (!value) {
            return {};
        }
        if (!value.includes('=')) {
            const names = Object.keys(lock.repositories);
            if (names.length !== 1) {
                throw new Error('Use repository=commit when the lock has multiple repositories');
            }
            return { [names[0]]: value };
        }
        const revisions: Record<string, string> = {};
        for (const pair of value.split(',')) {
            const separator = pair.indexOf('=');
            if (separator <= 0 || separator === pair.length - 1) {
                throw new Error(`Invalid revision override: ${pair}`);
            }
            const repository = pair.slice(0, separator);
            if (!Object.hasOwn(lock.repositories, repository)) {
                throw new Error(`Unknown repository in --revision: ${repository}`);
            }
            revisions[repository] = pair.slice(separator + 1);
        }
        return revisions;
    }

    /**
     * Summarizes manifest counts.
     *
     * @param result Acquisition result.
     *
     * @returns File and byte counts.
     */
    private static counts(result: AcquisitionResult): { files: number; bytes: number } {
        return {
            files: result.manifest.files.length,
            bytes: result.manifest.files.reduce((total, file) => total + file.bytes, 0),
        };
    }

    /**
     * Maps a command failure to a public status.
     *
     * @param error Unknown error.
     *
     * @returns The declared acquisition status, infrastructure status for
     * transport failures, and failed for everything else.
     */
    private static errorStatus(error: unknown): OperationStatus {
        if (error instanceof AcquisitionError) {
            return error.status;
        }
        if (error instanceof TransportUnavailableError) {
            return OperationStatus.InfraUnavailable;
        }
        return OperationStatus.Failed;
    }

    /**
     * Converts a public status to an exit code.
     *
     * @param status Public status.
     *
     * @returns Process exit code.
     */
    private static exitCode(status: OperationStatus): number {
        if (status === OperationStatus.Passed) {
            return 0;
        }
        return status === OperationStatus.InfraUnavailable ? 2 : 1;
    }

    /**
     * Prints one machine-readable result line.
     *
     * @param result Result data.
     */
    private static print(result: object): void {
        process.stdout.write(`${JSON.stringify(result)}\n`);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await CorpusCli.main(process.argv.slice(2), process.env);
}
