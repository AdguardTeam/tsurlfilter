import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { CorpusAcquisition } from '../shared/acquisition';
import { GeneratorSuite, SeededGenerators } from '../shared/generators';
import { LineSplitter } from '../shared/lines';
import {
    type CorpusLock,
    corpusLockSchema,
    LockFile,
    uboDifferentialLockSchema,
} from '../shared/lock';
import type { CorpusMetadata } from '../shared/report-metadata';

import { PerformanceUnavailableError } from './artifacts';
import { BenchmarkCorpus } from './benchmark-corpus';
import {
    type BenchmarkCorpusFile,
    type BenchmarkDatasetManifest,
    benchmarkDatasetManifestSchema,
    DatasetSource,
    DatasetSourceKind,
    type DatasetSourceReference,
} from './dataset-builder';
import { BENCHMARK_CORPUS_ACQUIRE } from './dataset-constants';
import type { BenchmarkFamily } from './families';

/**
 * Lazy verified access to frozen family membership and complete-list suites.
 */
export class FrozenDatasetStore {
    /**
     * Parsed content-free manifest.
     */
    public readonly manifest: BenchmarkDatasetManifest;

    /**
     * Validated benchmark corpus lock.
     */
    private readonly lock: CorpusLock;

    /**
     * AGTree package root.
     */
    private readonly packageRoot: string;

    /**
     * Shared verified cache root.
     */
    private readonly cacheRoot: string;

    /**
     * Verified raw source text keyed by corpus file index.
     */
    private readonly fileText = new Map<number, string>();

    /**
     * Verified raw source bytes keyed by corpus file index.
     */
    private readonly fileBodies = new Map<number, Buffer>();

    /**
     * Provider records keyed by corpus file and physical line number.
     */
    private readonly providerLines = new Map<number, Map<number, string>>();

    /**
     * Generated lines keyed by document and physical line number.
     */
    private generatedLines?: Map<number, Map<number, string>>;

    /**
     * Loads the committed manifest and lock without acquiring list contents.
     *
     * @param packageRoot AGTree package root.
     * @param cacheRoot Shared verified cache root.
     */
    constructor(packageRoot: string, cacheRoot = CorpusAcquisition.defaultCacheRoot()) {
        this.packageRoot = packageRoot;
        this.cacheRoot = cacheRoot;
        try {
            const manifestPath = path.join(packageRoot, 'test', 'benchmarks', 'datasets.manifest.json');
            this.manifest = benchmarkDatasetManifestSchema.parse(JSON.parse(readFileSync(manifestPath, 'utf8')));
            this.lock = corpusLockSchema.parse(JSON.parse(readFileSync(
                path.join(packageRoot, BenchmarkCorpus.lockPath),
                'utf8',
            )));
            if (LockFile.sha256(this.lock) !== this.manifest.corpus.lockSha256) {
                throw new PerformanceUnavailableError('Frozen manifest lock SHA-256 differs from the benchmark lock');
            }
            const uboLock = uboDifferentialLockSchema.parse(JSON.parse(readFileSync(
                path.join(packageRoot, BenchmarkCorpus.uboLockPath),
                'utf8',
            )));
            if (LockFile.sha256(uboLock) !== this.manifest.corpus.uboLockSha256) {
                throw new PerformanceUnavailableError('Frozen manifest uBO lock SHA-256 differs from the uBO lock');
            }
        } catch (error) {
            throw new PerformanceUnavailableError(
                `Frozen dataset metadata is unavailable: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    /**
     * Returns shared corpus metadata without list contents.
     *
     * @returns Combined frozen corpus identity.
     */
    public corpusMetadata(): CorpusMetadata[] {
        return [{
            name: 'frozen',
            sha256: this.manifest.corpus.sha256,
            lines: this.manifest.suites.comprehensive.lines,
        }];
    }

    /**
     * Resolves and verifies one frozen family dataset.
     *
     * @param family Primary family or overlay.
     *
     * @returns Exact selected lines in frozen hash order.
     */
    public family(family: BenchmarkFamily): string[] {
        const dataset = this.manifest.datasets[family];
        if (!dataset) {
            throw new PerformanceUnavailableError(`Family ${family} has no frozen dataset`);
        }
        const lines = dataset.sources.map((source) => this.sourceText(source));
        const serialized = lines.length > 0 ? `${lines.join('\n')}\n` : '';
        const sha256 = createHash('sha256').update(serialized).digest('hex');
        if (Buffer.byteLength(serialized) !== dataset.bytes || sha256 !== dataset.sha256) {
            throw new PerformanceUnavailableError(`Frozen dataset content differs for ${family}`);
        }
        return lines;
    }

    /**
     * Loads a complete-list suite without deduplicating any line.
     *
     * @param suite Suite name.
     *
     * @returns Every published source line in suite order.
     */
    public suite(suite: keyof BenchmarkDatasetManifest['suites']): string[] {
        const expected = this.manifest.suites[suite];
        const lines: string[] = [];
        const hash = createHash('sha256');
        let bytes = 0;
        for (const fileIndex of expected.lists) {
            const text = this.rawFile(fileIndex);
            const body = this.fileBodies.get(fileIndex)!;
            const metadata = this.fileMetadata(fileIndex);
            bytes += body.length;
            BenchmarkCorpus.hashFile(hash, metadata, body);
            for (const line of LineSplitter.split(text)) {
                lines.push(line);
            }
        }
        if (lines.length !== expected.lines || bytes !== expected.bytes || hash.digest('hex') !== expected.sha256) {
            throw new PerformanceUnavailableError(`Frozen suite ${suite} metadata differs from its source files`);
        }
        return lines;
    }

    /**
     * Resolves one content-free source reference.
     *
     * @param source Frozen source reference.
     *
     * @returns Exact source text.
     */
    private sourceText(source: DatasetSourceReference): string {
        const parsed = DatasetSource.parse(source);
        if (parsed.kind === DatasetSourceKind.Corpus) {
            const lines = this.corpusFileLines(parsed.file);
            const text = lines.get(parsed.line);
            if (text === undefined) {
                throw new PerformanceUnavailableError(`Missing corpus line ${parsed.file}:${parsed.line}`);
            }
            return text;
        }
        const documents = this.generatedDocuments();
        const text = documents.get(parsed.document)?.get(parsed.line);
        if (text === undefined) {
            throw new PerformanceUnavailableError(`Missing generated line ${parsed.document}:${parsed.line}`);
        }
        return text;
    }

    /**
     * Reads and verifies provider records for one real file.
     *
     * @param fileIndex Corpus file index.
     *
     * @returns Provider text by physical line number.
     */
    private corpusFileLines(fileIndex: number): Map<number, string> {
        const cached = this.providerLines.get(fileIndex);
        if (cached) {
            return cached;
        }
        const metadata = this.fileMetadata(fileIndex);
        const lockedFile = this.lockedFile(metadata);
        const lines = new Map<number, string>();
        const records = BenchmarkCorpus.records({
            metadata,
            role: lockedFile.role,
            text: this.rawFile(fileIndex),
        });
        for (const record of records) {
            lines.set(record.line, record.text);
        }
        this.providerLines.set(fileIndex, lines);
        return lines;
    }

    /**
     * Reads and verifies one raw corpus file on demand.
     *
     * @param fileIndex Corpus file index.
     *
     * @returns Exact raw source text.
     */
    private rawFile(fileIndex: number): string {
        const cached = this.fileText.get(fileIndex);
        if (cached !== undefined) {
            return cached;
        }
        const metadata = this.fileMetadata(fileIndex);
        this.lockedFile(metadata);
        const filePath = BenchmarkCorpus.cachePath(
            this.lock,
            this.cacheRoot,
            metadata.repository,
            metadata.path,
        );
        let body: Buffer;
        try {
            body = readFileSync(filePath);
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            throw new PerformanceUnavailableError(
                `Frozen corpus file is unavailable. Run ${BENCHMARK_CORPUS_ACQUIRE}. ${detail}`,
            );
        }
        const sha256 = createHash('sha256').update(body).digest('hex');
        if (body.length !== metadata.bytes || sha256 !== metadata.sha256) {
            throw new PerformanceUnavailableError(`Frozen corpus file failed integrity verification: ${metadata.id}`);
        }
        const text = body.toString('utf8');
        if (LineSplitter.split(text).length !== metadata.lines) {
            throw new PerformanceUnavailableError(`Frozen corpus line count differs: ${metadata.id}`);
        }
        this.fileBodies.set(fileIndex, body);
        this.fileText.set(fileIndex, text);
        return text;
    }

    /**
     * Returns validated file metadata for a manifest index.
     *
     * @param fileIndex Corpus file index.
     *
     * @returns Locked file metadata.
     */
    private fileMetadata(fileIndex: number): BenchmarkCorpusFile {
        const metadata = this.manifest.corpus.files[fileIndex];
        if (!metadata) {
            throw new PerformanceUnavailableError(`Invalid frozen corpus file index: ${fileIndex}`);
        }
        return metadata;
    }

    /**
     * Verifies that manifest file identity matches the tied lock.
     *
     * @param metadata Manifest file identity.
     *
     * @returns Matching locked file.
     */
    private lockedFile(metadata: BenchmarkCorpusFile): CorpusLock['repositories'][string]['files'][number] {
        const repository = this.lock.repositories[metadata.repository];
        if (!repository) {
            throw new PerformanceUnavailableError(`Locked repository is missing: ${metadata.repository}`);
        }
        const file = repository.files.find((candidate) => candidate.path === metadata.path);
        if (!file) {
            throw new PerformanceUnavailableError(`Locked file is missing: ${metadata.id}`);
        }
        if (metadata.commit !== repository.commit
            || metadata.bytes !== file.bytes
            || metadata.sha256 !== file.sha256) {
            throw new PerformanceUnavailableError(`Frozen corpus file differs from the benchmark lock: ${metadata.id}`);
        }
        return file;
    }

    /**
     * Regenerates and verifies all seeded documents once.
     *
     * @returns Generated text by document and physical line number.
     */
    private generatedDocuments(): Map<number, Map<number, string>> {
        if (this.generatedLines) {
            return this.generatedLines;
        }
        const output = new Map<number, Map<number, string>>();
        const combined = createHash('sha256');
        let index = 0;
        for (const document of SeededGenerators.generate({
            seed: this.manifest.seed,
            suite: GeneratorSuite.Full,
        })) {
            const expected = this.manifest.generated.documents[index];
            if (!expected || expected.name !== document.name) {
                throw new PerformanceUnavailableError('Generated document order differs from the frozen manifest');
            }
            const sha256 = createHash('sha256').update(document.text).digest('hex');
            if (sha256 !== expected.sha256) {
                throw new PerformanceUnavailableError(`Generated document differs: ${document.name}`);
            }
            combined.update(document.name);
            combined.update(document.text);
            const lines = new Map<number, string>();
            for (const line of LineSplitter.withProvenance(document.name, document.text)) {
                lines.set(line.line, line.text);
            }
            output.set(index, lines);
            index += 1;
        }
        if (index !== this.manifest.generated.documents.length
            || combined.digest('hex') !== this.manifest.generated.sha256) {
            throw new PerformanceUnavailableError('Generated corpus identity differs from the frozen manifest');
        }
        this.generatedLines = output;
        return output;
    }
}
