import { createHash } from 'node:crypto';

import { z } from 'zod';

import {
    CorpusAdapterKind,
    type GeneratedCorpusProvenance,
    SyntheticSet,
    WorstCaseScale,
    WorstCaseShape,
} from '../shared/generators';

import { DATASET_SCHEMA, RARE_THRESHOLD, SELECTION_LIMIT } from './dataset-constants';
import { DatasetSource, DatasetSourceKind, type DatasetSourceReference } from './dataset-source';
import { BENCHMARK_DATASET_FAMILIES, BenchmarkFamily } from './families';

export { DatasetSource, DatasetSourceKind, type DatasetSourceReference } from './dataset-source';

const EMPTY_SHA256 = createHash('sha256').update('').digest('hex');
const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * One classified line used by the deterministic builder.
 */
export interface DatasetRecord {
    /**
     * Exact source text used only during generation.
     */
    text: string;

    /**
     * Consensus family, or null for a disputed line.
     */
    family: BenchmarkFamily | null;

    /**
     * Consensus overlays and provenance overlays.
     */
    overlays: BenchmarkFamily[];

    /**
     * Real or generated source identity.
     */
    source: DatasetSourceReference;
}

/**
 * Availability contract for one taxonomy slot.
 */
export enum DatasetAvailability {
    Available = 'available',
    ExpectedUnavailable = 'expected-unavailable',
}

/**
 * Scope of usable sandboxed uBO records.
 */
export enum UboTieScope {
    BenchmarkCorpusIntersection = 'benchmark-corpus-intersection',
}

/**
 * Statistics and membership for one frozen dataset.
 */
export interface DatasetManifestEntry {
    /**
     * Real occurrences before deduplication.
     */
    population: number;

    /**
     * Distinct real texts before supplementation.
     */
    unique: number;

    /**
     * Selected real and generated lines.
     */
    selected: number;

    /**
     * UTF-8 bytes in the selected LF dataset.
     */
    bytes: number;

    /**
     * SHA-256 of the selected LF dataset.
     */
    sha256: string;

    /**
     * Whether fewer than 200 distinct real texts exist.
     */
    rare: boolean;

    /**
     * Generated occurrences considered for this family.
     */
    syntheticPopulation: number;

    /**
     * Distinct generated texts after excluding real duplicates.
     */
    syntheticUnique: number;

    /**
     * Selected generated lines.
     */
    supplemented: number;

    /**
     * Whether this slot is available or intentionally empty under current syntax contracts.
     */
    availability: DatasetAvailability;

    /**
     * Content-free selected line references in frozen hash order.
     */
    sources: DatasetSourceReference[];
}

/**
 * One generated dataset and its temporary source records.
 */
export interface BuiltDataset {
    /**
     * Committed statistics and membership.
     */
    entry: DatasetManifestEntry;

    /**
     * Selected records used to compute bytes and load benchmarks.
     */
    records: DatasetRecord[];
}

/**
 * Deterministic dataset builder inputs.
 */
export interface DatasetBuildOptions {
    /**
     * Real records in canonical corpus order.
     */
    real: DatasetRecord[];

    /**
     * Generated records in generator order.
     */
    synthetic: DatasetRecord[];

    /**
     * Families and overlays to build.
     */
    families: readonly BenchmarkFamily[];

    /**
     * Exact ordering seed.
     */
    seed: string;

    /**
     * Maximum selected lines per family.
     */
    cap: number;
}

/**
 * Disputed real-line counts. No disputed membership is retained.
 */
export interface DisputedSummary {
    /**
     * Disputed real occurrences.
     */
    population: number;

    /**
     * Distinct disputed real texts.
     */
    unique: number;
}

/**
 * Complete in-memory build result.
 */
export interface DatasetBuildResult {
    /**
     * Built datasets keyed by family or overlay identifier.
     */
    datasets: Record<string, BuiltDataset>;

    /**
     * Disputed real-line counts.
     */
    disputed: DisputedSummary;
}

/**
 * Locked file identity stored in the frozen manifest.
 */
export interface BenchmarkCorpusFile {
    /**
     * Stable suite and provider identifier.
     */
    id: string;

    /**
     * Repository key.
     */
    repository: string;

    /**
     * Pinned repository commit.
     */
    commit: string;

    /**
     * Repository-relative path.
     */
    path: string;

    /**
     * Locked raw byte count.
     */
    bytes: number;

    /**
     * Split source line count.
     */
    lines: number;

    /**
     * Locked raw content SHA-256.
     */
    sha256: string;

    /**
     * FiltersRegistry identifier, or null for other sources.
     */
    filterId: number | null;
}

/**
 * Corpus identity and all source files.
 */
export interface BenchmarkCorpusMetadata {
    /**
     * SHA-256 of the serialized benchmark lock.
     */
    lockSha256: string;

    /**
     * SHA-256 of the serialized uBO lock.
     */
    uboLockSha256: string;

    /**
     * Combined SHA-256 over canonical file identities and raw bytes.
     */
    sha256: string;

    /**
     * Canonical corpus files.
     */
    files: BenchmarkCorpusFile[];
}

/**
 * Generated document identity stored without its contents.
 */
export interface GeneratedDocumentMetadata {
    /**
     * Cache-relative document name.
     */
    name: string;

    /**
     * Exact generated document SHA-256.
     */
    sha256: string;

    /**
     * Exact generator provenance.
     */
    provenance: GeneratedCorpusProvenance;
}

/**
 * Generated corpus identity and document catalog.
 */
export interface GeneratedCorpusMetadata {
    /**
     * Combined SHA-256 over generated names and contents.
     */
    sha256: string;

    /**
     * Generated documents in deterministic generator order.
     */
    documents: GeneratedDocumentMetadata[];
}

/**
 * Classifier provenance and population counts.
 */
export interface DatasetClassificationMetadata {
    /**
     * Real source lines classified.
     */
    population: number;

    /**
     * Real disputed occurrences excluded from all datasets.
     */
    disputed: number;

    /**
     * Distinct disputed real texts excluded from all datasets.
     */
    disputedUnique: number;

    /**
     * Line-overlay pairs excluded because classifier overlays differ.
     */
    overlayDisputed: number;

    /**
     * Records from uBO at the intersection of the sandbox output and benchmark corpus.
     */
    uboTieRecords: number;

    /**
     * Exact scope used for uboTieRecords.
     */
    uboTieScope: UboTieScope;

    /**
     * AGTree classifier description.
     */
    agtree: string;

    /**
     * Independent heuristic version.
     */
    heuristic: string;

    /**
     * Sandboxed uBO parser commit.
     */
    ubo: string;
}

/**
 * One complete-list suite with no deduplication.
 */
export interface BenchmarkSuiteMetadata {
    /**
     * Corpus file indices in benchmark order.
     */
    lists: number[];

    /**
     * Total source lines, including duplicate text.
     */
    lines: number;

    /**
     * Total locked raw bytes.
     */
    bytes: number;

    /**
     * Combined SHA-256 over suite file identities and raw bytes.
     */
    sha256: string;
}

/**
 * Complete deterministic manifest. It contains no list text.
 */
export interface BenchmarkDatasetManifest {
    /**
     * Manifest schema identifier.
     */
    schema: typeof DATASET_SCHEMA;

    /**
     * Exact FNV-1a ordering seed.
     */
    seed: string;

    /**
     * Maximum selected lines per dataset.
     */
    cap: number;

    /**
     * Real unique-line threshold for supplementation.
     */
    rareThreshold: number;

    /**
     * Deterministic selection procedure.
     */
    selection: string;

    /**
     * Suite overlap and pin-count explanation.
     */
    note: string;

    /**
     * Locked real corpus identity.
     */
    corpus: BenchmarkCorpusMetadata;

    /**
     * Seeded generator identity and provenance.
     */
    generated: GeneratedCorpusMetadata;

    /**
     * Classifier identity and exclusion counts.
     */
    classification: DatasetClassificationMetadata;

    /**
     * All primary families and overlays.
     */
    datasets: Record<string, DatasetManifestEntry>;

    /**
     * Complete-list suites with no deduplication.
     */
    suites: {
        /**
         * Six-list local suite.
         */
        small: BenchmarkSuiteMetadata;

        /**
         * Standard suite with list 14 excluded.
         */
        standard: BenchmarkSuiteMetadata;

        /**
         * Comprehensive suite with list 14 excluded.
         */
        comprehensive: BenchmarkSuiteMetadata;
    };
}

const provenanceSchema = z.object({
    source: z.string().min(1),
    generator: z.string().min(1),
    kind: z.union([
        z.nativeEnum(SyntheticSet),
        z.nativeEnum(WorstCaseShape),
        z.nativeEnum(CorpusAdapterKind),
    ]),
    seed: z.string(),
    index: z.number().int().nonnegative(),
    scale: z.nativeEnum(WorstCaseScale).nullable(),
    origin: z.string().nullable(),
}).strict();

const datasetEntrySchema = z.object({
    population: z.number().int().nonnegative(),
    unique: z.number().int().nonnegative(),
    selected: z.number().int().nonnegative(),
    bytes: z.number().int().nonnegative(),
    sha256: sha256Schema,
    rare: z.boolean(),
    syntheticPopulation: z.number().int().nonnegative(),
    syntheticUnique: z.number().int().nonnegative(),
    supplemented: z.number().int().nonnegative(),
    availability: z.nativeEnum(DatasetAvailability),
    sources: z.array(DatasetSource.schema).max(SELECTION_LIMIT),
}).strict();

const corpusFileSchema = z.object({
    id: z.string().min(1),
    repository: z.string().min(1),
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    path: z.string().min(1),
    bytes: z.number().int().nonnegative(),
    lines: z.number().int().nonnegative(),
    sha256: sha256Schema,
    filterId: z.number().int().positive().nullable(),
}).strict();

const generatedDocumentSchema = z.object({
    name: z.string().min(1),
    sha256: sha256Schema,
    provenance: provenanceSchema,
}).strict();

const suiteSchema = z.object({
    lists: z.array(z.number().int().nonnegative()),
    lines: z.number().int().nonnegative(),
    bytes: z.number().int().nonnegative(),
    sha256: sha256Schema,
}).strict();

/**
 * Strict content-free manifest schema with taxonomy and reference checks.
 */
export const benchmarkDatasetManifestSchema = z.object({
    schema: z.literal(DATASET_SCHEMA),
    seed: z.string(),
    cap: z.number().int().positive().max(SELECTION_LIMIT),
    rareThreshold: z.literal(RARE_THRESHOLD),
    selection: z.string().min(1),
    note: z.string().min(1),
    corpus: z.object({
        lockSha256: sha256Schema,
        uboLockSha256: sha256Schema,
        sha256: sha256Schema,
        files: z.array(corpusFileSchema),
    }).strict(),
    generated: z.object({
        sha256: sha256Schema,
        documents: z.array(generatedDocumentSchema),
    }).strict(),
    classification: z.object({
        population: z.number().int().nonnegative(),
        disputed: z.number().int().nonnegative(),
        disputedUnique: z.number().int().nonnegative(),
        overlayDisputed: z.number().int().nonnegative(),
        uboTieRecords: z.number().int().nonnegative(),
        uboTieScope: z.nativeEnum(UboTieScope),
        agtree: z.string().min(1),
        heuristic: z.string().min(1),
        ubo: z.string().regex(/^[0-9a-f]{40}$/),
    }).strict(),
    datasets: z.record(z.string(), datasetEntrySchema),
    suites: z.object({
        small: suiteSchema,
        standard: suiteSchema,
        comprehensive: suiteSchema,
    }).strict(),
}).strict().superRefine((manifest, context) => {
    if (manifest.corpus.sha256 !== manifest.suites.comprehensive.sha256) {
        context.addIssue({ code: 'custom', message: 'Corpus SHA-256 must equal the comprehensive suite SHA-256' });
    }
    if (manifest.classification.disputedUnique > manifest.classification.disputed) {
        context.addIssue({ code: 'custom', message: 'disputedUnique cannot exceed disputed' });
    }
    const expectedFamilies = [...BENCHMARK_DATASET_FAMILIES].sort();
    const actualFamilies = Object.keys(manifest.datasets).sort();
    if (JSON.stringify(actualFamilies) !== JSON.stringify(expectedFamilies)) {
        context.addIssue({ code: 'custom', message: 'Manifest datasets must contain every family exactly once' });
    }
    for (const [family, dataset] of Object.entries(manifest.datasets)) {
        if (dataset.selected !== dataset.sources.length || dataset.selected > manifest.cap) {
            context.addIssue({ code: 'custom', message: `Invalid selected membership for ${family}` });
        }
        if (dataset.rare !== (dataset.unique < manifest.rareThreshold)) {
            context.addIssue({ code: 'custom', message: `Invalid rare marker for ${family}` });
        }
        if (dataset.supplemented !== dataset.sources.filter((source) => (
            DatasetSource.parse(source).kind === DatasetSourceKind.Generated
        )).length) {
            context.addIssue({ code: 'custom', message: `Invalid supplementation count for ${family}` });
        }
        const expectedAvailability = family === BenchmarkFamily.ConfigComment
            && dataset.population === 0
            && dataset.selected === 0
            ? DatasetAvailability.ExpectedUnavailable
            : DatasetAvailability.Available;
        if (dataset.availability !== expectedAvailability) {
            context.addIssue({ code: 'custom', message: `Invalid availability for ${family}` });
        }
        if (dataset.availability === DatasetAvailability.ExpectedUnavailable
            && (dataset.population !== 0 || dataset.selected !== 0)) {
            context.addIssue({ code: 'custom', message: `Expected-unavailable dataset is not empty: ${family}` });
        }
        for (const source of dataset.sources) {
            const parsed = DatasetSource.parse(source);
            if (parsed.kind === DatasetSourceKind.Corpus && parsed.file >= manifest.corpus.files.length) {
                context.addIssue({ code: 'custom', message: `Invalid corpus reference for ${family}` });
            }
            if (parsed.kind === DatasetSourceKind.Generated && parsed.document >= manifest.generated.documents.length) {
                context.addIssue({ code: 'custom', message: `Invalid generated reference for ${family}` });
            }
        }
    }
    for (const suite of Object.values(manifest.suites)) {
        if (suite.lists.some((file) => file >= manifest.corpus.files.length)) {
            context.addIssue({ code: 'custom', message: 'Suite contains an invalid corpus file reference' });
        }
    }
});

/**
 * Deterministic family sampling and manifest serialization.
 */
export class DatasetBuilder {
    /**
     * Builds all requested family datasets without retaining disputed membership.
     *
     * @param options Real records, generated records, seed, and cap.
     *
     * @returns Built datasets and disputed counts.
     */
    public static build(options: DatasetBuildOptions): DatasetBuildResult {
        if (!Number.isInteger(options.cap) || options.cap < 1 || options.cap > SELECTION_LIMIT) {
            throw new Error(`Dataset cap must be an integer from 1 to ${SELECTION_LIMIT}`);
        }
        const datasets: Record<string, BuiltDataset> = {};
        for (const family of options.families) {
            datasets[family] = DatasetBuilder.buildFamily(family, options);
        }
        const disputed = options.real.filter((record) => record.family === null);
        return {
            datasets,
            disputed: {
                population: disputed.length,
                unique: new Set(disputed.map((record) => record.text)).size,
            },
        };
    }

    /**
     * Hashes the exact prototype key with 32-bit FNV-1a.
     *
     * @param seed Exact seed.
     * @param family Family or overlay identifier.
     * @param text Exact source text.
     *
     * @returns Unsigned 32-bit FNV-1a hash.
     */
    public static fnv1a(seed: string, family: BenchmarkFamily, text: string): number {
        const input = `${seed}\0${family}\0${text}`;
        let hash = 0x811C9DC5;
        for (let index = 0; index < input.length; index += 1) {
            hash ^= input.charCodeAt(index);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return hash >>> 0;
    }

    /**
     * Builds one primary family or overlay.
     *
     * @param family Dataset identifier.
     * @param options Shared builder options.
     *
     * @returns Selected records and content-free manifest entry.
     */
    private static buildFamily(family: BenchmarkFamily, options: DatasetBuildOptions): BuiltDataset {
        const matches = (record: DatasetRecord): boolean => record.family === family
            || record.overlays.includes(family);
        const real = options.real.filter(matches);
        const realByText = DatasetBuilder.uniqueByText(real);
        const synthetic = options.synthetic.filter(matches);
        const realTexts = new Set(realByText.keys());
        const syntheticByText = DatasetBuilder.uniqueByText(
            synthetic.filter((record) => !realTexts.has(record.text)),
        );
        const rare = realByText.size < RARE_THRESHOLD;
        const candidates = [
            ...realByText.values(),
            ...(rare ? syntheticByText.values() : []),
        ];
        candidates.sort((left, right) => {
            const hashDifference = DatasetBuilder.fnv1a(options.seed, family, left.text)
                - DatasetBuilder.fnv1a(options.seed, family, right.text);
            if (hashDifference !== 0) {
                return hashDifference;
            }
            if (left.text === right.text) {
                return 0;
            }
            return left.text < right.text ? -1 : 1;
        });
        const records = candidates.slice(0, options.cap);
        const serialized = records.length > 0 ? `${records.map((record) => record.text).join('\n')}\n` : '';
        const entry: DatasetManifestEntry = {
            population: real.length,
            unique: realByText.size,
            selected: records.length,
            bytes: Buffer.byteLength(serialized),
            sha256: records.length > 0 ? createHash('sha256').update(serialized).digest('hex') : EMPTY_SHA256,
            rare,
            syntheticPopulation: synthetic.length,
            syntheticUnique: syntheticByText.size,
            supplemented: records.filter((record) => (
                DatasetSource.parse(record.source).kind === DatasetSourceKind.Generated
            )).length,
            availability: family === BenchmarkFamily.ConfigComment && real.length === 0 && records.length === 0
                ? DatasetAvailability.ExpectedUnavailable
                : DatasetAvailability.Available,
            sources: records.map((record) => record.source),
        };
        return { entry, records };
    }

    /**
     * Deduplicates records by exact text and retains the first source.
     *
     * @param records Source records in deterministic order.
     *
     * @returns Exact-text map in first-source order.
     */
    private static uniqueByText(records: DatasetRecord[]): Map<string, DatasetRecord> {
        const unique = new Map<string, DatasetRecord>();
        for (const record of records) {
            if (!unique.has(record.text)) {
                unique.set(record.text, record);
            }
        }
        return unique;
    }
}
