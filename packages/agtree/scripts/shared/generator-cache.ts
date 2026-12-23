/* eslint-disable no-await-in-loop -- Files are written and verified sequentially to keep generation streaming. */

import { createHash } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import {
    lstat,
    mkdir,
    open,
    rename,
    rm,
    writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import { CorpusAcquisition } from './acquisition';
import {
    CorpusAdapterKind,
    type GeneratedCorpusCatalogEntry,
    type GeneratedCorpusDocument,
    type GeneratedCorpusProvenance,
    SyntheticSet,
    WorstCaseScale,
    WorstCaseShape,
} from './generators';
import { LineSplitter } from './lines';
import type { CorpusMetadata } from './report-metadata';

const GENERATED_CORPUS_SCHEMA = 'agtree-generated-corpus/1' as const;

/**
 * Whether generation wrote new bytes or reused verified cache bytes.
 */
export enum GeneratedCorpusCacheState {
    Cold = 'cold',
    Warm = 'warm',
}

/**
 * Source implementation identity used in the cache key.
 */
export interface GeneratedCorpusSource {
    /**
     * Stable source identifier.
     */
    id: string;

    /**
     * Exact source implementation revision.
     */
    revision: string;
}

/**
 * Shared report metadata and generation identity for one cached file.
 */
export interface GeneratedCorpusFileMetadata extends CorpusMetadata {
    /**
     * POSIX-style path relative to the generated cache directory.
     */
    path: string;

    /**
     * Exact UTF-8 byte count.
     */
    bytes: number;

    /**
     * Deterministic generation identity.
     */
    provenance: GeneratedCorpusProvenance;
}

/**
 * Deterministic manifest stored beside generated corpus files.
 */
export interface GeneratedCorpusManifest {
    /**
     * Generated cache format identifier.
     */
    schema: typeof GENERATED_CORPUS_SCHEMA;

    /**
     * Exact generation seed.
     */
    seed: string;

    /**
     * Ordered source identities included in the cache key.
     */
    sources: GeneratedCorpusSource[];

    /**
     * Generated files in deterministic iteration order.
     */
    files: GeneratedCorpusFileMetadata[];
}

/**
 * Generated cache location, source configuration, and trusted catalog.
 */
export interface GeneratedCorpusCacheOptions {
    /**
     * Shared differential corpus cache root.
     */
    cacheRoot: string;

    /**
     * Exact generation seed.
     */
    seed: string;

    /**
     * Ordered source identities included in the cache key.
     */
    sources: readonly GeneratedCorpusSource[];

    /**
     * Trusted ordered file identities supplied without reading document contents.
     */
    catalog: Iterable<GeneratedCorpusCatalogEntry> | AsyncIterable<GeneratedCorpusCatalogEntry>;
}

/**
 * Cache write inputs.
 */
export interface GeneratedCorpusCacheWriteOptions extends GeneratedCorpusCacheOptions {
    /**
     * Lazy local or wrapped external documents.
     */
    documents: Iterable<GeneratedCorpusDocument> | AsyncIterable<GeneratedCorpusDocument>;
}

/**
 * Completed cache write or reuse result.
 */
export interface GeneratedCorpusCacheResult {
    /**
     * Cold generation or verified warm reuse.
     */
    state: GeneratedCorpusCacheState;

    /**
     * Configuration-specific cache directory.
     */
    cacheDirectory: string;

    /**
     * Deterministic manifest path.
     */
    manifestPath: string;

    /**
     * Verified generated file metadata.
     */
    manifest: GeneratedCorpusManifest;
}

const generatedCorpusProvenanceSchema = z.object({
    source: z.string().min(1),
    generator: z.string().min(1),
    kind: z.nativeEnum(SyntheticSet)
        .or(z.nativeEnum(WorstCaseShape))
        .or(z.nativeEnum(CorpusAdapterKind)),
    seed: z.string().min(1),
    index: z.number().int().nonnegative(),
    scale: z.nativeEnum(WorstCaseScale).nullable(),
    origin: z.string().min(1).nullable(),
}).strict();

const generatedCorpusCatalogEntrySchema = z.object({
    name: z.string().min(1),
    provenance: generatedCorpusProvenanceSchema,
}).strict();

const generatedCorpusFileSchema = generatedCorpusCatalogEntrySchema.extend({
    path: z.string().min(1),
    bytes: z.number().int().nonnegative(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    lines: z.number().int().nonnegative(),
}).strict().superRefine((file, context) => {
    if (file.name !== file.path) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Generated corpus file name must equal its path',
        });
    }
});

const generatedCorpusSourceSchema = z.object({
    id: z.string().min(1),
    revision: z.string().min(1),
}).strict();

const generatedCorpusManifestSchema = z.object({
    schema: z.literal(GENERATED_CORPUS_SCHEMA),
    seed: z.string().min(1),
    sources: z.array(generatedCorpusSourceSchema).min(1),
    files: z.array(generatedCorpusFileSchema).min(1),
}).strict().superRefine((manifest, context) => {
    const paths = new Set<string>();
    for (const file of manifest.files) {
        if (paths.has(file.path)) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Duplicate generated corpus path: ${file.path}`,
            });
        }
        paths.add(file.path);
    }
});

/**
 * Deterministic generated files in the shared explicit corpus cache.
 */
export class GeneratedCorpusCache {
    /**
     * Returns the shared cache root without creating it.
     *
     * @param environment Process environment.
     *
     * @returns Shared acquisition and generation cache root.
     */
    public static defaultCacheRoot(environment: NodeJS.ProcessEnv = process.env): string {
        return CorpusAcquisition.defaultCacheRoot(environment);
    }

    /**
     * Streams generated documents into a configuration-specific cache.
     *
     * @param options Cache configuration, trusted catalog, and lazy documents.
     *
     * @returns Verified warm reuse or a cold atomic write result.
     */
    public static async write(options: GeneratedCorpusCacheWriteOptions): Promise<GeneratedCorpusCacheResult> {
        const cacheDirectory = GeneratedCorpusCache.cacheDirectory(options);
        const manifestPath = path.join(cacheDirectory, 'manifest.json');
        const catalog = await GeneratedCorpusCache.collectCatalog(options);
        try {
            return await GeneratedCorpusCache.verifyResultWithCatalog(options, catalog);
        } catch (error) {
            if (!GeneratedCorpusCache.isNodeError(error) || error.code !== 'ENOENT') {
                throw error;
            }
        }

        const stagingDirectory = `${cacheDirectory}.partial`;
        await rm(stagingDirectory, { recursive: true, force: true });
        await mkdir(stagingDirectory, { recursive: true });
        const files: GeneratedCorpusFileMetadata[] = [];
        const names = new Set<string>();
        try {
            for await (const document of options.documents) {
                GeneratedCorpusCache.validateRelativePath(document.name);
                if (names.has(document.name)) {
                    throw new Error(`Duplicate generated corpus path: ${document.name}`);
                }
                names.add(document.name);
                const expected = catalog[files.length];
                if (!expected || !GeneratedCorpusCache.sameIdentity(document, expected)) {
                    throw new Error(`Generated document does not match trusted catalog: ${document.name}`);
                }
                const body = Buffer.from(document.text, 'utf8');
                const stagingPath = path.join(stagingDirectory, document.name);
                await mkdir(path.dirname(stagingPath), { recursive: true });
                await writeFile(stagingPath, body, { flag: 'wx' });
                files.push({
                    name: document.name,
                    path: document.name,
                    bytes: body.length,
                    sha256: createHash('sha256').update(body).digest('hex'),
                    lines: LineSplitter.split(document.text).length,
                    provenance: { ...document.provenance },
                });
            }
            if (files.length !== catalog.length) {
                throw new Error('Generated corpus does not contain every trusted catalog entry');
            }
            const manifest: GeneratedCorpusManifest = {
                schema: GENERATED_CORPUS_SCHEMA,
                seed: options.seed,
                sources: options.sources.map((source) => ({ ...source })),
                files,
            };
            generatedCorpusManifestSchema.parse(manifest);
            await writeFile(
                path.join(stagingDirectory, 'manifest.json'),
                `${JSON.stringify(manifest, null, 4)}\n`,
                { flag: 'wx' },
            );
            await rm(cacheDirectory, { recursive: true, force: true });
            await mkdir(path.dirname(cacheDirectory), { recursive: true });
            await rename(stagingDirectory, cacheDirectory);
            return {
                state: GeneratedCorpusCacheState.Cold,
                cacheDirectory,
                manifestPath,
                manifest,
            };
        } catch (error) {
            await rm(stagingDirectory, { recursive: true, force: true });
            throw error;
        }
    }

    /**
     * Verifies cached bytes and returns their complete cache location.
     *
     * @param options Cache location, source configuration, and trusted catalog.
     *
     * @returns Verified warm cache result.
     */
    public static async verifyResult(options: GeneratedCorpusCacheOptions): Promise<GeneratedCorpusCacheResult> {
        const catalog = await GeneratedCorpusCache.collectCatalog(options);
        return GeneratedCorpusCache.verifyResultWithCatalog(options, catalog);
    }

    /**
     * Verifies every cached file without network access or generation.
     *
     * @param options Cache location, source configuration, and trusted catalog.
     *
     * @returns Verified manifest.
     */
    public static async verify(options: GeneratedCorpusCacheOptions): Promise<GeneratedCorpusManifest> {
        const catalog = await GeneratedCorpusCache.collectCatalog(options);
        return GeneratedCorpusCache.verifyWithCatalog(options, catalog);
    }

    /**
     * Verifies cached bytes with an already collected trusted catalog.
     *
     * @param options Cache location and source configuration.
     * @param catalog Trusted ordered file identities.
     *
     * @returns Verified warm cache result.
     */
    private static async verifyResultWithCatalog(
        options: GeneratedCorpusCacheOptions,
        catalog: GeneratedCorpusCatalogEntry[],
    ): Promise<GeneratedCorpusCacheResult> {
        const cacheDirectory = GeneratedCorpusCache.cacheDirectory(options);
        const manifest = await GeneratedCorpusCache.verifyWithCatalog(options, catalog);
        return {
            state: GeneratedCorpusCacheState.Warm,
            cacheDirectory,
            manifestPath: path.join(cacheDirectory, 'manifest.json'),
            manifest,
        };
    }

    /**
     * Verifies one manifest and its files with a trusted catalog.
     *
     * @param options Cache location and source configuration.
     * @param catalog Trusted ordered file identities.
     *
     * @returns Verified manifest.
     */
    private static async verifyWithCatalog(
        options: GeneratedCorpusCacheOptions,
        catalog: GeneratedCorpusCatalogEntry[],
    ): Promise<GeneratedCorpusManifest> {
        const cacheRoot = path.resolve(options.cacheRoot);
        const cacheDirectory = GeneratedCorpusCache.cacheDirectory(options);
        const manifestPath = path.join(cacheDirectory, 'manifest.json');
        const manifestBytes = await GeneratedCorpusCache.readRegularFile(
            cacheRoot,
            path.relative(cacheRoot, manifestPath),
        );
        const manifest = generatedCorpusManifestSchema.parse(
            JSON.parse(manifestBytes.toString('utf8')),
        ) as GeneratedCorpusManifest;
        if (manifest.seed !== options.seed || !isDeepStrictEqual(manifest.sources, [...options.sources])) {
            throw new Error('Generated corpus manifest does not match the requested seed or sources');
        }
        GeneratedCorpusCache.assertCatalog(manifest.files, catalog);
        for (const file of manifest.files) {
            GeneratedCorpusCache.validateRelativePath(file.path);
            const body = await GeneratedCorpusCache.readRegularFile(
                cacheRoot,
                path.relative(cacheRoot, path.join(cacheDirectory, file.path)),
            );
            const sha256 = createHash('sha256').update(body).digest('hex');
            if (body.length !== file.bytes || sha256 !== file.sha256) {
                throw new Error(`Tampered generated corpus file ${file.path}: byte count or sha256 differs`);
            }
            const lines = LineSplitter.split(body.toString('utf8')).length;
            if (lines !== file.lines) {
                throw new Error(`Tampered generated corpus file ${file.path}: line count differs`);
            }
        }
        return manifest;
    }

    /**
     * Collects and validates content-free identities from generator descriptors.
     *
     * @param options Cache configuration and descriptor catalog.
     *
     * @returns Trusted catalog with independent provenance objects.
     */
    private static async collectCatalog(
        options: GeneratedCorpusCacheOptions,
    ): Promise<GeneratedCorpusCatalogEntry[]> {
        const catalog: GeneratedCorpusCatalogEntry[] = [];
        const names = new Set<string>();
        for await (const candidate of options.catalog) {
            const entry = generatedCorpusCatalogEntrySchema.parse(candidate) as GeneratedCorpusCatalogEntry;
            GeneratedCorpusCache.validateRelativePath(entry.name);
            if (names.has(entry.name)) {
                throw new Error(`Duplicate trusted catalog path: ${entry.name}`);
            }
            if (entry.provenance.seed !== options.seed) {
                throw new Error(`Trusted catalog seed differs at ${entry.name}`);
            }
            names.add(entry.name);
            catalog.push({ name: entry.name, provenance: { ...entry.provenance } });
        }
        if (catalog.length === 0) {
            throw new Error('Trusted generated corpus catalog is empty');
        }
        return catalog;
    }

    /**
     * Compares ordered manifest identities and provenance with a trusted catalog.
     *
     * @param files Parsed manifest files.
     * @param catalog Trusted ordered file identities.
     */
    private static assertCatalog(
        files: GeneratedCorpusFileMetadata[],
        catalog: GeneratedCorpusCatalogEntry[],
    ): void {
        if (files.length !== catalog.length) {
            throw new Error('Generated corpus manifest file count differs from the trusted catalog');
        }
        for (let index = 0; index < files.length; index += 1) {
            if (!GeneratedCorpusCache.sameIdentity(files[index], catalog[index])) {
                throw new Error(`Generated corpus manifest differs from trusted catalog at index ${index}`);
            }
        }
    }

    /**
     * Compares one file name and every provenance field.
     *
     * @param actual Generated or parsed file identity.
     * @param expected Trusted catalog identity.
     *
     * @returns Whether both identities match exactly.
     */
    private static sameIdentity(
        actual: GeneratedCorpusCatalogEntry,
        expected: GeneratedCorpusCatalogEntry,
    ): boolean {
        return actual.name === expected.name && isDeepStrictEqual(actual.provenance, expected.provenance);
    }

    /**
     * Reads a regular file after checking every cache path segment for links.
     *
     * @param cacheRoot Trusted cache root boundary.
     * @param relativePath Cache-root-relative file path.
     *
     * @returns Exact cached bytes.
     */
    private static async readRegularFile(cacheRoot: string, relativePath: string): Promise<Buffer> {
        const base = path.resolve(cacheRoot);
        const absolute = path.resolve(base, relativePath);
        const confinedRelative = path.relative(base, absolute);
        if (!confinedRelative
            || confinedRelative === '..'
            || confinedRelative.startsWith(`..${path.sep}`)
            || path.isAbsolute(confinedRelative)) {
            throw new Error(`Generated corpus path escapes cache confinement: ${relativePath}`);
        }
        const segments = confinedRelative.split(path.sep);
        const identities: Array<{ path: string; stats: Stats }> = [];
        let current = base;
        for (let index = 0; index <= segments.length; index += 1) {
            const stats = await lstat(current);
            const leaf = index === segments.length;
            if (stats.isSymbolicLink()) {
                throw new Error(`Symlink refused in generated cache path: ${confinedRelative}`);
            }
            if (leaf && !stats.isFile()) {
                throw new Error(`Regular file required in generated cache path: ${confinedRelative}`);
            }
            if (!leaf && !stats.isDirectory()) {
                throw new Error(`Directory required in generated cache parent: ${confinedRelative}`);
            }
            identities.push({ path: current, stats });
            if (!leaf) {
                current = path.join(current, segments[index]);
            }
        }

        const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
        let body: Buffer;
        try {
            const openedStats = await handle.stat();
            const leafStats = identities[identities.length - 1].stats;
            if (!openedStats.isFile() || openedStats.dev !== leafStats.dev || openedStats.ino !== leafStats.ino) {
                throw new Error(`Regular file identity changed during generated cache read: ${confinedRelative}`);
            }
            body = await handle.readFile();
        } finally {
            await handle.close();
        }

        for (const identity of identities) {
            const stats = await lstat(identity.path);
            if (stats.dev !== identity.stats.dev || stats.ino !== identity.stats.ino) {
                throw new Error(`Generated cache path changed during verification: ${confinedRelative}`);
            }
        }
        return body;
    }

    /**
     * Returns the deterministic configuration-specific directory.
     *
     * @param options Cache location and source configuration.
     *
     * @returns Absolute generated cache directory.
     */
    private static cacheDirectory(options: GeneratedCorpusCacheOptions): string {
        const identity = JSON.stringify({
            schema: GENERATED_CORPUS_SCHEMA,
            seed: options.seed,
            sources: options.sources,
        });
        const key = createHash('sha256').update(identity).digest('hex');
        return path.join(path.resolve(options.cacheRoot), 'generated', key);
    }

    /**
     * Rejects absolute paths, traversal, and platform-specific separators.
     *
     * @param filePath Cache-relative POSIX path.
     */
    private static validateRelativePath(filePath: string): void {
        const valid = filePath.length > 0
            && !filePath.includes('\\')
            && !filePath.includes('\0')
            && !path.posix.isAbsolute(filePath)
            && path.posix.normalize(filePath) === filePath
            && !filePath.split('/').some((part) => part === '' || part === '.' || part === '..');
        if (!valid) {
            throw new Error(`Invalid generated corpus path: ${filePath}`);
        }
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
