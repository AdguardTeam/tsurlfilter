/* eslint-disable no-await-in-loop -- Every cached file is verified sequentially in canonical order. */

import { createHash, type Hash } from 'node:crypto';
import path from 'node:path';

import { CorpusAcquisition } from '../shared/acquisition';
import { type LineRecord, LineSplitter } from '../shared/lines';
import {
    CorpusFileRole,
    type CorpusLock,
    LockFile,
    type UboDifferentialLock,
} from '../shared/lock';
import { UboProvider } from '../shared/providers/ubo-provider';

import { PerformanceUnavailableError } from './artifacts';
import type { BenchmarkCorpusFile, BenchmarkCorpusMetadata, BenchmarkSuiteMetadata } from './dataset-builder';
import { SuiteDefinitions } from './suites';

/**
 * One verified source file and its raw bytes decoded as UTF-8.
 */
export interface LoadedBenchmarkCorpusFile {
    /**
     * Content-free file identity stored in the manifest.
     */
    metadata: BenchmarkCorpusFile;

    /**
     * Locked source role used to select a line provider.
     */
    role?: CorpusFileRole;

    /**
     * Exact raw source text.
     */
    text: string;
}

/**
 * Locks returned without reading corpus contents.
 */
export interface BenchmarkCorpusLocks {
    /**
     * Benchmark list lock.
     */
    corpus: CorpusLock;

    /**
     * Sandboxed uBO parser and list lock.
     */
    ubo: UboDifferentialLock;
}

/**
 * Verified corpus and computed complete-list suites.
 */
export interface LoadedBenchmarkCorpus {
    /**
     * Benchmark and uBO locks.
     */
    locks: BenchmarkCorpusLocks;

    /**
     * Files in comprehensive-suite order.
     */
    files: LoadedBenchmarkCorpusFile[];

    /**
     * Content-free corpus identity.
     */
    metadata: BenchmarkCorpusMetadata;

    /**
     * Complete-list suites with no deduplication.
     */
    suites: {
        /**
         * Local suite.
         */
        small: BenchmarkSuiteMetadata;

        /**
         * Standard suite.
         */
        standard: BenchmarkSuiteMetadata;

        /**
         * Comprehensive suite.
         */
        comprehensive: BenchmarkSuiteMetadata;
    };
}

/**
 * Verified benchmark lock loading and suite construction.
 */
export class BenchmarkCorpus {
    /**
     * Package-relative benchmark lock path.
     */
    public static readonly lockPath = path.join('test', 'benchmarks', 'corpus.lock.json');

    /**
     * Package-relative uBO lock path.
     */
    public static readonly uboLockPath = path.join('test', 'differential', 'ubo-differential.lock.json');

    /**
     * Reads and validates both locks without reading list contents.
     *
     * @param packageRoot AGTree package root.
     *
     * @returns Validated locks.
     */
    public static async locks(packageRoot: string): Promise<BenchmarkCorpusLocks> {
        const [corpus, ubo] = await Promise.all([
            LockFile.readCorpus(path.join(packageRoot, BenchmarkCorpus.lockPath)),
            LockFile.readUbo(path.join(packageRoot, BenchmarkCorpus.uboLockPath)),
        ]);
        return { corpus, ubo };
    }

    /**
     * Loads and verifies the exact comprehensive corpus.
     *
     * @param packageRoot AGTree package root.
     * @param cacheRoot Shared verified cache root.
     *
     * @returns Canonical files and complete-list suites.
     */
    public static async load(packageRoot: string, cacheRoot: string): Promise<LoadedBenchmarkCorpus> {
        const locks = await BenchmarkCorpus.locks(packageRoot);
        const byId = new Map<string, {
            repository: string;
            commit: string;
            file: CorpusLock['repositories'][string]['files'][number];
        }>();
        for (const [repository, repositoryLock] of Object.entries(locks.corpus.repositories)) {
            for (const file of repositoryLock.files) {
                const id = BenchmarkCorpus.fileId(repository, file.path);
                if (byId.has(id)) {
                    throw new Error(`Duplicate benchmark corpus id: ${id}`);
                }
                byId.set(id, { repository, commit: repositoryLock.commit, file });
            }
        }
        const expected = new Set<string>(SuiteDefinitions.comprehensive);
        if (byId.size !== expected.size || [...byId.keys()].some((id) => !expected.has(id))) {
            throw new Error('Benchmark lock must contain exactly the 45 comprehensive lists');
        }
        const files: LoadedBenchmarkCorpusFile[] = [];
        const corpusHash = createHash('sha256');
        for (const id of SuiteDefinitions.comprehensive) {
            const source = byId.get(id)!;
            const body = await CorpusAcquisition.readVerifiedFile({
                lock: locks.corpus,
                cacheRoot,
                repository: source.repository,
                path: source.file.path,
            });
            const text = body.toString('utf8');
            const metadata: BenchmarkCorpusFile = {
                id,
                repository: source.repository,
                commit: source.commit,
                path: source.file.path,
                bytes: body.length,
                lines: LineSplitter.split(text).length,
                sha256: source.file.sha256,
                filterId: SuiteDefinitions.filterId(id),
            };
            BenchmarkCorpus.hashFile(corpusHash, metadata, body);
            files.push({ metadata, role: source.file.role, text });
        }
        const metadata: BenchmarkCorpusMetadata = {
            lockSha256: LockFile.sha256(locks.corpus),
            uboLockSha256: LockFile.sha256(locks.ubo),
            sha256: corpusHash.digest('hex'),
            files: files.map((file) => file.metadata),
        };
        return {
            locks,
            files,
            metadata,
            suites: {
                small: BenchmarkCorpus.suite(SuiteDefinitions.small, files),
                standard: BenchmarkCorpus.suite(SuiteDefinitions.standard, files),
                comprehensive: BenchmarkCorpus.suite(SuiteDefinitions.comprehensive, files),
            },
        };
    }

    /**
     * Resolves a verified cache path from a validated lock.
     *
     * @param lock Validated corpus lock.
     * @param cacheRoot Shared cache root.
     * @param repository Repository key.
     * @param filePath Repository-relative file path.
     *
     * @returns Absolute cached file path.
     */
    public static cachePath(
        lock: CorpusLock | UboDifferentialLock,
        cacheRoot: string,
        repository: string,
        filePath: string,
    ): string {
        const lockedRepository = lock.repositories[repository];
        if (!lockedRepository?.files.some((file) => file.path === filePath)) {
            throw new PerformanceUnavailableError(`File is not present in the lock: ${repository}/${filePath}`);
        }
        return path.join(cacheRoot, LockFile.sha256(lock), 'repositories', repository, filePath);
    }

    /**
     * Creates provider records for one loaded source file.
     *
     * @param file Verified source file.
     *
     * @returns Parser-only records with condition and hint provenance.
     */
    public static records(file: LoadedBenchmarkCorpusFile): LineRecord[] {
        if (file.role === CorpusFileRole.UboList) {
            return UboProvider.logicalLines({
                file: file.metadata.id,
                text: file.text,
                keptRanges: undefined,
            });
        }
        return LineSplitter.withProvenance(file.metadata.id, file.text);
    }

    /**
     * Maps a locked repository path to its stable suite identifier.
     *
     * @param repository Repository key.
     * @param filePath Repository-relative path.
     *
     * @returns Stable corpus identifier.
     */
    private static fileId(repository: string, filePath: string): string {
        if (repository === 'FiltersRegistry') {
            if (filePath === 'filters/filter_2_Base/filter.txt') {
                return 'ag-inter/Base';
            }
            const windows = /^platforms\/windows\/filters\/(\d+)\.txt$/.exec(filePath);
            const names: Record<string, string> = {
                1: 'Russian',
                2: 'Base',
                3: 'TrackingProtection',
                4: 'Social',
                7: 'Japanese',
                11: 'Mobile',
                17: 'URLTracking',
                18: 'Cookies',
                19: 'Popups',
                21: 'AnnoyancesOther',
                22: 'Widgets',
                224: 'Chinese',
            };
            const name = windows ? names[windows[1]] : undefined;
            if (name) {
                return `ag-windows/${name}`;
            }
        }
        if (repository === 'uAssets' || repository === 'abp-filters-anti-cv') {
            const prefix = repository === 'uAssets' ? 'uassets' : 'abp-anti-cv';
            return `${prefix}/${filePath.replace(/\.txt$/, '')}`;
        }
        throw new Error(`Unsupported benchmark corpus file: ${repository}/${filePath}`);
    }

    /**
     * Builds one suite without deduplicating any source line.
     *
     * @param ids Suite list identifiers in benchmark order.
     * @param files Verified comprehensive files.
     *
     * @returns Suite references, counts, and combined digest.
     */
    private static suite(
        ids: readonly string[],
        files: LoadedBenchmarkCorpusFile[],
    ): BenchmarkSuiteMetadata {
        SuiteDefinitions.assertLists(ids);
        const byId = new Map(files.map((file, index) => [file.metadata.id, { file, index }]));
        const hash = createHash('sha256');
        const lists: number[] = [];
        let lines = 0;
        let bytes = 0;
        for (const id of ids) {
            const entry = byId.get(id);
            if (!entry) {
                throw new Error(`Suite list is absent from the benchmark lock: ${id}`);
            }
            lists.push(entry.index);
            lines += entry.file.metadata.lines;
            bytes += entry.file.metadata.bytes;
            BenchmarkCorpus.hashFile(hash, entry.file.metadata, Buffer.from(entry.file.text, 'utf8'));
        }
        return {
            lists, lines, bytes, sha256: hash.digest('hex'),
        };
    }

    /**
     * Adds one file identity and its raw bytes to a combined digest.
     *
     * @param hash Destination hash.
     * @param metadata Verified file identity.
     * @param body Raw file bytes.
     */
    public static hashFile(hash: Hash, metadata: BenchmarkCorpusFile, body: Buffer): void {
        hash.update(JSON.stringify([
            metadata.id,
            metadata.repository,
            metadata.commit,
            metadata.path,
            metadata.bytes,
            metadata.sha256,
        ]));
        hash.update(body);
    }
}
