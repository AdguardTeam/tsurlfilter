import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { BenchmarkCorpus } from '../../scripts/perf/benchmark-corpus';
import {
    type BenchmarkCorpusFile,
    type BenchmarkDatasetManifest,
    type BenchmarkSuiteMetadata,
    DatasetBuilder,
    type DatasetRecord,
    DatasetSource,
    type GeneratedCorpusMetadata,
    UboTieScope,
} from '../../scripts/perf/dataset-builder';
import { DATASET_SCHEMA, RARE_THRESHOLD, SELECTION_LIMIT } from '../../scripts/perf/dataset-constants';
import { DatasetManifest } from '../../scripts/perf/dataset-manifest';
import { BENCHMARK_DATASET_FAMILIES, BenchmarkFamily } from '../../scripts/perf/families';
import { GeneratorSuite, SeededGenerators } from '../../scripts/shared/generators';
import { LineSplitter } from '../../scripts/shared/lines';
import {
    CorpusFileRole,
    type CorpusLock,
    LockFile,
    LockSchema,
    type UboDifferentialLock,
} from '../../scripts/shared/lock';

/**
 * Real temporary package, lock, manifest, and cache used by integrity tests.
 */
export interface FrozenFixture {
    /**
     * Temporary package root.
     */
    packageRoot: string;

    /**
     * Temporary cache root.
     */
    cacheRoot: string;

    /**
     * Validated benchmark lock.
     */
    lock: CorpusLock;

    /**
     * Validated uBO lock tied to the manifest.
     */
    uboLock: UboDifferentialLock;

    /**
     * Validated manifest before a test mutation.
     */
    manifest: BenchmarkDatasetManifest;

    /**
     * Cached source file path.
     */
    cacheFile: string;

    /**
     * Exact cached source text.
     */
    sourceText: string;
}

let generatedCache: GeneratedCorpusMetadata | undefined;

/**
 * Computes deterministic generated metadata once for all temporary fixtures.
 *
 * @returns Generated document catalog and digest.
 */
function generatedMetadata(): GeneratedCorpusMetadata {
    if (generatedCache) {
        return generatedCache;
    }
    const documents: GeneratedCorpusMetadata['documents'] = [];
    const hash = createHash('sha256');
    for (const document of SeededGenerators.generate({ seed: '20261211', suite: GeneratorSuite.Full })) {
        documents.push({
            name: document.name,
            sha256: createHash('sha256').update(document.text).digest('hex'),
            provenance: document.provenance,
        });
        hash.update(document.name);
        hash.update(document.text);
    }
    generatedCache = { documents, sha256: hash.digest('hex') };
    return generatedCache;
}

/**
 * Computes the production combined file digest for a one-file fixture.
 *
 * @param metadata Fixture file metadata.
 * @param body Exact file bytes.
 *
 * @returns Combined corpus or suite digest.
 */
function fileDigest(metadata: BenchmarkCorpusFile, body: Buffer): string {
    const hash = createHash('sha256');
    BenchmarkCorpus.hashFile(hash, metadata, body);
    return hash.digest('hex');
}

/**
 * Writes a validated temporary manifest and lock with one cached list.
 *
 * @param packageRoot Temporary package root.
 * @param source Exact cached source text or bytes.
 *
 * @returns Real fixture paths and source data.
 */
export async function writeFrozenFixture(
    packageRoot: string,
    source: string | Buffer = '! ordinary comment\n! second comment\n! ordinary comment\n',
): Promise<FrozenFixture> {
    const body = Buffer.isBuffer(source) ? source : Buffer.from(source);
    const sourceText = body.toString('utf8');
    const sourceLineCount = LineSplitter.split(sourceText).length;
    const cacheRoot = path.join(packageRoot, 'agtree-differential');
    const lock: CorpusLock = {
        schema: LockSchema.Corpus,
        repositories: {
            FiltersRegistry: {
                url: 'https://example.com/repository.git',
                rawUrl: 'https://example.com/repository',
                commit: 'a'.repeat(40),
                files: [{
                    path: 'list.txt',
                    bytes: body.length,
                    sha256: createHash('sha256').update(body).digest('hex'),
                    role: CorpusFileRole.AdGuardPlatform,
                }],
            },
        },
        providers: {},
    };
    const uboLock: UboDifferentialLock = {
        schema: LockSchema.UboDifferential,
        repositories: {
            uBO: {
                url: 'https://example.com/ubo.git',
                rawUrl: 'https://example.com/ubo',
                commit: 'c'.repeat(40),
                entry: 'index.js',
                files: [],
            },
            uAssets: {
                url: 'https://example.com/uassets.git',
                rawUrl: 'https://example.com/uassets',
                commit: 'd'.repeat(40),
                files: [],
            },
        },
    };
    const fileMetadata: BenchmarkCorpusFile = {
        id: 'test-list',
        repository: 'FiltersRegistry',
        commit: lock.repositories.FiltersRegistry.commit,
        path: 'list.txt',
        bytes: body.length,
        lines: sourceLineCount,
        sha256: lock.repositories.FiltersRegistry.files[0].sha256,
        filterId: null,
    };
    const digest = fileDigest(fileMetadata, body);
    const suite: BenchmarkSuiteMetadata = {
        lists: [0],
        lines: sourceLineCount,
        bytes: body.length,
        sha256: digest,
    };
    const generated = generatedMetadata();
    const generatedDocument = SeededGenerators.generate({ seed: '20261211', suite: GeneratorSuite.Full })
        .next().value;
    const generatedLine = LineSplitter.withProvenance(generatedDocument.name, generatedDocument.text)[0];
    const real: DatasetRecord[] = [
        {
            text: '! ordinary comment',
            family: BenchmarkFamily.Comment,
            overlays: [],
            source: DatasetSource.corpus(0, 1),
        },
        {
            text: '! second comment',
            family: BenchmarkFamily.Comment,
            overlays: [],
            source: DatasetSource.corpus(0, 2),
        },
    ];
    const synthetic: DatasetRecord[] = [{
        text: generatedLine.text,
        family: BenchmarkFamily.Invalid,
        overlays: [],
        source: DatasetSource.generated(0, generatedLine.line),
    }];
    const built = DatasetBuilder.build({
        real,
        synthetic,
        families: BENCHMARK_DATASET_FAMILIES,
        seed: '20261211',
        cap: SELECTION_LIMIT,
    });
    const manifest: BenchmarkDatasetManifest = {
        schema: DATASET_SCHEMA,
        seed: '20261211',
        cap: SELECTION_LIMIT,
        rareThreshold: RARE_THRESHOLD,
        selection: 'offline test fixture',
        note: 'offline test fixture',
        corpus: {
            lockSha256: LockFile.sha256(lock),
            uboLockSha256: LockFile.sha256(uboLock),
            sha256: digest,
            files: [fileMetadata],
        },
        generated,
        classification: {
            population: sourceLineCount,
            disputed: 0,
            disputedUnique: 0,
            overlayDisputed: 0,
            uboTieRecords: 0,
            uboTieScope: UboTieScope.BenchmarkCorpusIntersection,
            agtree: 'offline test fixture',
            heuristic: 'offline test fixture',
            ubo: uboLock.repositories.uBO.commit,
        },
        datasets: Object.fromEntries(
            Object.entries(built.datasets).map(([family, dataset]) => [family, dataset.entry]),
        ),
        suites: {
            small: { ...suite },
            standard: { ...suite },
            comprehensive: { ...suite },
        },
    };
    const benchmarkDirectory = path.join(packageRoot, 'test', 'benchmarks');
    const cacheFile = BenchmarkCorpus.cachePath(lock, cacheRoot, 'FiltersRegistry', 'list.txt');
    await Promise.all([
        mkdir(benchmarkDirectory, { recursive: true }),
        mkdir(path.dirname(cacheFile), { recursive: true }),
        mkdir(path.join(packageRoot, 'test', 'fixtures'), { recursive: true }),
        mkdir(path.join(packageRoot, 'test', 'differential'), { recursive: true }),
    ]);
    await Promise.all([
        writeFile(path.join(benchmarkDirectory, 'corpus.lock.json'), LockFile.stringify(lock)),
        writeFile(path.join(benchmarkDirectory, 'datasets.manifest.json'), DatasetManifest.stringify(manifest)),
        writeFile(
            path.join(packageRoot, BenchmarkCorpus.uboLockPath),
            LockFile.stringify(uboLock),
        ),
        writeFile(cacheFile, body),
        writeFile(path.join(packageRoot, 'test', 'fixtures', 'ag-base.txt'), '! ordinary comment\n||example.com^\n'),
    ]);
    return {
        packageRoot,
        cacheRoot,
        lock,
        uboLock,
        manifest,
        cacheFile,
        sourceText,
    };
}

/**
 * Writes a mutated manifest through the production schema and serializer.
 *
 * @param fixture Temporary fixture.
 * @param mutate Manifest mutation.
 * @param validate Whether to validate before serialization.
 */
export async function mutateManifest(
    fixture: FrozenFixture,
    mutate: (manifest: BenchmarkDatasetManifest) => void,
    validate = true,
): Promise<void> {
    const manifest = structuredClone(fixture.manifest);
    mutate(manifest);
    const serialized = validate
        ? DatasetManifest.stringify(manifest)
        : `${JSON.stringify(manifest, null, 2)}\n`;
    await writeFile(
        path.join(fixture.packageRoot, 'test', 'benchmarks', 'datasets.manifest.json'),
        serialized,
    );
}

/**
 * Writes a mutated lock and optionally updates its manifest digest.
 *
 * @param fixture Temporary fixture.
 * @param mutate Lock mutation.
 * @param updateManifestDigest Whether to retain the lock-to-manifest tie.
 */
export async function mutateLock(
    fixture: FrozenFixture,
    mutate: (lock: CorpusLock) => void,
    updateManifestDigest = false,
): Promise<void> {
    const lock = structuredClone(fixture.lock);
    mutate(lock);
    await writeFile(
        path.join(fixture.packageRoot, 'test', 'benchmarks', 'corpus.lock.json'),
        LockFile.stringify(lock),
    );
    if (updateManifestDigest) {
        await mutateManifest(fixture, (manifest) => {
            Object.assign(manifest.corpus, { lockSha256: LockFile.sha256(lock) });
        });
    }
}

/**
 * Writes a mutated uBO lock without updating its manifest digest.
 *
 * @param fixture Temporary fixture.
 * @param mutate Lock mutation.
 */
export async function mutateUboLock(
    fixture: FrozenFixture,
    mutate: (lock: UboDifferentialLock) => void,
): Promise<void> {
    const lock = structuredClone(fixture.uboLock);
    mutate(lock);
    await writeFile(
        path.join(fixture.packageRoot, BenchmarkCorpus.uboLockPath),
        LockFile.stringify(lock),
    );
}
