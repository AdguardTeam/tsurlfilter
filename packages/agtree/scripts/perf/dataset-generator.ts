import { createHash } from 'node:crypto';
import path from 'node:path';

import { GeneratorSuite, SeededGenerators } from '../shared/generators';
import { type LineRecord, LineSplitter } from '../shared/lines';
import { UboSuite } from '../shared/providers/ubo-provider';
import { OperationStatus } from '../shared/status';
import { UboSandboxRunner } from '../shared/ubo-sandbox';

import { AgTreeFamilyClassifier } from './agtree-family';
import { PerformanceUnavailableError } from './artifacts';
import { BenchmarkCorpus } from './benchmark-corpus';
import {
    type BenchmarkDatasetManifest,
    benchmarkDatasetManifestSchema,
    DatasetBuilder,
    type DatasetRecord,
    DatasetSource,
    type DatasetSourceReference,
    type GeneratedCorpusMetadata,
    UboTieScope,
} from './dataset-builder';
import { DATASET_SCHEMA, RARE_THRESHOLD, SELECTION_LIMIT } from './dataset-constants';
import {
    BENCHMARK_DATASET_FAMILIES,
    BenchmarkFamily,
    CoarseFamily,
    ConsensusClassifier,
    type UboFamilyClassification,
} from './families';
import { RegexFamilyHeuristic } from './family-heuristic';

const DEFAULT_SEED = '20261211';

/**
 * Frozen manifest generation inputs.
 */
export interface DatasetGenerationOptions {
    /**
     * AGTree package root.
     */
    packageRoot: string;

    /**
     * Shared verified corpus cache root.
     */
    cacheRoot: string;

    /**
     * Exact selection and generation seed.
     */
    seed?: string;

    /**
     * Optional built entry path used by the AGTree classifier.
     */
    distPath?: string;
}

/**
 * One classified line and its overlay disagreement count.
 */
interface ClassifiedDatasetRecord {
    /**
     * Builder input record.
     */
    record: DatasetRecord;

    /**
     * Number of overlays excluded by disagreement.
     */
    overlayDisputed: number;
}

/**
 * Generates content-free deterministic benchmark membership from verified caches.
 */
export class FrozenDatasetGenerator {
    /**
     * Classifies all corpora and returns a deterministic manifest without writing it.
     *
     * @param options Package, cache, seed, and built artifact inputs.
     *
     * @returns Complete content-free manifest.
     */
    public static async generate(options: DatasetGenerationOptions): Promise<BenchmarkDatasetManifest> {
        const seed = options.seed ?? DEFAULT_SEED;
        const corpus = await BenchmarkCorpus.load(options.packageRoot, options.cacheRoot);
        const ubo = await UboSandboxRunner.run({
            lock: corpus.locks.ubo,
            cacheRoot: options.cacheRoot,
            suite: UboSuite.Full,
            nodePath: process.execPath,
        });
        if (ubo.status !== OperationStatus.Passed) {
            throw new PerformanceUnavailableError(`uBO tie-breaker unavailable: ${ubo.error ?? ubo.status}`);
        }
        const classifier = await AgTreeFamilyClassifier.fromDist(
            options.distPath ?? path.join(options.packageRoot, 'dist', 'index.js'),
        );
        const tieBreakers = FrozenDatasetGenerator.tieBreakers(ubo.records);
        const real: DatasetRecord[] = [];
        let overlayDisputed = 0;
        let uboTieRecords = 0;
        for (let fileIndex = 0; fileIndex < corpus.files.length; fileIndex += 1) {
            const file = corpus.files[fileIndex];
            const records = BenchmarkCorpus.records(file);
            for (const record of records) {
                const key = `${file.metadata.id}:${record.line}`;
                const tieBreaker = tieBreakers.get(key);
                if (tieBreaker) {
                    uboTieRecords += 1;
                }
                const classified = FrozenDatasetGenerator.classify(
                    record.text,
                    record,
                    DatasetSource.corpus(fileIndex, record.line),
                    classifier,
                    tieBreaker,
                );
                real.push(classified.record);
                overlayDisputed += classified.overlayDisputed;
            }
        }
        const generated = FrozenDatasetGenerator.generated(classifier, seed);
        const built = DatasetBuilder.build({
            real,
            synthetic: generated.records,
            families: BENCHMARK_DATASET_FAMILIES,
            seed,
            cap: SELECTION_LIMIT,
        });
        const manifest: BenchmarkDatasetManifest = {
            schema: DATASET_SCHEMA,
            seed,
            cap: SELECTION_LIMIT,
            rareThreshold: RARE_THRESHOLD,
            selection: 'dedupe by exact text; order by fnv1a(seed\\0family\\0text) with text ties; '
                + 'take first cap; supplement rare families from seeded generators',
            note: 'List 14 is excluded wherever lists 18, 19, 21, or 22 occur. '
                + 'Suite counts describe the exact pinned corpus. Config-comment is expected-unavailable '
                + 'because AGTree classifies aglint directives as ordinary comments.',
            corpus: corpus.metadata,
            generated: generated.metadata,
            classification: {
                population: real.length,
                disputed: built.disputed.population,
                disputedUnique: built.disputed.unique,
                overlayDisputed,
                uboTieRecords,
                uboTieScope: UboTieScope.BenchmarkCorpusIntersection,
                agtree: 'built RuleParserPipeline with host, uBO, and ABP parsing enabled',
                heuristic: 'independent-regex/1',
                ubo: corpus.locks.ubo.repositories.uBO.commit,
            },
            datasets: Object.fromEntries(
                Object.entries(built.datasets).map(([family, dataset]) => [family, dataset.entry]),
            ),
            suites: corpus.suites,
        };
        return benchmarkDatasetManifestSchema.parse(manifest);
    }

    /**
     * Creates sandboxed uBO lookups keyed by corpus file and physical line.
     *
     * @param records Sandboxed uBO records.
     *
     * @returns Regex evidence by source location.
     */
    private static tieBreakers(
        records: Awaited<ReturnType<typeof UboSandboxRunner.run>>['records'],
    ): Map<string, UboFamilyClassification> {
        const result = new Map<string, UboFamilyClassification>();
        for (const record of records) {
            const id = `uassets/${record.file.replace(/\.txt$/, '')}`;
            result.set(`${id}:${record.line}`, {
                coarse: record.network ? CoarseFamily.Network : CoarseFamily.Invalid,
                regex: record.regex,
            });
        }
        return result;
    }

    /**
     * Classifies generated documents and records their complete provenance.
     *
     * @param classifier Built AGTree classifier.
     * @param seed Exact generator seed.
     *
     * @returns Generated records and content-free document metadata.
     */
    private static generated(
        classifier: AgTreeFamilyClassifier,
        seed: string,
    ): { records: DatasetRecord[]; metadata: GeneratedCorpusMetadata } {
        const records: DatasetRecord[] = [];
        const hash = createHash('sha256');
        const documents: GeneratedCorpusMetadata['documents'] = [];
        let documentIndex = 0;
        for (const document of SeededGenerators.generate({ seed, suite: GeneratorSuite.Full })) {
            hash.update(document.name);
            hash.update(document.text);
            documents.push({
                name: document.name,
                sha256: createHash('sha256').update(document.text).digest('hex'),
                provenance: document.provenance,
            });
            const lines = LineSplitter.withProvenance(document.name, document.text);
            for (const line of lines) {
                const source: DatasetSourceReference = DatasetSource.generated(documentIndex, line.line);
                records.push(FrozenDatasetGenerator.classify(
                    line.text,
                    line,
                    source,
                    classifier,
                    undefined,
                ).record);
            }
            documentIndex += 1;
        }
        return {
            records,
            metadata: { sha256: hash.digest('hex'), documents },
        };
    }

    /**
     * Tests whether a primary family receives the rule-only condition overlay.
     *
     * @param family Consensus primary family.
     * @param inCondition Whether the line has an enclosing preprocessor condition.
     *
     * @returns True only for non-comment rules inside a condition.
     */
    public static hasConditionOverlay(family: BenchmarkFamily, inCondition: boolean): boolean {
        return inCondition && ![
            BenchmarkFamily.Comment,
            BenchmarkFamily.Metadata,
            BenchmarkFamily.ConfigComment,
            BenchmarkFamily.Hint,
            BenchmarkFamily.Preprocessor,
            BenchmarkFamily.Agent,
            BenchmarkFamily.Empty,
        ].includes(family);
    }

    /**
     * Applies both classifiers and adds source-provenance overlays.
     *
     * @param text Exact source text.
     * @param line Source conditions and hints.
     * @param source Content-free source reference.
     * @param classifier Built AGTree classifier.
     * @param ubo Optional uBO regex evidence.
     *
     * @returns Classified builder record and overlay disagreement count.
     */
    private static classify(
        text: string,
        line: LineRecord,
        source: DatasetSourceReference,
        classifier: AgTreeFamilyClassifier,
        ubo?: UboFamilyClassification,
    ): ClassifiedDatasetRecord {
        const consensus = ConsensusClassifier.resolve(
            classifier.classify(text),
            RegexFamilyHeuristic.classify(text),
            ubo,
        );
        const overlays = [...consensus.overlays];
        if (consensus.family !== null) {
            if (FrozenDatasetGenerator.hasConditionOverlay(consensus.family, line.cond.length > 0)) {
                overlays.push(BenchmarkFamily.InCondition);
            }
            if (line.hint) {
                overlays.push(BenchmarkFamily.Hinted);
            }
        }
        return {
            record: {
                text,
                family: consensus.family,
                overlays,
                source,
            },
            overlayDisputed: consensus.overlayDisputed.length,
        };
    }
}
