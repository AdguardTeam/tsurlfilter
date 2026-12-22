import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CoreLibsRunner } from '../../shared/corelibs-runner';
import { type CoreLibsCanonicalRecord } from '../../shared/corelibs-schema';
import { type LoadMetadata, type NodeReportMetadataDependencies, ReportMetadata } from '../../shared/report-metadata';
import { OperationStatus } from '../../shared/status';
import { AdapterAspect } from '../adapter';
import { ReleasedSyntax } from '../adapters/agtree-released';
import { DifferentialCliError } from '../cli-status';
import { ReferenceKind } from '../explainers';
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

import { CoreLibsComparison, type CoreLibsRulesRunner } from './corelibs-comparison';
import { CoreLibsCorpus } from './corelibs-corpus';
import { CoreLibsScope, type CoreLibsScopeSelection } from './corelibs-scope';
import { type OfflineDocument, OfflineSuite } from './corpus';
import { CandidateAdapterName } from './options';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const CORELIBS_REGISTRY = path.join('test', 'differential', 'known-differences', 'corelibs.json');

const NO_COMPARABLE_RULES = 'CoreLibs comparison produced no comparable rules';
const DEFAULT_SUITES: readonly OfflineSuite[] = [OfflineSuite.Fixtures, OfflineSuite.Mutants, OfflineSuite.Padding];
const DEFAULT_ADAPTERS: readonly CandidateAdapterName[] = [CandidateAdapterName.Ast, CandidateAdapterName.Validator];

/**
 * Metadata sources used by deterministic CoreLibs command tests.
 */
export interface CoreLibsMetadataOptions {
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
 * CoreLibs differential options.
 */
export interface CoreLibsDifferentialOptions {
    /**
     * AGTree package root.
     */
    readonly packageRoot?: string;

    /**
     * Built entry point checked for report metadata.
     */
    readonly distPath?: string;

    /**
     * In-memory documents instead of the AdGuard Base and offline corpus.
     */
    readonly documents?: readonly OfflineDocument[];

    /**
     * Additional offline suites compared with the AdGuard Base corpus.
     */
    readonly suites?: readonly OfflineSuite[];

    /**
     * Whether the uBlock Origin list and its derived documents are compared too.
     */
    readonly uboList?: boolean;

    /**
     * Selected candidate adapters.
     */
    readonly adapters?: readonly CandidateAdapterName[];

    /**
     * Optional total line limit for smoke runs.
     */
    readonly limit?: number;

    /**
     * Whether the first unexplained example of each cluster is minimized.
     */
    readonly minimize?: boolean;

    /**
     * In-memory registry instead of the committed CoreLibs registry.
     */
    readonly registry?: KnownDifferenceRegistryData;

    /**
     * Additional source-list defects rendered next to the detected ones.
     */
    readonly filterListDefects?: readonly FilterListDefect[];

    /**
     * Process environment containing the optional adapter variable.
     */
    readonly environment?: NodeJS.ProcessEnv;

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
    readonly metadata?: CoreLibsMetadataOptions;

    /**
     * Exact command arguments recorded in report metadata.
     */
    readonly commandLine?: readonly string[];

    /**
     * Injectable runner used by tests.
     */
    readonly runner?: CoreLibsRulesRunner;

    /**
     * Rules sent to one adapter process. Defaults to `CoreLibsDifferential.batchSize`.
     */
    readonly batchSize?: number;
}

/**
 * Summary for the CoreLibs report.
 */
export interface CoreLibsReportSummary {
    /**
     * Reference name.
     */
    readonly reference: string;

    /**
     * Report lifecycle status.
     */
    readonly status: OperationStatus;

    /**
     * Whether the registry counts were checked only as upper limits.
     */
    readonly partial: boolean;

    /**
     * Compared corpus revisions without registered counts.
     */
    readonly unregisteredRevisions: readonly string[];

    /**
     * Number of lines outside the comparison scope, by syntax name.
     */
    readonly excludedLines: Readonly<Record<string, number>>;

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
     * Written report artifact paths.
     */
    readonly paths?: DifferentialReportPaths;

    /**
     * Complete serialized artifacts when capture is enabled.
     */
    readonly artifacts?: DifferentialReportArtifacts;
}

/**
 * Outcome of a CoreLibs differential run.
 */
export interface CoreLibsDifferentialResult {
    /**
     * Public operation status.
     */
    readonly status: OperationStatus;

    /**
     * Neutral skip or failure detail.
     */
    readonly reason?: string;

    /**
     * Reports written for completed comparisons.
     */
    readonly reports: CoreLibsReportSummary[];
}

/**
 * Optional CoreLibs behavior comparison that returns skipped without an authorized adapter.
 */
export class CoreLibsDifferential {
    /**
     * Rules sent to one adapter process.
     *
     * The time and output limits of `CoreLibsRunner` apply to one process, and the complete corpus does not fit
     * into them. A complete record takes about 750 bytes, so a full batch uses a bit more than half of the output
     * limit.
     */
    public static readonly batchSize = 50_000;

    /**
     * Runs the optional CoreLibs reference over the selected corpus.
     *
     * @param options Command options and injected dependencies.
     *
     * @returns Public status and a report summary for completed comparisons.
     */
    public static async run(options: CoreLibsDifferentialOptions = {}): Promise<CoreLibsDifferentialResult> {
        const environment = options.environment ?? process.env;
        if (CoreLibsRunner.adapterExecutable(environment) === undefined) {
            return {
                status: OperationStatus.Skipped,
                reason: CoreLibsRunner.unavailableMessage,
                reports: [],
            };
        }
        const packageRoot = options.packageRoot ?? PACKAGE_ROOT;
        const distPath = options.distPath ?? path.join(packageRoot, 'dist', 'index.js');
        if (!existsSync(distPath)) {
            return {
                status: OperationStatus.InfraUnavailable,
                reason: 'Build the AGTree package before the differential command',
                reports: [],
            };
        }
        let documents: readonly OfflineDocument[];
        try {
            documents = options.documents ?? CoreLibsCorpus.load({
                packageRoot,
                suites: options.suites ?? DEFAULT_SUITES,
                uboList: options.uboList,
                limit: options.limit,
            });
        } catch {
            return {
                status: OperationStatus.InfraUnavailable,
                reason: 'The CoreLibs corpus is unavailable',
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
        const scope = CoreLibsScope.select(documents);
        if (scope.rules === 0) {
            return { status: OperationStatus.Failed, reason: NO_COMPARABLE_RULES, reports: [] };
        }
        const rules = scope.entries.map((entry) => entry.text);
        const runner = options.runner ?? ((input) => CoreLibsRunner.run(input));
        const outcome = await CoreLibsComparison.referenceRecords(
            runner,
            rules,
            environment,
            options.batchSize ?? CoreLibsDifferential.batchSize,
        );
        if (!('records' in outcome)) {
            return { ...outcome, reports: [] };
        }
        const { records } = outcome;
        let registry: KnownDifferenceRegistryData;
        try {
            registry = options.registry === undefined
                ? KnownDifferenceRegistry.read(path.join(packageRoot, CORELIBS_REGISTRY), packageRoot)
                : KnownDifferenceRegistry.parse(options.registry);
        } catch {
            return {
                status: OperationStatus.Failed,
                reason: 'Invalid CoreLibs known-difference registry',
                reports: [],
            };
        }
        if (registry.reference !== ReferenceKind.CoreLibs) {
            return {
                status: OperationStatus.Failed,
                reason: 'Invalid CoreLibs known-difference registry',
                reports: [],
            };
        }
        const filterListDefects = [
            ...FilterListDefectDetector.detect(documents),
            ...(options.filterListDefects ?? []),
        ];
        const adapters = options.adapters ?? DEFAULT_ADAPTERS;
        try {
            const summary = CoreLibsDifferential.report({
                packageRoot,
                distPath,
                documents,
                scope,
                records,
                adapters,
                registry,
                environment,
                filterListDefects,
                options,
            });
            return { status: summary.status, reports: [summary] };
        } catch (error) {
            if (error instanceof DifferentialCliError) {
                return { status: error.status, reason: error.message, reports: [] };
            }
            return {
                status: OperationStatus.InfraUnavailable,
                reason: CoreLibsDifferential.errorMessage('CoreLibs differential report creation failed', error),
                reports: [],
            };
        }
    }

    /**
     * Creates the redacted report after one successful adapter run.
     *
     * @param input Report context.
     * @param input.packageRoot AGTree package root.
     * @param input.distPath Built entry point path.
     * @param input.documents Compared documents.
     * @param input.scope Compared lines and excluded line counts.
     * @param input.records Adapter records in rule order.
     * @param input.adapters Selected candidate adapters.
     * @param input.registry Validated known-difference registry.
     * @param input.environment Process environment for minimization probes.
     * @param input.filterListDefects Separate source-list defects.
     * @param input.options Command options.
     *
     * @returns Report summary.
     */
    private static report(input: {
        packageRoot: string;
        distPath: string;
        documents: readonly OfflineDocument[];
        scope: CoreLibsScopeSelection;
        records: readonly CoreLibsCanonicalRecord[];
        adapters: readonly CandidateAdapterName[];
        registry: KnownDifferenceRegistryData;
        environment: NodeJS.ProcessEnv;
        filterListDefects: readonly FilterListDefect[];
        options: CoreLibsDifferentialOptions;
    }): CoreLibsReportSummary {
        const {
            packageRoot,
            distPath,
            documents,
            scope,
            records,
            adapters,
            registry,
            environment,
            filterListDefects,
            options,
        } = input;
        const { entries, excludedLines } = scope;
        const observations = CoreLibsComparison.observations({ entries, records, adapters });
        const minimizeEnabled = options.minimize !== false;
        const minimize = minimizeEnabled
            ? CoreLibsComparison.minimizer({ environment, adapters })
            : undefined;
        const partial = CoreLibsDifferential.isPartial(options, adapters);
        // The registry has counts for the default corpus only.
        const unregisteredRevisions = options.documents === undefined
            ? [...new Set(documents.filter(CoreLibsCorpus.isUboList).map((document) => document.revision))].sort()
            : [];
        const sources = options.metadata;
        const metadata = ReportMetadata.collectNode({
            packageRoot,
            distPath,
            refs: {},
            corpus: documents.map((document) => ({
                name: document.name,
                sha256: createHash('sha256').update(document.text).digest('hex'),
                lines: document.lines.length,
            })),
            method: {
                reference: ReferenceKind.CoreLibs,
                adapters: [...adapters],
                suites: [...new Set(documents.map((document) => document.name.split('/')[0]))].sort(),
                limit: options.limit ?? null,
                partial,
                unregisteredRevisions,
                comparedSyntaxes: [ReleasedSyntax.Adg, ReleasedSyntax.Common],
                excludedLines: { ...excludedLines },
                minimize: minimizeEnabled,
                aspect: AdapterAspect.Canonical,
                corpusRevisions: [...new Set(documents.map((document) => document.revision))].sort(),
            },
            commandLine: [...(options.commandLine ?? ['pnpm', 'test:differential:corelibs'])],
            load: sources?.load ?? { before: loadavg(), after: loadavg() },
        }, {
            now: sources?.now,
            git: sources?.git,
            environment: sources?.environment,
        });
        const artifacts = DifferentialReport.create({
            metadata,
            observations,
            registry,
            partial,
            unregisteredRevisions,
            filterListDefects: [...filterListDefects],
            minimize,
        });
        CoreLibsDifferential.requireComparableRules(artifacts.report.totals.comparableRules);
        const paths = options.writeReport === false
            ? undefined
            : DifferentialReport.write(artifacts, { packageRoot, outputSlot: 'corelibs' });
        return {
            reference: ReferenceKind.CoreLibs,
            status: artifacts.report.status,
            partial,
            unregisteredRevisions,
            excludedLines,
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
    private static isPartial(
        options: CoreLibsDifferentialOptions,
        adapters: readonly CandidateAdapterName[],
    ): boolean {
        if (options.documents !== undefined) {
            return false;
        }
        const suites = options.suites ?? DEFAULT_SUITES;
        return options.limit !== undefined
            || options.uboList === true
            || DEFAULT_SUITES.some((suite) => !suites.includes(suite))
            || DEFAULT_ADAPTERS.some((adapter) => !adapters.includes(adapter));
    }

    /**
     * Rejects a report with no comparable rule comparisons.
     *
     * @param comparableRules Number of comparisons with an exposed match or difference.
     *
     * @throws DifferentialCliError with failed status when no rule is comparable.
     */
    public static requireComparableRules(comparableRules: number): void {
        if (comparableRules === 0) {
            throw new DifferentialCliError(
                OperationStatus.Failed,
                NO_COMPARABLE_RULES,
            );
        }
    }

    /**
     * Formats one neutral failure reason.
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
