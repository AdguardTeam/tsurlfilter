/* eslint-disable no-await-in-loop -- Only one reference process runs at a time. */

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CoreLibsRunFailure, CoreLibsRunner, type CoreLibsRunResult } from '../../shared/corelibs-runner';
import { type CoreLibsCanonicalRecord, coreLibsCanonicalRecordSchema } from '../../shared/corelibs-schema';
import { type LoadMetadata, type NodeReportMetadataDependencies, ReportMetadata } from '../../shared/report-metadata';
import { OperationStatus } from '../../shared/status';
import {
    AdapterAspect,
    type AdapterOptions,
    type CanonicalAdapter,
    ValidatorProduct,
} from '../adapter';
import { AgTreeAstAdapter } from '../adapters/agtree-ast';
import { AgTreeAstValidatorAdapter, VALIDATOR_PRODUCT_PLATFORMS } from '../adapters/agtree-ast-validator';
import { ReleasedSyntax } from '../adapters/agtree-released';
import { CANONICAL_FIELDS, type CanonicalRecord, CanonicalRecords } from '../canon';
import { DifferentialCliError } from '../cli-status';
import { type AnalyzedDifference, DifferenceClusterer, type DifferenceObservation } from '../cluster';
import { compare } from '../compare';
import { ReferenceKind } from '../explainers';
import { FilterListDefectDetector } from '../filter-defects';
import { KnownDifferenceRegistry, type KnownDifferenceRegistryData } from '../known-differences';
import { DifferenceMinimizer } from '../minimize';
import {
    DifferentialReport,
    type DifferentialReportArtifacts,
    type DifferentialReportData,
    type DifferentialReportPaths,
    type DifferentialTotals,
    type FilterListDefect,
} from '../report';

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
 * CoreLibs is the engine of AdGuard products, so the validator candidate judges modifiers for an AdGuard product.
 */
const VALIDATOR_OPTIONS: AdapterOptions = {
    platforms: [VALIDATOR_PRODUCT_PLATFORMS[ValidatorProduct.AdguardForWindows]],
};

/**
 * Adapter function that returns one record per rule.
 */
type CoreLibsRulesRunner = (options: {
    rules: readonly string[];
    environment: NodeJS.ProcessEnv;
}) => Promise<CoreLibsRunResult>;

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
        const outcome = await CoreLibsDifferential.referenceRecords(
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
        const observations: DifferenceObservation[] = [];
        for (const adapterName of adapters) {
            const adapter = CoreLibsDifferential.createAdapter(adapterName);
            const rules = entries.map((entry) => entry.text);
            const canonical = adapter.toCanonical(rules, VALIDATOR_OPTIONS);
            for (let index = 0; index < entries.length; index += 1) {
                const entry = entries[index];
                const reference = CoreLibsDifferential.referenceRecord(records[index]);
                const candidate = canonical[index];
                observations.push({
                    input: entry.text,
                    reference: ReferenceKind.CoreLibs,
                    adapter: adapterName,
                    leftRecord: reference,
                    rightRecord: candidate,
                    rightOutput: candidate,
                    comparison: compare(reference, candidate),
                    provenance: {
                        file: entry.document.file,
                        line: entry.line,
                        text: entry.text,
                    },
                    corpusRevision: entry.document.revision,
                    fixture: entry.document.fixture,
                    aspect: AdapterAspect.Canonical,
                });
            }
        }
        const minimizeEnabled = options.minimize !== false;
        const minimize = minimizeEnabled
            ? CoreLibsDifferential.minimizer({ environment, adapters })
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
     * Reads the reference records of all rules, one adapter process per batch.
     *
     * @param runner Adapter function.
     * @param rules Rules of the whole corpus.
     * @param environment Process environment containing the adapter.
     * @param batchSize Rules sent to one adapter process.
     *
     * @returns One record per rule, or the outcome of the first batch that did not complete.
     */
    private static async referenceRecords(
        runner: CoreLibsRulesRunner,
        rules: readonly string[],
        environment: NodeJS.ProcessEnv,
        batchSize: number,
    ): Promise<{ records: CoreLibsCanonicalRecord[] } | { status: OperationStatus; reason?: string }> {
        const records: CoreLibsCanonicalRecord[] = [];
        for (let start = 0; start < rules.length; start += batchSize) {
            const batch = rules.slice(start, start + batchSize);
            const result = await runner({ rules: batch, environment });
            if (result.status !== OperationStatus.Passed) {
                return {
                    status: result.failure === CoreLibsRunFailure.AdapterUnavailable
                        ? OperationStatus.InfraUnavailable
                        : result.status,
                    reason: result.message,
                };
            }
            if (result.records.length !== batch.length) {
                return {
                    status: OperationStatus.Failed,
                    reason: `Adapter line count mismatch: expected ${batch.length}, received ${result.records.length}`,
                };
            }
            try {
                for (const record of result.records) {
                    records.push(coreLibsCanonicalRecordSchema.parse(record));
                }
            } catch {
                return { status: OperationStatus.Failed, reason: 'Adapter returned an invalid canonical record' };
            }
        }
        return { records };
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
     * Creates a per-adapter direction-aware minimizer for unexplained clusters.
     *
     * The predicate re-queries the external reference synchronously so the
     * minimized input must reproduce the same field, family, and direction.
     * Failures propagate instead of silently returning the original input.
     *
     * @param input Minimization context.
     * @param input.environment Process environment containing the adapter.
     * @param input.adapters Selected candidate adapter names.
     *
     * @returns Minimizer function for report creation.
     */
    private static minimizer(input: {
        environment: NodeJS.ProcessEnv;
        adapters: readonly CandidateAdapterName[];
    }): (difference: AnalyzedDifference) => string {
        const candidates = new Map<string, CanonicalAdapter>();
        for (const name of input.adapters) {
            candidates.set(name, CoreLibsDifferential.createAdapter(name));
        }
        return (difference) => {
            const adapter = candidates.get(difference.adapter);
            if (!adapter) {
                throw new DifferentialCliError(
                    OperationStatus.Failed,
                    'CoreLibs minimization failed: unknown candidate adapter',
                );
            }
            const target = {
                field: difference.field,
                family: difference.family,
                signature: difference.signature,
            };
            const evaluate = (candidate: string): AnalyzedDifference | null => {
                if (!CoreLibsScope.includes(candidate)) {
                    return null;
                }
                const result = CoreLibsRunner.runSync({ rules: [candidate], environment: input.environment });
                if (result.status !== OperationStatus.Passed || result.records.length !== 1) {
                    if (result.failure === CoreLibsRunFailure.AdapterUnavailable) {
                        throw new DifferentialCliError(
                            OperationStatus.InfraUnavailable,
                            'CoreLibs minimization failed: the reference became unavailable',
                        );
                    }
                    throw new DifferentialCliError(
                        OperationStatus.Failed,
                        'CoreLibs minimization failed: the reference did not return one canonical record',
                    );
                }
                const leftRecord = CoreLibsDifferential.referenceRecord(result.records[0]);
                const rightRecord = adapter.toCanonical([candidate], VALIDATOR_OPTIONS)[0];
                return DifferenceClusterer.analyze({
                    input: candidate,
                    reference: ReferenceKind.CoreLibs,
                    adapter: difference.adapter,
                    leftRecord,
                    rightRecord,
                    comparison: compare(leftRecord, rightRecord),
                    provenance: { file: 'minimize', line: 1, text: candidate },
                    corpusRevision: difference.corpusRevision,
                    aspect: difference.aspect,
                });
            };
            const predicate = DifferenceMinimizer.predicate(evaluate, target);
            let minimized: string;
            try {
                minimized = DifferenceMinimizer.minimize(difference.input, predicate).input;
            } catch (error) {
                if (error instanceof DifferentialCliError) {
                    throw error;
                }
                throw new DifferentialCliError(
                    OperationStatus.Failed,
                    'CoreLibs minimization failed: minimized input does not reproduce the target',
                );
            }
            if (!predicate(minimized)) {
                throw new DifferentialCliError(
                    OperationStatus.Failed,
                    'CoreLibs minimization failed: minimized input does not reproduce the target',
                );
            }
            return minimized;
        };
    }

    /**
     * Creates one candidate adapter from its declared name.
     *
     * @param name Candidate adapter name.
     *
     * @returns Fresh candidate adapter.
     */
    private static createAdapter(name: CandidateAdapterName): CanonicalAdapter {
        if (name === CandidateAdapterName.Ast) {
            return new AgTreeAstAdapter();
        }
        return new AgTreeAstValidatorAdapter();
    }

    /**
     * Maps one adapter envelope to the full canonical record.
     *
     * Fields absent from the public envelope use the not-exposed sentinel.
     * Values are already validated by the public schema, so the mapping never
     * silently converts an unknown value into not-exposed.
     *
     * @param record Adapter canonical record.
     *
     * @returns Reference canonical record.
     */
    public static referenceRecord(record: CoreLibsCanonicalRecord): CanonicalRecord {
        const reference = CanonicalRecords.notExposed();
        const values = record as Record<string, unknown>;
        for (const field of CANONICAL_FIELDS) {
            const value = values[field];
            if (value !== undefined) {
                Object.assign(reference, { [field]: value });
            }
        }
        if (record.unsupported !== undefined) {
            reference.unsupported = record.unsupported;
        }
        return reference;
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
