import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { z } from 'zod';

/**
 * Versioned lock formats.
 */
export enum LockSchema {
    Corpus = 'agtree-corpus-lock/1',
    UboDifferential = 'agtree-ubo-differential-lock/1',
    FilterLists = 'agtree-filter-lists-lock/1',
}

/**
 * Purpose of an acquired file.
 */
export enum CorpusFileRole {
    AdGuardIntermediate = 'adguard-intermediate',
    AdGuardMetadata = 'adguard-metadata',
    AdGuardRevision = 'adguard-revision',
    AdGuardPlatform = 'adguard-platform',
    AdGuardAuthored = 'adguard-authored',
    AdGuardThirdParty = 'adguard-thirdparty',
    AbpList = 'abp-list',
    UboModule = 'ubo-module',
    UboLicense = 'ubo-license',
    UboList = 'ubo-list',
}

/**
 * Safe single-component repository key schema.
 */
export const repositoryNameSchema = z.string().regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    'Repository key must be one safe path component',
).refine(
    (value) => value !== '.' && value !== '..',
    'Repository key must be one safe path component',
);

const relativePathSchema = z.string().min(1).refine((value) => {
    if (value.includes('\\') || value.includes('\0') || value.startsWith('/')) {
        return false;
    }
    return value.split('/').every((segment) => segment && segment !== '.' && segment !== '..');
}, 'Path must be a normalized relative path');

const fileSchema = z.object({
    path: relativePathSchema,
    bytes: z.number().int().nonnegative(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    role: z.nativeEnum(CorpusFileRole).optional(),
}).strict();

const repositorySchema = z.object({
    url: z.string().url().startsWith('https://'),
    rawUrl: z.string().url().startsWith('https://'),
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    entry: relativePathSchema.optional(),
    files: z.array(fileSchema),
}).strict().superRefine((repository, context) => {
    const paths = new Set<string>();
    for (const file of repository.files) {
        if (paths.has(file.path)) {
            context.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Duplicate file path: ${file.path}`,
            });
        }
        paths.add(file.path);
    }
});

const repositoryMapSchema = z.record(repositoryNameSchema, repositorySchema);

const repositoriesSchema = repositoryMapSchema.superRefine((repositories, context) => {
    const files = Object.values(repositories).flatMap((repository) => repository.files.map((file) => file.path));
    const filterIds = new Set<number>();
    for (const filePath of files) {
        const source = /^filters\/filter_(\d+)(?:_[^/]+)?\//.exec(filePath);
        const output = /^platforms\/.+\/filters\/(\d+)\.txt$/.exec(filePath);
        for (const match of [source, output]) {
            if (match) {
                filterIds.add(Number(match[1]));
            }
        }
    }
    const hasAnnoyances = filterIds.has(14);
    const hasAnnoyancePart = [18, 19, 21, 22].some((filterId) => filterIds.has(filterId));
    if (hasAnnoyances && hasAnnoyancePart) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'List 14 cannot be locked together with lists 18, 19, 21, or 22',
        });
    }
});

const providerConfigurationSchema = z.object({
    diffPath: z.string().regex(/^! Diff-Path: [^\r\n]+$/).optional(),
}).strict();

/**
 * AdGuard and shared corpus lock schema.
 */
export const corpusLockSchema = z.object({
    schema: z.literal(LockSchema.Corpus),
    repositories: repositoriesSchema,
    providers: z.record(providerConfigurationSchema),
}).strict();

/**
 * UBO parser and list lock schema.
 */
export const uboDifferentialLockSchema = z.object({
    schema: z.literal(LockSchema.UboDifferential),
    repositories: repositoriesSchema,
}).strict().superRefine((lock, context) => {
    if (!lock.repositories.uBO?.entry || !lock.repositories.uAssets) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'uBO with an entry and uAssets are required',
        });
    }
});

/**
 * Lock schema of the complete public filter lists.
 *
 * The lists are compared line by line and are never compiled, so a list and its parts can be locked together.
 */
export const filterListsLockSchema = z.object({
    schema: z.literal(LockSchema.FilterLists),
    repositories: repositoryMapSchema,
}).strict();

/**
 * Corpus lock data.
 */
export type CorpusLock = z.infer<typeof corpusLockSchema>;

/**
 * UBO differential lock data.
 */
export type UboDifferentialLock = z.infer<typeof uboDifferentialLockSchema>;

/**
 * Public filter list lock data.
 */
export type FilterListsLock = z.infer<typeof filterListsLockSchema>;

/**
 * Any supported lock.
 */
export type DifferentialLock = CorpusLock | UboDifferentialLock | FilterListsLock;

/**
 * Repository lock data.
 */
export type LockedRepository = DifferentialLock['repositories'][string];

/**
 * Locked file data.
 */
export type LockedFile = LockedRepository['files'][number];

/**
 * A repository file requested by a provider.
 */
export interface CorpusFileRequest {
    /**
     * Repository key in the lock.
     */
    repository: string;

    /**
     * Repository-relative file path.
     */
    path: string;

    /**
     * File role used by the provider, if specified.
     */
    role?: CorpusFileRole;
}

/**
 * Lock file helpers.
 */
export class LockFile {
    /**
     * Reads a lock and selects its declared format.
     *
     * @param path Lock path.
     *
     * @returns Parsed lock.
     */
    public static async read(path: string): Promise<DifferentialLock> {
        return LockFile.parse(JSON.parse(await readFile(path, 'utf8')));
    }

    /**
     * Validates lock data with the schema that it declares.
     *
     * @param data Lock data.
     *
     * @returns Parsed lock.
     *
     * @throws Error when the lock or its schema name is not valid.
     */
    public static parse(data: unknown): DifferentialLock {
        const schema = (data as { schema?: string } | null)?.schema;
        switch (schema) {
            case LockSchema.Corpus:
                return corpusLockSchema.parse(data);
            case LockSchema.UboDifferential:
                return uboDifferentialLockSchema.parse(data);
            case LockSchema.FilterLists:
                return filterListsLockSchema.parse(data);
            default:
                throw new Error(`Unsupported lock schema: ${schema ?? 'missing'}`);
        }
    }

    /**
     * Reads and validates a corpus lock.
     *
     * @param path Lock path.
     *
     * @returns Parsed lock.
     */
    public static async readCorpus(path: string): Promise<CorpusLock> {
        return corpusLockSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    }

    /**
     * Reads and validates a uBO differential lock.
     *
     * @param path Lock path.
     *
     * @returns Parsed lock.
     */
    public static async readUbo(path: string): Promise<UboDifferentialLock> {
        return uboDifferentialLockSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    }

    /**
     * Reads and validates a lock of public filter lists.
     *
     * @param path Lock path.
     *
     * @returns Parsed lock.
     */
    public static async readFilterLists(path: string): Promise<FilterListsLock> {
        return filterListsLockSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    }

    /**
     * Serializes a lock in a stable format.
     *
     * @param lock Lock data.
     *
     * @returns JSON text with a final newline.
     */
    public static stringify(lock: DifferentialLock): string {
        return `${JSON.stringify(lock, null, 4)}\n`;
    }

    /**
     * Calculates the cache key of a lock.
     *
     * @param lock Lock data.
     *
     * @returns SHA-256 of the serialized lock.
     */
    public static sha256(lock: DifferentialLock): string {
        return createHash('sha256').update(LockFile.stringify(lock)).digest('hex');
    }
}
