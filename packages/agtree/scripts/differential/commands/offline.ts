import { existsSync } from 'node:fs';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { type LoadMetadata, type NodeReportMetadataDependencies, ReportMetadata } from '../../shared/report-metadata';
import { OperationStatus } from '../../shared/status';
import { ValidatorProduct } from '../adapter';
import { RELEASED_NORMALIZATIONS } from '../adapters/agtree-released';
import { type AnalyzedDifference } from '../cluster';
import { FilterListDefectDetector } from '../filter-defects';
import { KnownDifferenceRegistry, type KnownDifferenceRegistryData } from '../known-differences';
import {
    DifferentialReport,
    type DifferentialReportArtifacts,
    type DifferentialReportData,
    type DifferentialReportPaths,
    type DifferentialTotals,
    type FilterListDefect,
} from '../report';

import {
    OfflineCorpus,
    OfflineCorpusError,
    type OfflineDocument,
    OfflineSuite,
} from './corpus';
import { CandidateAdapterName, OfflineReferenceName } from './options';
import { ReleasedComparison } from './released-comparison';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Fixture whose rules use uBlock Origin syntax. Every other list targets AdGuard products.
 */
const UBO_FIXTURE_NAME = 'ubo-filters.txt';

const DEFAULT_SUITES: readonly OfflineSuite[] = [
    OfflineSuite.Fixtures,
    OfflineSuite.Mutants,
    OfflineSuite.Padding,
    OfflineSuite.Conversion,
];

const DEFAULT_ADAPTERS: readonly CandidateAdapterName[] = [
    CandidateAdapterName.Ast,
    CandidateAdapterName.Validator,
];

/**
 * Local metadata sources used by deterministic runs and tests.
 */
export interface OfflineMetadataOptions {
    /**
     * Clock used for the report timestamp.
     */
    readonly now?: NodeReportMetadataDependencies['now'];

    /**
     * Git command runner.
     */
    readonly git?: NodeReportMetadataDependencies['git'];

    /**
     * Runtime and machine values.
     */
    readonly environment?: NodeReportMetadataDependencies['environment'];

    /**
     * Load averages sampled for the run.
     */
    readonly load?: LoadMetadata;
}

/**
 * Injectable inputs for one offline differential run.
 */
export interface OfflineRunDependencies {
    /**
     * AGTree package root.
     */
    readonly packageRoot?: string;

    /**
     * Built entry point checked for report metadata.
     */
    readonly distPath?: string;

    /**
     * In-memory documents instead of files from the committed fixture directory.
     */
    readonly documents?: readonly OfflineDocument[];

    /**
     * Registries keyed by selected reference.
     */
    readonly registry?: Partial<Record<OfflineReferenceName, KnownDifferenceRegistryData>>;

    /**
     * Whether report artifacts are written below .differential.
     */
    readonly writeReport?: boolean;

    /**
     * Whether complete serialized artifacts are kept in the result.
     */
    readonly captureArtifacts?: boolean;

    /**
     * Metadata sources for deterministic runs.
     */
    readonly metadata?: OfflineMetadataOptions;

    /**
     * Exact command arguments recorded in report metadata.
     */
    readonly commandLine?: readonly string[];

    /**
     * Additional source-list defects merged with automatic detection.
     */
    readonly filterListDefects?: readonly FilterListDefect[];

    /**
     * Maximum examples per cluster in Markdown.
     */
    readonly markdownExamplesPerCluster?: number;
}

/**
 * Complete options for the offline previous-AGTree differential run.
 */
export interface OfflineRunOptions extends OfflineRunDependencies {
    /**
     * Selected previous-AGTree references.
     */
    readonly references?: readonly OfflineReferenceName[];

    /**
     * Selected candidate adapters.
     */
    readonly adapters?: readonly CandidateAdapterName[];

    /**
     * Selected offline corpus suites.
     */
    readonly suites?: readonly OfflineSuite[];

    /**
     * Optional total line limit for smoke runs.
     */
    readonly limit?: number;

    /**
     * Whether the first unexplained example of each cluster is minimized.
     */
    readonly minimize?: boolean;
}

/**
 * Summary for one reference report.
 */
export interface OfflineReportSummary {
    /**
     * Reference name.
     */
    readonly reference: OfflineReferenceName;

    /**
     * Report lifecycle status.
     */
    readonly status: OperationStatus;

    /**
     * Whether the registry counts were checked only as upper limits.
     */
    readonly partial: boolean;

    /**
     * Run totals.
     */
    readonly totals: DifferentialTotals;

    /**
     * Number of discrepancy clusters.
     */
    readonly clusters: number;

    /**
     * Number of lifecycle issues.
     */
    readonly lifecycle: number;

    /**
     * Structured report data.
     */
    readonly report: DifferentialReportData;

    /**
     * Written artifact paths when writing is enabled.
     */
    readonly paths?: DifferentialReportPaths;

    /**
     * Complete serialized artifacts when capture is enabled.
     */
    readonly artifacts?: DifferentialReportArtifacts;
}

/**
 * Combined outcome of an offline differential run.
 */
export interface OfflineRunResult {
    /**
     * Combined public status.
     */
    readonly status: OperationStatus;

    /**
     * Neutral skip or failure detail.
     */
    readonly reason?: string;

    /**
     * One report summary per reference.
     */
    readonly reports: OfflineReportSummary[];
}

/**
 * Offline previous-AGTree differential runner over the real corpus, derived variants, and released aspects.
 */
export class OfflineDifferential {
    /**
     * Runs all selected references and adapters without network access.
     *
     * @param options References, adapters, corpus selection, and report options.
     *
     * @returns Combined status and one report summary per reference.
     */
    public static run(options: OfflineRunOptions = {}): OfflineRunResult {
        const packageRoot = options.packageRoot ?? PACKAGE_ROOT;
        const distPath = options.distPath ?? path.join(packageRoot, 'dist', 'index.js');
        try {
            if (!existsSync(distPath)) {
                return {
                    status: OperationStatus.InfraUnavailable,
                    reason: 'Build the AGTree package before the differential command',
                    reports: [],
                };
            }
        } catch (error) {
            return {
                status: OperationStatus.InfraUnavailable,
                reason: OfflineDifferential.errorMessage('Cannot inspect the built AGTree entry point', error),
                reports: [],
            };
        }
        let documents: readonly OfflineDocument[];
        try {
            documents = options.documents ?? OfflineCorpus.load({
                packageRoot,
                suites: options.suites ?? DEFAULT_SUITES,
                limit: options.limit,
            });
        } catch (error) {
            if (error instanceof OfflineCorpusError) {
                return {
                    status: OperationStatus.InfraUnavailable,
                    reason: OfflineDifferential.errorMessage('Offline corpus unavailable', error),
                    reports: [],
                };
            }
            return {
                status: OperationStatus.InfraUnavailable,
                reason: OfflineDifferential.errorMessage('Offline corpus could not be loaded', error),
                reports: [],
            };
        }
        if (documents.length === 0) {
            return {
                status: OperationStatus.Skipped,
                reason: 'The selected differential corpus is empty',
                reports: [],
            };
        }
        const references = options.references ?? [OfflineReferenceName.V5, OfflineReferenceName.V4];
        const adapters = options.adapters ?? DEFAULT_ADAPTERS;
        const filterListDefects = [
            ...FilterListDefectDetector.detect(documents),
            ...(options.filterListDefects ?? []),
        ];
        const reports: OfflineReportSummary[] = [];
        for (const reference of references) {
            let registry: KnownDifferenceRegistryData;
            try {
                registry = KnownDifferenceRegistry.parse(
                    options.registry?.[reference]
                        ?? OfflineDifferential.readRegistry(packageRoot, reference),
                );
            } catch (error) {
                return {
                    status: OperationStatus.Failed,
                    reason: OfflineDifferential.errorMessage(
                        `Invalid differential registry for ${reference}`,
                        error,
                    ),
                    reports,
                };
            }
            try {
                reports.push(OfflineDifferential.runReference({
                    packageRoot,
                    distPath,
                    documents,
                    reference,
                    adapters,
                    registry,
                    filterListDefects,
                    options,
                }));
            } catch (error) {
                return {
                    status: OperationStatus.Failed,
                    reason: OfflineDifferential.errorMessage('Differential report creation failed', error),
                    reports,
                };
            }
        }
        return { status: OfflineDifferential.combineStatus(reports), reports };
    }

    /**
     * Compares one released reference against every selected candidate adapter.
     *
     * @param input Run context.
     * @param input.packageRoot AGTree package root.
     * @param input.distPath Built entry point path.
     * @param input.documents Selected documents.
     * @param input.reference Selected released reference.
     * @param input.adapters Selected candidate adapters.
     * @param input.registry Validated known-difference registry.
     * @param input.filterListDefects Separate source-list defects.
     * @param input.options Complete run options.
     *
     * @returns Report summary for the reference.
     */
    private static runReference(input: {
        packageRoot: string;
        distPath: string;
        documents: readonly OfflineDocument[];
        reference: OfflineReferenceName;
        adapters: readonly CandidateAdapterName[];
        registry: KnownDifferenceRegistryData;
        filterListDefects: readonly FilterListDefect[];
        options: OfflineRunOptions;
    }): OfflineReportSummary {
        const {
            packageRoot, distPath, documents, reference, adapters, registry, filterListDefects, options,
        } = input;
        const comparison = new ReleasedComparison(reference, adapters);
        const observations = documents.flatMap((document) => comparison.observe({
            ...document,
            product: OfflineDifferential.product(document.file),
        }));
        const minimize = options.minimize === false
            ? undefined
            : (difference: AnalyzedDifference) => (
                comparison.minimize(difference, OfflineDifferential.product(difference.provenance.file))
            );
        const partial = OfflineDifferential.isPartial(options, adapters);
        const metadata = OfflineDifferential.metadata({
            packageRoot,
            distPath,
            documents,
            reference,
            releasedPackageVersion: comparison.packageVersion,
            adapters,
            options,
            partial,
        });
        const artifacts = DifferentialReport.create({
            metadata,
            observations,
            registry,
            partial,
            filterListDefects: [...filterListDefects],
            markdownExamplesPerCluster: options.markdownExamplesPerCluster,
            minimize,
        });
        const paths = options.writeReport === false
            ? undefined
            : DifferentialReport.write(artifacts, { packageRoot, outputSlot: reference });
        return {
            reference,
            status: artifacts.report.status,
            partial,
            totals: artifacts.report.totals,
            clusters: artifacts.report.clusters.length,
            lifecycle: artifacts.report.lifecycle.length,
            report: artifacts.report,
            paths,
            ...(options.captureArtifacts ? { artifacts } : {}),
        };
    }

    /**
     * Checks whether the options select only a part of the default comparison.
     *
     * In-memory documents always are the complete corpus of their run.
     *
     * @param options Command options.
     * @param adapters Selected candidate adapters.
     *
     * @returns Whether exact registry counts cannot be checked.
     */
    private static isPartial(options: OfflineRunOptions, adapters: readonly CandidateAdapterName[]): boolean {
        if (options.documents !== undefined) {
            return false;
        }
        const suites = options.suites ?? DEFAULT_SUITES;
        return options.limit !== undefined
            || DEFAULT_SUITES.some((suite) => !suites.includes(suite))
            || DEFAULT_ADAPTERS.some((adapter) => !adapters.includes(adapter));
    }

    /**
     * Selects the product whose modifier data judges the rules of a document.
     *
     * @param file Source list or derived document name.
     *
     * @returns Product of the source list.
     */
    private static product(file: string): ValidatorProduct {
        return path.posix.basename(file) === UBO_FIXTURE_NAME
            ? ValidatorProduct.UboForFirefox
            : ValidatorProduct.AdguardForWindows;
    }

    /**
     * Reads one known-difference registry from the package test directory.
     *
     * @param packageRoot AGTree package root.
     * @param reference Reference name.
     *
     * @returns Validated registry.
     */
    private static readRegistry(
        packageRoot: string,
        reference: OfflineReferenceName,
    ): KnownDifferenceRegistryData {
        return KnownDifferenceRegistry.read(
            path.join(packageRoot, 'test', 'differential', 'known-differences', `${reference}.json`),
            packageRoot,
        );
    }

    /**
     * Collects report metadata for one reference report.
     *
     * @param input Metadata inputs.
     * @param input.packageRoot AGTree package root.
     * @param input.distPath Built entry point path.
     * @param input.documents Selected corpus documents.
     * @param input.reference Selected reference.
     * @param input.releasedPackageVersion Exact released package version.
     * @param input.adapters Selected adapters.
     * @param input.options Run options.
     * @param input.partial Whether the registry is checked only partially.
     *
     * @returns Shared report metadata.
     */
    private static metadata(input: {
        packageRoot: string;
        distPath: string;
        documents: readonly OfflineDocument[];
        reference: OfflineReferenceName;
        releasedPackageVersion: string;
        adapters: readonly CandidateAdapterName[];
        options: OfflineRunOptions;
        partial: boolean;
    }) {
        const {
            packageRoot,
            distPath,
            documents,
            reference,
            releasedPackageVersion,
            adapters,
            options,
            partial,
        } = input;
        const sources = options.metadata;
        return ReportMetadata.collectNode({
            packageRoot,
            distPath,
            refs: {
                [reference]: releasedPackageVersion,
                candidate: 'workspace',
            },
            corpus: documents.map((document) => ({
                name: document.name,
                sha256: document.contentSha256,
                lines: document.lines.length,
            })),
            method: {
                reference,
                baseline: reference,
                adapters: [...adapters],
                suites: [...new Set(documents.map((document) => document.suite))].sort(),
                limit: options.limit ?? null,
                partial,
                minimize: options.minimize !== false,
                aspect: 'canonical+released',
                corpusRevisions: [...new Set(documents.map((document) => document.revision))].sort(),
                releasedNormalizations: RELEASED_NORMALIZATIONS.map((normalization) => normalization.id),
                conversionStress: documents.some((document) => document.suite === OfflineSuite.Conversion),
            },
            commandLine: [...(options.commandLine ?? ['pnpm', 'test:differential'])],
            load: sources?.load ?? { before: loadavg(), after: loadavg() },
        }, {
            now: sources?.now,
            git: sources?.git,
            environment: sources?.environment,
        });
    }

    /**
     * Combines reference statuses with infrastructure and failure precedence.
     *
     * @param reports Reference report summaries.
     *
     * @returns Combined public status.
     */
    private static combineStatus(reports: readonly OfflineReportSummary[]): OperationStatus {
        if (reports.some((report) => report.status === OperationStatus.InfraUnavailable)) {
            return OperationStatus.InfraUnavailable;
        }
        if (reports.some((report) => report.status === OperationStatus.Failed)) {
            return OperationStatus.Failed;
        }
        if (reports.length === 0) {
            return OperationStatus.Skipped;
        }
        return OperationStatus.Passed;
    }

    /**
     * Formats one neutral failure reason without leaking private paths.
     *
     * @param prefix Failure summary.
     * @param error Unknown error.
     *
     * @returns Neutral failure reason.
     */
    private static errorMessage(prefix: string, error: unknown): string {
        return `${prefix}: ${error instanceof Error ? error.message : String(error)}`;
    }
}
