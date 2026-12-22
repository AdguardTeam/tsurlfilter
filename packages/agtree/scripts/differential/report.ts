import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
    existsSync,
    lstatSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    realpathSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ReportMetadata } from '../shared/report-metadata';
import type { ReportMetadata as ReportMetadataData } from '../shared/report-metadata';
import { OperationStatus } from '../shared/status';
import { TextOrder } from '../shared/text-order';

import { AdapterAspect } from './adapter';
import { CANONICAL_FIELDS, type CanonicalField, type CanonicalRecord } from './canon';
import { DifferentialCliError } from './cli-status';
import {
    type AnalyzedDifference,
    type DifferenceCluster,
    DifferenceClusterer,
    type DifferenceObservation,
    type DifferenceProvenance,
} from './cluster';
import { type ComparisonResult, ComparisonState } from './compare';
import { type DifferenceClass, type Explanation, ReferenceKind } from './explainers';
import {
    KnownDifferenceLifecycle,
    type KnownDifferenceRegistryData,
    RegistryBaseline,
    type RegistryIssue,
    RegistryIssueKind,
} from './known-differences';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PACKAGE_NAME = '@adguard/agtree';
const OUTPUT_DIRECTORY_NAME = '.differential';
const MANIFEST_NAME = 'current.json';
const MANIFEST_SCHEMA = 'agtree-differential-manifest/1';
const GENERATION_PREFIX = 'generation-';
const TEMPORARY_PREFIX = '.tmp-';
const LEGACY_TEMPORARY_PREFIX = '.differential-tmp-';
const REDACTED = '[redacted]';
const FAILPOINT_VARIABLE = 'AGTREE_DIFFERENTIAL_FAILPOINT';
const ARTIFACTS = [
    { content: 'reportJson', file: 'report.json' },
    { content: 'reportMarkdown', file: 'report.md' },
    { content: 'discrepanciesJsonl', file: 'discrepancies.jsonl' },
] as const;

/**
 * Test-only interruptions between artifact replacement steps.
 */
enum WriteFailpoint {
    Throw = 'THROW',
    SigKill = 'SIGKILL',
}

/**
 * Differential report schema identifier.
 */
export const DIFFERENTIAL_REPORT_SCHEMA = 'agtree-differential/1';

/**
 * Classes that a report uses in addition to the registered difference classes.
 */
export enum DifferentialDisposition {
    /**
     * Discrepancy without a registry entry and without an explanation.
     */
    Unexplained = 'unexplained',

    /**
     * Cluster whose members have different classes, also when every member has a registry entry.
     */
    Mixed = 'mixed',
}

/**
 * Per-adapter field-state counters.
 */
export type AdapterFieldStates = Record<string, Record<CanonicalField, Record<ComparisonState, number>>>;

/**
 * Per-adapter not-exposed counters.
 */
export type AdapterNotExposed = Record<string, Record<CanonicalField, number>>;

/**
 * Differential run totals.
 */
export interface DifferentialTotals {
    /**
     * Number of unique corpus lists.
     */
    lists: number;

    /**
     * Number of unique source lines across adapters.
     */
    lines: number;

    /**
     * Comparisons with at least one exposed match or difference.
     */
    comparableRules: number;

    /**
     * Comparisons with exposed matches and no differences.
     */
    matching: number;

    /**
     * Canonical comparisons with at least one differing canonical field.
     */
    mismatching: number;

    /**
     * Non-canonical released-aspect discrepancies.
     */
    aspectMismatching: number;

    /**
     * Non-canonical aspect discrepancies keyed by aspect name.
     */
    aspects: Partial<Record<AdapterAspect, number>>;

    /**
     * Differences matched by a registry entry.
     */
    intentionallyDifferent: number;

    /**
     * Comparisons with at least one unsupported field.
     */
    unsupported: number;

    /**
     * Comparisons with at least one non-comparable field.
     */
    nonComparable: number;

    /**
     * Not-exposed counts for every field and adapter.
     */
    notExposed: AdapterNotExposed;

    /**
     * Informational matching percentage with no effect on status.
     */
    matchPercentage: number;
}

/**
 * Discrepancy counts grouped by family, class, list, and cluster.
 */
export interface DifferentialGroupings {
    /**
     * Counts by rule family.
     */
    family: Record<string, number>;

    /**
     * Counts by discrepancy class.
     */
    class: Record<string, number>;

    /**
     * Counts by source list.
     */
    list: Record<string, number>;

    /**
     * Counts by cluster key.
     */
    cluster: Record<string, number>;
}

/**
 * Cluster summary stored in report.json.
 */
export interface DifferentialClusterSummary {
    /**
     * Complete cluster key.
     */
    key: string;

    /**
     * First differing field, canonical or aspect-specific.
     */
    field: string;

    /**
     * Rule family.
     */
    family: string;

    /**
     * Direction-aware signature.
     */
    signature: string;

    /**
     * Number of discrepancies.
     */
    count: number;

    /**
     * Number of active discrepancies.
     */
    active: number;

    /**
     * Registered or inferred discrepancy class.
     */
    class: DifferenceClass | DifferentialDisposition;

    /**
     * Matched registry entry when exactly one entry covers the cluster.
     */
    registryEntry?: string;

    /**
     * All distinct registry entries matched within the cluster.
     */
    registryEntries: string[];

    /**
     * Explanation, when present.
     */
    explanation: Explanation | null;
}

/**
 * Complete discrepancy record written to JSONL.
 */
export interface DifferentialDiscrepancy {
    /**
     * Original input text.
     */
    input: string;

    /**
     * Reference implementation.
     */
    reference: ReferenceKind;

    /**
     * Candidate adapter.
     */
    adapter: string;

    /**
     * Source location and preprocessing context.
     */
    provenance: DifferenceProvenance;

    /**
     * Corpus revision.
     */
    corpusRevision: string;

    /**
     * Whether the source is a committed fixture.
     */
    fixture?: boolean;

    /**
     * Dialect environment.
     */
    dialect?: string;

    /**
     * Released comparison aspect, when applicable.
     */
    aspect?: AdapterAspect;

    /**
     * Raw reference output, or a redaction marker.
     */
    leftOutput?: unknown;

    /**
     * Raw candidate output.
     */
    rightOutput?: unknown;

    /**
     * Reference canonical record, or a redaction marker.
     */
    leftRecord: CanonicalRecord | string;

    /**
     * Candidate canonical record.
     */
    rightRecord: CanonicalRecord | string;

    /**
     * Complete field comparison result.
     */
    comparison: ComparisonResult;

    /**
     * Every differing field.
     */
    differingFields: CanonicalField[];

    /**
     * First differing field, canonical or aspect-specific.
     */
    field: string;

    /**
     * Rule family.
     */
    family: string;

    /**
     * Direction-aware signature.
     */
    signature: string;

    /**
     * Complete cluster key.
     */
    key: string;

    /**
     * Explanation, when present.
     */
    explanation: Explanation | null;

    /**
     * Minimized unexplained input, when calculated.
     */
    minimizedInput?: string;

    /**
     * Minimization failure, when minimization was requested and failed.
     */
    minimizationError?: string;

    /**
     * Registered or inferred discrepancy class.
     */
    class: DifferenceClass | DifferentialDisposition;

    /**
     * Matched registry entry, when present.
     */
    registryEntry?: string;
}

/**
 * Source-list defect kept outside the known-difference registry.
 */
export interface FilterListDefect {
    /**
     * Original list text.
     */
    text: string;

    /**
     * Source location.
     */
    provenance: DifferenceProvenance;

    /**
     * List maintainer-facing explanation.
     */
    explanation: string;

    /**
     * Documentation or list issue references.
     */
    references: string[];
}

/**
 * Structured differential report.
 */
export interface DifferentialReportData {
    /**
     * Report schema identifier.
     */
    schema: typeof DIFFERENTIAL_REPORT_SCHEMA;

    /**
     * Lifecycle status.
     */
    status: OperationStatus;

    /**
     * Shared report metadata.
     */
    meta: ReportMetadataData;

    /**
     * Run totals.
     */
    totals: DifferentialTotals;

    /**
     * All comparison states per field and adapter.
     */
    fieldStates: AdapterFieldStates;

    /**
     * Discrepancy groupings.
     */
    groupings: DifferentialGroupings;

    /**
     * Cluster summaries.
     */
    clusters: DifferentialClusterSummary[];

    /**
     * Unexplained, stale, drift, and minimization failures.
     */
    lifecycle: RegistryIssue[];

    /**
     * Separate source-list defects.
     */
    filterListDefects: FilterListDefect[];
}

/**
 * Report creation input.
 */
export interface DifferentialReportInput {
    /**
     * Shared report metadata.
     */
    metadata: ReportMetadataData;

    /**
     * Compared lines across all adapters.
     */
    observations: readonly DifferenceObservation[];

    /**
     * Known-difference registry, or an empty in-memory registry.
     */
    registry?: KnownDifferenceRegistryData;

    /**
     * Whether the run covers only a part of the corpus or of the adapters. Such a run cannot prove an exact
     * count, so it does not report stale entries and counts below the registry. Every other lifecycle issue
     * is still reported.
     */
    partial?: boolean;

    /**
     * Corpus revisions that the registry cannot cover, for example a candidate uBO revision. A partial run does
     * not check the counts of these revisions. An unexplained difference in them still fails.
     */
    unregisteredRevisions?: readonly string[];

    /**
     * Separate source-list defects.
     */
    filterListDefects?: FilterListDefect[];

    /**
     * Maximum unexpected examples per cluster in Markdown.
     */
    markdownExamplesPerCluster?: number;

    /**
     * Minimizer called once for the first unexplained example of each cluster.
     */
    minimize?: (difference: AnalyzedDifference) => string | undefined;
}

/**
 * Contents of the written report files.
 */
export interface DifferentialReportFiles {
    /**
     * JSON report content.
     */
    reportJson: string;

    /**
     * Markdown report content.
     */
    reportMarkdown: string;

    /**
     * JSONL content with every discrepancy.
     */
    discrepanciesJsonl: string;
}

/**
 * Structured report and its three deterministic serializations.
 */
export interface DifferentialReportArtifacts extends DifferentialReportFiles {
    /**
     * Structured summary report.
     */
    report: DifferentialReportData;
}

/**
 * Paths written by the report renderer.
 */
export interface DifferentialReportPaths {
    /**
     * Atomically replaced manifest that selects the current complete generation.
     */
    manifest: string;

    /**
     * JSON report path.
     */
    json: string;

    /**
     * Markdown report path.
     */
    markdown: string;

    /**
     * JSONL discrepancy path.
     */
    jsonl: string;
}

/**
 * Explicit output boundary used by tests and embedded integrations.
 */
export interface DifferentialReportWriteOptions {
    /**
     * Existing AGTree package root with verified package identity and .differential ignore coverage.
     */
    packageRoot?: string;

    /**
     * Optional safe single-component subdirectory below .differential for one reference report.
     */
    outputSlot?: string;
}

/**
 * Differential lifecycle totals and deterministic JSON, Markdown, and JSONL renderers.
 */
export class DifferentialReport {
    /**
     * Creates a redacted report and all output formats.
     *
     * @param input Observations, registry, metadata, and rendering options.
     *
     * @returns Structured report and deterministic serializations.
     */
    public static create(input: DifferentialReportInput): DifferentialReportArtifacts {
        const analysis = DifferenceClusterer.cluster(input.observations);
        const registry = input.registry ?? DifferentialReport.emptyRegistry(input.observations[0]?.reference);
        const observationIds = new Map<AnalyzedDifference, string>();
        const lifecycle = KnownDifferenceLifecycle.evaluate(registry, analysis.differences.map((difference, index) => {
            const observationId = `observation-${index}`;
            observationIds.set(difference, observationId);
            return {
                observationId,
                key: difference.key,
                field: difference.field,
                family: difference.family,
                signature: difference.signature,
                input: difference.input,
                corpusRevision: difference.corpusRevision,
                count: 1,
                aspect: difference.aspect,
                fixture: difference.fixture,
            };
        }), {
            partial: input.partial,
            unregisteredRevisions: input.unregisteredRevisions,
        });
        const minimizedClusters = new Set<string>();
        const minimizationIssues: RegistryIssue[] = [];
        if (input.minimize) {
            for (const difference of analysis.differences) {
                const observationId = observationIds.get(difference)!;
                if (!lifecycle.explanations[observationId] && !minimizedClusters.has(difference.key)) {
                    minimizedClusters.add(difference.key);
                    try {
                        const minimized = input.minimize(difference);
                        if (minimized !== undefined) {
                            if (minimized.length > difference.input.length) {
                                throw new Error('The minimized input is longer than the original input');
                            }
                            difference.minimizedInput = minimized;
                        }
                    } catch (error) {
                        const message = DifferentialReport.minimizationMessage(difference, error);
                        difference.minimizationError = message;
                        minimizationIssues.push({
                            kind: RegistryIssueKind.Minimization,
                            clusterKey: difference.key,
                            message: `Minimization failed for ${difference.key}: ${message}`,
                        });
                    }
                }
            }
        }
        const orderedDifferences = [...analysis.differences].sort((a, b) => (
            TextOrder.compare(a.key, b.key)
            || TextOrder.compare(a.provenance.file, b.provenance.file)
            || a.provenance.line - b.provenance.line
            || TextOrder.compare(a.adapter, b.adapter)
            || TextOrder.compare(a.input, b.input)
        ));
        const renderedDifferences = orderedDifferences.map((difference) => ({
            key: difference.key,
            discrepancy: DifferentialReport.discrepancy(
                difference,
                registry,
                lifecycle.explanations[observationIds.get(difference)!],
            ),
        }));
        const discrepancies = renderedDifferences.map(({ discrepancy }) => discrepancy);
        const discrepanciesByCluster = new Map<string, DifferentialDiscrepancy[]>();
        for (const { key, discrepancy } of renderedDifferences) {
            const members = discrepanciesByCluster.get(key) ?? [];
            members.push(discrepancy);
            discrepanciesByCluster.set(key, members);
        }
        const safeClusterKeys = new Map<string, string>();
        for (const difference of analysis.differences) {
            if (difference.reference === ReferenceKind.CoreLibs) {
                safeClusterKeys.set(difference.key, DifferentialReport.identity(difference).key);
            }
        }
        const clusters = analysis.clusters.map((cluster) => (
            DifferentialReport.clusterSummary(
                cluster,
                discrepanciesByCluster.get(cluster.key) ?? [],
                safeClusterKeys.get(cluster.key),
            )
        ));
        const fieldStates = DifferentialReport.fieldStates(input.observations);
        const report: DifferentialReportData = {
            schema: DIFFERENTIAL_REPORT_SCHEMA,
            status: minimizationIssues.length > 0 ? OperationStatus.Failed : lifecycle.status,
            meta: input.metadata,
            totals: DifferentialReport.totals(input.observations, discrepancies, fieldStates),
            fieldStates,
            groupings: DifferentialReport.groupings(discrepancies),
            clusters,
            lifecycle: DifferentialReport.lifecycleIssues(
                [...lifecycle.issues, ...minimizationIssues],
                safeClusterKeys,
            ),
            filterListDefects: input.filterListDefects ?? [],
        };
        const redacted = ReportMetadata.redact({ report, discrepancies });
        return {
            report: redacted.report,
            reportJson: `${JSON.stringify(redacted.report, null, 4)}\n`,
            reportMarkdown: DifferentialReport.markdown(
                redacted.report,
                redacted.discrepancies,
                input.markdownExamplesPerCluster ?? 3,
            ),
            discrepanciesJsonl: redacted.discrepancies.length > 0
                ? `${redacted.discrepancies.map((difference) => JSON.stringify(difference)).join('\n')}\n`
                : '',
        };
    }

    /**
     * Writes a complete artifact set below the package-local gitignored directory.
     *
     * @param artifacts Report artifacts.
     * @param options Explicit package-root injection for tests and embedded integrations.
     *
     * @returns Written report paths.
     */
    public static write(
        artifacts: DifferentialReportFiles,
        options: DifferentialReportWriteOptions = {},
    ): DifferentialReportPaths {
        const packageRoot = realpathSync(options.packageRoot ?? PACKAGE_ROOT);
        DifferentialReport.validatePackageRoot(packageRoot);
        const outputDirectory = DifferentialReport.outputDirectory(packageRoot, options.outputSlot);
        if (existsSync(outputDirectory)) {
            const outputStats = lstatSync(outputDirectory);
            if (outputStats.isSymbolicLink() || !outputStats.isDirectory()) {
                throw new Error('The .differential output directory cannot be a symlink or non-directory escape');
            }
        }
        const rootOutputDirectory = path.join(packageRoot, OUTPUT_DIRECTORY_NAME);
        if (existsSync(rootOutputDirectory)) {
            const rootStats = lstatSync(rootOutputDirectory);
            if (rootStats.isSymbolicLink() || !rootStats.isDirectory()) {
                throw new Error('The .differential output directory cannot be a symlink or non-directory escape');
            }
        }

        const generation = DifferentialReport.artifactGeneration(artifacts);
        const generationDirectory = path.join(outputDirectory, generation);
        const reservedStaging = new Set<string>();
        const generationStaging = DifferentialReport.stagingPath(outputDirectory, reservedStaging);
        const manifestStaging = DifferentialReport.stagingPath(outputDirectory, reservedStaging);
        const recoveryPaths = DifferentialReport.plannedRecoveryPaths(
            packageRoot,
            outputDirectory,
            generation,
        );
        const plannedPaths = [
            outputDirectory,
            path.join(outputDirectory, MANIFEST_NAME),
            generationDirectory,
            generationStaging,
            manifestStaging,
            path.join(manifestStaging, MANIFEST_NAME),
            ...ARTIFACTS.map((artifact) => path.join(generationDirectory, artifact.file)),
            ...ARTIFACTS.map((artifact) => path.join(generationStaging, artifact.file)),
            ...recoveryPaths,
        ];
        DifferentialReport.assertGitIgnored(packageRoot, plannedPaths, [
            outputDirectory,
            generationDirectory,
            generationStaging,
            manifestStaging,
        ]);
        if (!existsSync(outputDirectory)) {
            mkdirSync(outputDirectory, { recursive: true });
        }
        for (const recoveryPath of recoveryPaths) {
            rmSync(recoveryPath, { recursive: true, force: true });
        }

        DifferentialReport.prepareGeneration(
            generationDirectory,
            generationStaging,
            artifacts,
        );
        DifferentialReport.interruptWrite();
        mkdirSync(manifestStaging);
        try {
            const stagedManifest = path.join(manifestStaging, MANIFEST_NAME);
            const manifest = `${JSON.stringify({ schema: MANIFEST_SCHEMA, generation })}\n`;
            writeFileSync(stagedManifest, manifest, 'utf8');
            renameSync(stagedManifest, path.join(outputDirectory, MANIFEST_NAME));
            return {
                manifest: path.join(outputDirectory, MANIFEST_NAME),
                json: path.join(generationDirectory, 'report.json'),
                markdown: path.join(generationDirectory, 'report.md'),
                jsonl: path.join(generationDirectory, 'discrepancies.jsonl'),
            };
        } finally {
            rmSync(manifestStaging, { recursive: true, force: true });
        }
    }

    /**
     * Resolves the validated output directory below the package root.
     *
     * @param packageRoot Real package root.
     * @param slot Optional safe single-component output slot.
     *
     * @returns Absolute output directory path.
     */
    private static outputDirectory(packageRoot: string, slot?: string): string {
        const root = path.join(packageRoot, OUTPUT_DIRECTORY_NAME);
        if (slot === undefined) {
            return root;
        }
        if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slot)) {
            throw new Error('Differential output slot must be a safe single-component name');
        }
        return path.join(root, slot);
    }

    /**
     * Verifies the embedded package identity before any output planning or writes.
     *
     * @param packageRoot Real package root.
     */
    private static validatePackageRoot(packageRoot: string): void {
        let packageName: unknown;
        try {
            const manifest = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as {
                name?: unknown;
            };
            packageName = manifest.name;
        } catch (error) {
            throw new Error('Differential output requires a readable AGTree package.json identity', { cause: error });
        }
        if (packageName !== PACKAGE_NAME) {
            throw new Error(`Differential output requires the ${PACKAGE_NAME} package identity`);
        }
    }

    /**
     * Requires Git to ignore every exact path that may be written or recovered.
     *
     * @param packageRoot Real package root.
     * @param plannedPaths Absolute artifact, staging, manifest, and recovery paths.
     * @param plannedDirectories Nonexistent paths that will be created as directories.
     */
    private static assertGitIgnored(
        packageRoot: string,
        plannedPaths: readonly string[],
        plannedDirectories: readonly string[],
    ): void {
        const repository = spawnSync('git', ['rev-parse', '--show-toplevel'], {
            cwd: packageRoot,
            encoding: 'utf8',
        });
        if (repository.error || repository.status !== 0 || !repository.stdout.trim()) {
            throw new Error('Differential output requires a Git repository for check-ignore validation');
        }
        const repositoryRoot = realpathSync(repository.stdout.trim());
        const relativePaths = [...new Set(plannedPaths.map((plannedPath) => {
            const relative = path.relative(repositoryRoot, plannedPath);
            if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
                throw new Error('A planned differential output path escapes the Git repository');
            }
            const gitPath = relative.split(path.sep).join('/');
            const existingDirectory = existsSync(plannedPath) && lstatSync(plannedPath).isDirectory();
            return plannedDirectories.includes(plannedPath) || existingDirectory ? `${gitPath}/` : gitPath;
        }))].sort();
        DifferentialReport.assertNoTrackedPaths(repositoryRoot, relativePaths);
        const checked = spawnSync('git', ['check-ignore', '--no-index', '--stdin', '-z'], {
            cwd: repositoryRoot,
            encoding: 'utf8',
            input: `${relativePaths.join('\0')}\0`,
            maxBuffer: 10 * 1024 * 1024,
        });
        const ignored = new Set((checked.stdout || '').split('\0').filter(Boolean));
        const missing = relativePaths.filter((relativePath) => !ignored.has(relativePath));
        if (checked.error || checked.status !== 0 || missing.length > 0) {
            throw new Error('Git check-ignore rejected one or more planned differential output paths');
        }
    }

    /**
     * Rejects planned paths that already have any index entry, including intent-to-add entries.
     *
     * @param repositoryRoot Real Git repository root.
     * @param relativePaths Repository-relative planned paths.
     */
    private static assertNoTrackedPaths(repositoryRoot: string, relativePaths: readonly string[]): void {
        const tracked = spawnSync('git', ['--literal-pathspecs', 'ls-files', '-z', '--', ...relativePaths], {
            cwd: repositoryRoot,
            encoding: 'utf8',
            maxBuffer: 10 * 1024 * 1024,
        });
        if (tracked.error || tracked.status !== 0) {
            throw new Error('Git ls-files could not validate planned differential output paths');
        }
        if (tracked.stdout.length > 0) {
            throw new Error('Git ls-files found tracked or staged differential output paths');
        }
    }

    /**
     * Allocates an exact staging path without creating it before Git validation.
     *
     * @param outputDirectory Package-local output directory.
     * @param reserved Paths already allocated for this write.
     *
     * @returns Nonexistent staging directory path.
     */
    private static stagingPath(outputDirectory: string, reserved: Set<string>): string {
        let candidate: string;
        do {
            candidate = path.join(outputDirectory, `${TEMPORARY_PREFIX}${randomUUID()}`);
        } while (reserved.has(candidate) || existsSync(candidate));
        reserved.add(candidate);
        return candidate;
    }

    /**
     * Lists every path that recovery or stale-file cleanup may remove.
     *
     * @param packageRoot Real package root.
     * @param outputDirectory Package-local output directory.
     * @param generation Generation being written.
     *
     * @returns Unique recovery paths, including all descendants.
     */
    private static plannedRecoveryPaths(
        packageRoot: string,
        outputDirectory: string,
        generation: string,
    ): string[] {
        const recoveryPaths: string[] = [];
        for (const entry of readdirSync(packageRoot)) {
            if (entry.startsWith(LEGACY_TEMPORARY_PREFIX)) {
                DifferentialReport.addPathAndDescendants(path.join(packageRoot, entry), recoveryPaths);
            }
        }
        if (existsSync(outputDirectory)) {
            const current = DifferentialReport.currentGeneration(outputDirectory);
            if (current === null) {
                DifferentialReport.addPathAndDescendants(path.join(outputDirectory, MANIFEST_NAME), recoveryPaths);
            }
            for (const entry of readdirSync(outputDirectory)) {
                if (entry.startsWith(TEMPORARY_PREFIX)
                    || (entry.startsWith(GENERATION_PREFIX) && entry !== current)) {
                    DifferentialReport.addPathAndDescendants(path.join(outputDirectory, entry), recoveryPaths);
                }
            }
            const generationDirectory = path.join(outputDirectory, generation);
            if (existsSync(generationDirectory) && lstatSync(generationDirectory).isDirectory()) {
                for (const entry of readdirSync(generationDirectory)) {
                    if (!ARTIFACTS.some((artifact) => artifact.file === entry)) {
                        DifferentialReport.addPathAndDescendants(
                            path.join(generationDirectory, entry),
                            recoveryPaths,
                        );
                    }
                }
            }
        }
        return [...new Set(recoveryPaths)].sort((a, b) => a.length - b.length || TextOrder.compare(a, b));
    }

    /**
     * Adds a path and, unless it is a symlink, all of its descendants to a recovery plan.
     *
     * @param plannedPath File, directory, or symlink path.
     * @param recoveryPaths Destination recovery plan.
     */
    private static addPathAndDescendants(plannedPath: string, recoveryPaths: string[]): void {
        recoveryPaths.push(plannedPath);
        if (!existsSync(plannedPath)) {
            return;
        }
        const stats = lstatSync(plannedPath);
        if (!stats.isDirectory() || stats.isSymbolicLink()) {
            return;
        }
        for (const entry of readdirSync(plannedPath)) {
            DifferentialReport.addPathAndDescendants(path.join(plannedPath, entry), recoveryPaths);
        }
    }

    /**
     * Reads a valid current manifest without following a symlink.
     *
     * @param outputDirectory Package-local ignored output directory.
     *
     * @returns Selected generation, or null for an absent or invalid manifest.
     */
    private static currentGeneration(outputDirectory: string): string | null {
        const manifestPath = path.join(outputDirectory, MANIFEST_NAME);
        try {
            const stats = lstatSync(manifestPath);
            if (!stats.isFile() || stats.isSymbolicLink()) {
                return null;
            }
            const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
                schema?: unknown;
                generation?: unknown;
            };
            if (manifest.schema === MANIFEST_SCHEMA
                && typeof manifest.generation === 'string'
                && /^generation-[a-f0-9]{64}$/.test(manifest.generation)) {
                return manifest.generation;
            }
        } catch {
            return null;
        }
        return null;
    }

    /**
     * Derives a deterministic content-addressed generation name.
     *
     * @param artifacts Complete artifact set.
     *
     * @returns Immutable generation directory name.
     */
    private static artifactGeneration(artifacts: DifferentialReportFiles): string {
        const hash = createHash('sha256');
        for (const artifact of ARTIFACTS) {
            hash.update(artifacts[artifact.content]).update('\0');
        }
        return `${GENERATION_PREFIX}${hash.digest('hex')}`;
    }

    /**
     * Stages every artifact before exposing its generation directory.
     *
     * @param generationDirectory Final immutable generation directory.
     * @param stagingDirectory Prevalidated staging directory.
     * @param artifacts Complete artifact set.
     */
    private static prepareGeneration(
        generationDirectory: string,
        stagingDirectory: string,
        artifacts: DifferentialReportFiles,
    ): void {
        mkdirSync(stagingDirectory);
        try {
            for (const artifact of ARTIFACTS) {
                writeFileSync(path.join(stagingDirectory, artifact.file), artifacts[artifact.content], 'utf8');
            }
            if (existsSync(generationDirectory)) {
                const stats = lstatSync(generationDirectory);
                if (stats.isSymbolicLink() || !stats.isDirectory()) {
                    throw new Error('A differential generation cannot be a symlink or non-directory');
                }
                DifferentialReport.verifyGeneration(generationDirectory, artifacts);
            } else {
                renameSync(stagingDirectory, generationDirectory);
            }
        } finally {
            rmSync(stagingDirectory, { recursive: true, force: true });
        }
    }

    /**
     * Verifies that an existing content-addressed generation still has the expected complete bytes.
     *
     * @param generationDirectory Existing generation directory.
     * @param artifacts Expected artifact set.
     */
    private static verifyGeneration(
        generationDirectory: string,
        artifacts: DifferentialReportFiles,
    ): void {
        for (const artifact of ARTIFACTS) {
            const artifactPath = path.join(generationDirectory, artifact.file);
            const stats = lstatSync(artifactPath);
            if (!stats.isFile() || stats.isSymbolicLink()
                || readFileSync(artifactPath, 'utf8') !== artifacts[artifact.content]) {
                throw new Error(
                    'The selected differential generation is incomplete or does not match its content hash',
                );
            }
        }
    }

    /**
     * Supports test-only process termination and exceptions before the atomic manifest replacement.
     */
    private static interruptWrite(): void {
        if (process.env.NODE_ENV !== 'test') {
            return;
        }
        const failpoint = process.env[FAILPOINT_VARIABLE];
        if (failpoint === WriteFailpoint.SigKill) {
            process.kill(process.pid, 'SIGKILL');
        }
        if (failpoint === WriteFailpoint.Throw) {
            throw new Error('Differential report test failpoint');
        }
    }

    /**
     * Creates an empty in-memory registry when no file registry is supplied.
     *
     * @param reference Reference kind.
     *
     * @returns Empty registry.
     */
    private static emptyRegistry(reference = ReferenceKind.Ubo): KnownDifferenceRegistryData {
        return {
            reference,
            baseline: reference === ReferenceKind.Released ? RegistryBaseline.V5 : undefined,
            lock: 'in-memory.lock.json',
            entries: [],
        };
    }

    /**
     * Converts an analyzed difference into its complete JSONL record.
     *
     * @param difference Analyzed difference.
     * @param registry Known-difference registry.
     * @param registryEntry Matched entry identifier.
     *
     * @returns Complete discrepancy record.
     */
    private static discrepancy(
        difference: AnalyzedDifference,
        registry: KnownDifferenceRegistryData,
        registryEntry?: string,
    ): DifferentialDiscrepancy {
        const entry = registry.entries.find((candidate) => candidate.id === registryEntry);
        const sensitive = difference.reference === ReferenceKind.CoreLibs;
        const identity = DifferentialReport.identity(difference);
        return {
            input: difference.input,
            reference: difference.reference,
            adapter: difference.adapter,
            provenance: difference.provenance,
            corpusRevision: difference.corpusRevision,
            fixture: difference.fixture,
            dialect: difference.dialect,
            aspect: difference.aspect,
            leftOutput: sensitive ? REDACTED : difference.leftOutput ?? 'unavailable',
            rightOutput: difference.rightOutput ?? 'unavailable',
            leftRecord: sensitive ? REDACTED : difference.leftRecord,
            rightRecord: difference.rightRecord,
            comparison: difference.comparison,
            differingFields: difference.differingFields,
            field: difference.field,
            family: difference.family,
            signature: identity.signature,
            key: identity.key,
            explanation: difference.explanation,
            minimizedInput: difference.minimizedInput,
            minimizationError: difference.minimizationError,
            class: entry?.class ?? difference.explanation?.class ?? DifferentialDisposition.Unexplained,
            registryEntry,
        };
    }

    /**
     * Selects public derived identity fields at the artifact boundary.
     *
     * @param difference Analyzed difference.
     *
     * @returns Public signature and cluster key.
     */
    private static identity(difference: AnalyzedDifference): { signature: string; key: string } {
        if (difference.reference === ReferenceKind.CoreLibs) {
            return {
                signature: REDACTED,
                key: `${difference.field} :: ${difference.family} :: ${REDACTED}`,
            };
        }
        return { signature: difference.signature, key: difference.key };
    }

    /**
     * Gets the public message of a failed minimization.
     *
     * A message from a sensitive reference can contain its paths or diagnostics. Only the differential command
     * error is documented to have a neutral message, so every other message is redacted.
     *
     * @param difference Difference that could not be minimized.
     * @param error Error thrown by the minimizer.
     *
     * @returns Error message, or a redaction marker.
     */
    private static minimizationMessage(difference: AnalyzedDifference, error: unknown): string {
        if (difference.reference === ReferenceKind.CoreLibs && !(error instanceof DifferentialCliError)) {
            return REDACTED;
        }
        return error instanceof Error ? error.message : String(error);
    }

    /**
     * Replaces sensitive cluster keys in lifecycle messages at the artifact boundary.
     *
     * @param issues Original lifecycle issues.
     * @param safeClusterKeys Public keys keyed by original cluster key.
     *
     * @returns Public lifecycle issues.
     */
    private static lifecycleIssues(
        issues: RegistryIssue[],
        safeClusterKeys: ReadonlyMap<string, string>,
    ): RegistryIssue[] {
        return issues.map((issue) => {
            const safeKey = issue.clusterKey === undefined ? undefined : safeClusterKeys.get(issue.clusterKey);
            if (issue.clusterKey === undefined || safeKey === undefined) {
                return issue;
            }
            return {
                ...issue,
                clusterKey: safeKey,
                message: issue.message.replaceAll(issue.clusterKey, safeKey),
            };
        });
    }

    /**
     * Converts a cluster to its summary after matching every member observation.
     *
     * @param cluster Difference cluster.
     * @param members Matched and unexplained member records.
     * @param safeKey Redacted cluster key for sensitive references.
     *
     * @returns Cluster summary.
     */
    private static clusterSummary(
        cluster: DifferenceCluster,
        members: DifferentialDiscrepancy[],
        safeKey?: string,
    ): DifferentialClusterSummary {
        const registryEntries = [...new Set(members.map((member) => member.registryEntry).filter((
            (entry): entry is string => entry !== undefined
        )))].sort();
        const classes = [...new Set(members.map((member) => member.class))];
        return {
            key: safeKey ?? cluster.key,
            field: cluster.field,
            family: cluster.family,
            signature: safeKey === undefined ? cluster.signature : REDACTED,
            count: cluster.count,
            active: cluster.active,
            class: classes.length === 1 ? classes[0] : DifferentialDisposition.Mixed,
            registryEntry: registryEntries.length === 1 ? registryEntries[0] : undefined,
            registryEntries,
            explanation: cluster.explanation,
        };
    }

    /**
     * Counts all field states for every adapter and canonical field.
     *
     * @param observations Compared lines.
     *
     * @returns Complete field-state counters.
     */
    private static fieldStates(observations: readonly DifferenceObservation[]): AdapterFieldStates {
        const totals: AdapterFieldStates = {};
        for (const observation of observations) {
            if (!DifferentialReport.isCanonicalObservation(observation)) {
                continue;
            }
            totals[observation.adapter] ??= DifferentialReport.emptyFieldStates();
            for (const field of CANONICAL_FIELDS) {
                totals[observation.adapter][field][observation.comparison[field]] += 1;
            }
        }
        return totals;
    }

    /**
     * Tests whether an observation belongs to the canonical comparison model.
     *
     * @param observation Compared observation.
     *
     * @returns True for canonical observations.
     */
    private static isCanonicalObservation(observation: DifferenceObservation): boolean {
        return observation.aspect === undefined || observation.aspect === AdapterAspect.Canonical;
    }

    /**
     * Creates zero counters for every field and comparison state.
     *
     * @returns Zero field-state counters.
     */
    private static emptyFieldStates(): Record<CanonicalField, Record<ComparisonState, number>> {
        return Object.fromEntries(CANONICAL_FIELDS.map((field) => [
            field,
            Object.fromEntries(Object.values(ComparisonState).map((state) => [state, 0])),
        ])) as Record<CanonicalField, Record<ComparisonState, number>>;
    }

    /**
     * Calculates totals without treating not-exposed as a field match.
     *
     * @param observations Compared lines.
     * @param discrepancies Analyzed discrepancies.
     * @param fieldStates Complete field-state counters.
     *
     * @returns Run totals.
     */
    private static totals(
        observations: readonly DifferenceObservation[],
        discrepancies: readonly DifferentialDiscrepancy[],
        fieldStates: AdapterFieldStates,
    ): DifferentialTotals {
        const lists = new Set<string>();
        const lines = new Set<string>();
        const notExposed: AdapterNotExposed = {};
        let comparableRules = 0;
        let matching = 0;
        let unsupported = 0;
        let nonComparable = 0;
        for (const observation of observations) {
            lists.add(observation.provenance.file);
            lines.add(`${observation.provenance.file}\u0000${observation.provenance.line}\u0000${observation.input}`);
        }
        for (const observation of observations) {
            if (!DifferentialReport.isCanonicalObservation(observation)) {
                continue;
            }
            notExposed[observation.adapter] ??= Object.fromEntries(
                CANONICAL_FIELDS.map((field) => [field, 0]),
            ) as Record<CanonicalField, number>;
            const states = CANONICAL_FIELDS.map((field) => observation.comparison[field]);
            const comparable = states.some((state) => (
                state === ComparisonState.Match || state === ComparisonState.Differ
            ));
            const differs = states.includes(ComparisonState.Differ);
            if (comparable) {
                comparableRules += 1;
            }
            if (comparable && !differs) {
                matching += 1;
            }
            if (states.includes(ComparisonState.Unsupported)) {
                unsupported += 1;
            }
            if (states.includes(ComparisonState.NonComparable)) {
                nonComparable += 1;
            }
        }
        for (const adapter of Object.keys(notExposed)) {
            for (const field of CANONICAL_FIELDS) {
                notExposed[adapter][field] = fieldStates[adapter][field][ComparisonState.NotExposed];
            }
        }
        const canonicalDiscrepancies = discrepancies.filter(
            (difference) => difference.differingFields.length > 0,
        );
        const aspectDiscrepancies = discrepancies.filter(
            (difference) => difference.differingFields.length === 0,
        );
        const aspects: Partial<Record<AdapterAspect, number>> = {};
        for (const difference of aspectDiscrepancies) {
            if (difference.aspect !== undefined) {
                aspects[difference.aspect] = (aspects[difference.aspect] ?? 0) + 1;
            }
        }
        return {
            lists: lists.size,
            lines: lines.size,
            comparableRules,
            matching,
            mismatching: canonicalDiscrepancies.length,
            aspectMismatching: aspectDiscrepancies.length,
            aspects,
            intentionallyDifferent: discrepancies.filter((difference) => difference.registryEntry !== undefined).length,
            unsupported,
            nonComparable,
            notExposed,
            matchPercentage: comparableRules === 0 ? 0 : (matching / comparableRules) * 100,
        };
    }

    /**
     * Groups discrepancies and sorts every grouping by key.
     *
     * @param discrepancies Complete discrepancies.
     *
     * @returns Deterministic groupings.
     */
    private static groupings(discrepancies: readonly DifferentialDiscrepancy[]): DifferentialGroupings {
        const groupings: DifferentialGroupings = {
            family: {}, class: {}, list: {}, cluster: {},
        };
        for (const difference of discrepancies) {
            DifferentialReport.increment(groupings.family, difference.family);
            DifferentialReport.increment(groupings.class, difference.class);
            DifferentialReport.increment(groupings.list, difference.provenance.file);
            DifferentialReport.increment(groupings.cluster, difference.key);
        }
        for (const group of Object.values(groupings)) {
            for (const [key, value] of Object.entries(group).sort(([a], [b]) => TextOrder.compare(a, b))) {
                delete group[key];
                Object.assign(group, { [key]: value });
            }
        }
        return groupings;
    }

    /**
     * Increments one grouping counter.
     *
     * @param group Group counters.
     * @param key Group key.
     */
    private static increment(group: Record<string, number>, key: string): void {
        Object.assign(group, { [key]: (group[key] ?? 0) + 1 });
    }

    /**
     * Renders the summary and unexpected discrepancies as Markdown.
     *
     * @param report Structured report.
     * @param discrepancies Every discrepancy.
     * @param examplesPerCluster Maximum unexpected examples per cluster.
     *
     * @returns Markdown report.
     */
    private static markdown(
        report: DifferentialReportData,
        discrepancies: readonly DifferentialDiscrepancy[],
        examplesPerCluster: number,
    ): string {
        const lines = [
            '# Differential report',
            '',
            `- Status: ${report.status}`,
            `- Match percentage: ${report.totals.matchPercentage}%`,
            '- Match percentage is informational only and never determines status.',
            '',
            ...DifferentialReport.metadataLines(report.meta),
            '## Totals',
            '',
            '| Lists | Lines | Comparable | Matching | Mismatching | Aspect mismatching '
                + '| Intentional | Unsupported | Non-comparable |',
            '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
            `| ${report.totals.lists} | ${report.totals.lines} | ${report.totals.comparableRules} `
                + `| ${report.totals.matching} | ${report.totals.mismatching} `
                + `| ${report.totals.aspectMismatching} `
                + `| ${report.totals.intentionallyDifferent} | ${report.totals.unsupported} `
                + `| ${report.totals.nonComparable} |`,
            '',
            ...DifferentialReport.fieldStateLines(report.fieldStates),
            ...DifferentialReport.groupingLines(report.groupings),
            ...DifferentialReport.lifecycleLines(report.lifecycle),
            '## Clusters',
            '',
            '| Count | Active | Class | Registry entry | Key |',
            '| ---: | ---: | --- | --- | --- |',
            ...report.clusters.map((cluster) => (
                `| ${cluster.count} | ${cluster.active} | ${cluster.class} `
                + `| ${cluster.registryEntries.length > 0 ? cluster.registryEntries.join(', ') : 'unexplained'} `
                + `| ${DifferentialReport.escape(cluster.key)} |`
            )),
            '',
            '## Unexpected discrepancies',
            '',
        ];
        const unexpected = discrepancies.filter((difference) => difference.registryEntry === undefined);
        if (unexpected.length === 0) {
            lines.push('None.', '');
        }
        const keys = [...new Set(unexpected.map((difference) => difference.key))].sort();
        for (const key of keys) {
            const examples = unexpected.filter((difference) => difference.key === key).slice(0, examplesPerCluster);
            for (const difference of examples) {
                lines.push(...DifferentialReport.discrepancyLines(difference));
            }
        }
        lines.push('## Filter-list defects', '');
        if (report.filterListDefects.length === 0) {
            lines.push('None.', '');
        }
        for (const defect of report.filterListDefects) {
            lines.push(
                `- ${DifferentialReport.escape(defect.provenance.file)}:${defect.provenance.line}: `
                    + `${DifferentialReport.escape(defect.text)} — ${DifferentialReport.escape(defect.explanation)}`,
                `  - References: ${defect.references.join(', ')}`,
            );
        }
        lines.push('');
        return lines.join('\n');
    }

    /**
     * Renders all shared report metadata.
     *
     * @param metadata Shared metadata.
     *
     * @returns Markdown metadata lines.
     */
    private static metadataLines(metadata: ReportMetadataData): string[] {
        return [
            '## Metadata',
            '',
            `- AGTree revision: ${metadata.agtreeRev}`,
            `- Dirty: ${metadata.dirty}`,
            `- Dist SHA-256: ${metadata.distSha256}`,
            `- Reference dist SHA-256: ${metadata.referenceDistSha256 ?? 'unavailable'}`,
            `- Stale source: ${metadata.staleSrc}`,
            `- Reference revisions: ${JSON.stringify(metadata.refs)}`,
            `- Corpus: ${JSON.stringify(metadata.corpus)}`,
            `- Runtime: ${metadata.runtime.type} ${metadata.runtime.version}`,
            `- OS: ${metadata.os.platform} ${metadata.os.release} ${metadata.os.arch}`,
            `- CPU: ${metadata.cpu.model}; ${metadata.cpu.cores} cores`,
            `- Memory GiB: ${metadata.memGb}`,
            `- Load before: ${metadata.load.before.join(', ')}`,
            `- Load after: ${metadata.load.after.join(', ')}`,
            `- Method: ${JSON.stringify(metadata.method)}`,
            `- Command: ${metadata.commandLine.join(' ')}`,
            `- Recorded at: ${metadata.recordedAt}`,
            `- Warnings: ${metadata.warnings.length > 0 ? metadata.warnings.join('; ') : 'none'}`,
            '',
        ];
    }

    /**
     * Renders all field states and explicit not-exposed counts.
     *
     * @param fieldStates Field-state counters.
     *
     * @returns Markdown field-state lines.
     */
    private static fieldStateLines(fieldStates: AdapterFieldStates): string[] {
        const states = Object.values(ComparisonState);
        const lines = [
            '## Field states by adapter',
            '',
            `| Adapter | Field | ${states.join(' | ')} |`,
            `| --- | --- | ${states.map(() => '---:').join(' | ')} |`,
        ];
        for (const adapter of Object.keys(fieldStates).sort()) {
            for (const field of CANONICAL_FIELDS) {
                lines.push(
                    `| ${DifferentialReport.escape(adapter)} | ${field} `
                    + `| ${states.map((state) => fieldStates[adapter][field][state]).join(' | ')} |`,
                );
            }
        }
        lines.push('');
        return lines;
    }

    /**
     * Renders discrepancy groupings.
     *
     * @param groupings Group counters.
     *
     * @returns Markdown grouping lines.
     */
    private static groupingLines(groupings: DifferentialGroupings): string[] {
        const lines: string[] = [];
        for (const [name, group] of Object.entries(groupings)) {
            lines.push(`## Grouped by ${name}`, '', '| Name | Count |', '| --- | ---: |');
            for (const [key, count] of Object.entries(group)) {
                lines.push(`| ${DifferentialReport.escape(key)} | ${count} |`);
            }
            lines.push('');
        }
        return lines;
    }

    /**
     * Renders every lifecycle issue, so that a failed status always has a visible reason.
     *
     * @param issues Public lifecycle issues.
     *
     * @returns Markdown lifecycle lines.
     */
    private static lifecycleLines(issues: readonly RegistryIssue[]): string[] {
        if (issues.length === 0) {
            return ['## Lifecycle issues', '', 'None.', ''];
        }
        // One cluster gives one unexplained issue per observation, so equal rows are counted.
        const rows = new Map<string, number>();
        for (const issue of issues) {
            const row = [
                issue.kind,
                issue.entryId ?? '-',
                DifferentialReport.escape(issue.message),
                issue.expected === undefined ? '-' : DifferentialReport.escape(JSON.stringify(issue.expected)),
                issue.observed === undefined ? '-' : DifferentialReport.escape(JSON.stringify(issue.observed)),
            ].join(' | ');
            rows.set(row, (rows.get(row) ?? 0) + 1);
        }
        return [
            '## Lifecycle issues',
            '',
            '| Count | Kind | Registry entry | Message | Expected counts | Observed counts |',
            '| ---: | --- | --- | --- | --- | --- |',
            ...[...rows].map(([row, count]) => `| ${count} | ${row} |`),
            '',
        ];
    }

    /**
     * Renders one unexpected discrepancy with complete diagnostic evidence.
     *
     * @param difference Unexpected discrepancy.
     *
     * @returns Markdown discrepancy lines.
     */
    private static discrepancyLines(difference: DifferentialDiscrepancy): string[] {
        const referenceOutput = DifferentialReport.escapeDetail(DifferentialReport.serialize(difference.leftOutput));
        const candidateOutput = DifferentialReport.escapeDetail(DifferentialReport.serialize(difference.rightOutput));
        const referenceRecord = DifferentialReport.escapeDetail(DifferentialReport.serialize(difference.leftRecord));
        const candidateRecord = DifferentialReport.escapeDetail(DifferentialReport.serialize(difference.rightRecord));
        return [
            `### ${DifferentialReport.escapeDetail(difference.key)}`,
            '',
            `- Input: ${DifferentialReport.escapeDetail(difference.input)}`,
            `- Minimized input: ${DifferentialReport.escapeDetail(difference.minimizedInput ?? 'unavailable')}`,
            ...(difference.minimizationError
                ? [`- Minimization error: ${DifferentialReport.escapeDetail(difference.minimizationError)}`]
                : []),
            `- Provenance: ${DifferentialReport.escapeDetail(DifferentialReport.serialize(difference.provenance))}`,
            `- Dialect: ${difference.dialect ?? 'unspecified'}`,
            `- Differing fields: ${difference.differingFields.join(', ')}`,
            `- Reference output: ${referenceOutput}`,
            `- Candidate output: ${candidateOutput}`,
            `- Reference record: ${referenceRecord}`,
            `- Candidate record: ${candidateRecord}`,
            '',
        ];
    }

    /**
     * Serializes diagnostic evidence with a stable unavailable fallback.
     *
     * @param value Evidence value.
     *
     * @returns JSON text or an unavailable marker.
     */
    private static serialize(value: unknown): string {
        return JSON.stringify(value) ?? '"unavailable"';
    }

    /**
     * Escapes Markdown table and detail text.
     *
     * @param value Raw value.
     *
     * @returns Single-line escaped text.
     */
    private static escape(value: string): string {
        return value.replaceAll('|', '\\|').replaceAll('\n', ' ');
    }

    /**
     * Escapes line breaks without obscuring filter-rule text outside tables.
     *
     * @param value Raw value.
     *
     * @returns Single-line detail text.
     */
    private static escapeDetail(value: string): string {
        return value.replaceAll('\n', ' ');
    }
}
