import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CoreLibsRunFailure, CoreLibsRunner, type CoreLibsRunResult } from '../../shared/corelibs-runner';
import { type CoreLibsCanonicalRecord, coreLibsCanonicalRecordSchema } from '../../shared/corelibs-schema';
import { type LoadMetadata, type NodeReportMetadataDependencies, ReportMetadata } from '../../shared/report-metadata';
import { OperationStatus } from '../../shared/status';
import { AdapterAspect, type CanonicalAdapter } from '../adapter';
import { AgTreeAstAdapter } from '../adapters/agtree-ast';
import { AgTreeAstValidatorAdapter } from '../adapters/agtree-ast-validator';
import { CANONICAL_FIELDS, type CanonicalRecord, CanonicalRecords } from '../canon';
import { DifferentialCliError } from '../cli-status';
import { type AnalyzedDifference, DifferenceClusterer, type DifferenceObservation } from '../cluster';
import { compare } from '../compare';
import { ReferenceKind } from '../explainers';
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
import { type OfflineDocument, OfflineSuite } from './corpus';
import { CandidateAdapterName } from './options';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const CORELIBS_REGISTRY = path.join('test', 'differential', 'known-differences', 'corelibs.json');

/**
 * Narrow source-list defect detector that can be supplied by shared tooling.
 *
 * Detected defects are reported in the separate filter-list-defects section and
 * never become known-difference registry entries.
 */
export interface CoreLibsFilterListDefectDetector {
    /**
     * Detects maintainer-facing defects in the compared source lists.
     *
     * @param input Compared documents.
     * @param input.documents Source documents selected for this run.
     *
     * @returns Source-list defects kept outside the known-difference registry.
     */
    detect(input: { readonly documents: readonly OfflineDocument[] }): FilterListDefect[];
}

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
     * Explicit source-list defects kept outside the known-difference registry.
     */
    readonly filterListDefects?: readonly FilterListDefect[];

    /**
     * Shared source-list defect detector, when one is available.
     */
    readonly filterListDefectDetector?: CoreLibsFilterListDefectDetector;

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
    readonly runner?: (options: {
        rules: readonly string[];
        environment: NodeJS.ProcessEnv;
    }) => Promise<CoreLibsRunResult>;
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
                suites: options.suites ?? [OfflineSuite.Fixtures, OfflineSuite.Mutants, OfflineSuite.Padding],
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
        const rules = documents.flatMap((document) => [...document.lines]);
        const runner = options.runner
            ?? ((input: { rules: readonly string[]; environment: NodeJS.ProcessEnv }) => (
                CoreLibsRunner.run(input)
            ));
        const result = await runner({ rules, environment });
        if (result.status === OperationStatus.Skipped) {
            return { status: OperationStatus.Skipped, reason: result.message, reports: [] };
        }
        if (result.status === OperationStatus.Failed) {
            const status = result.failure === CoreLibsRunFailure.AdapterUnavailable
                ? OperationStatus.InfraUnavailable
                : OperationStatus.Failed;
            return { status, reason: result.message, reports: [] };
        }
        if (result.status === OperationStatus.InfraUnavailable) {
            return { status: OperationStatus.InfraUnavailable, reason: result.message, reports: [] };
        }
        let records: CoreLibsCanonicalRecord[];
        try {
            records = result.records.map((record) => coreLibsCanonicalRecordSchema.parse(record));
        } catch {
            return {
                status: OperationStatus.Failed,
                reason: 'Adapter returned an invalid canonical record',
                reports: [],
            };
        }
        if (records.length !== rules.length) {
            return {
                status: OperationStatus.Failed,
                reason: `Adapter line count mismatch: expected ${rules.length}, received ${records.length}`,
                reports: [],
            };
        }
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
        let filterListDefects: FilterListDefect[];
        try {
            filterListDefects = [
                ...(options.filterListDefects ?? []),
                ...(options.filterListDefectDetector?.detect({ documents }) ?? []),
            ];
        } catch {
            return {
                status: OperationStatus.Failed,
                reason: 'CoreLibs filter-list defect detection failed',
                reports: [],
            };
        }
        const adapters = options.adapters ?? [CandidateAdapterName.Ast, CandidateAdapterName.Validator];
        try {
            const summary = CoreLibsDifferential.report({
                packageRoot,
                distPath,
                documents,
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
            records,
            adapters,
            registry,
            environment,
            filterListDefects,
            options,
        } = input;
        const entries = documents.flatMap((document) => document.lines.map((text, index) => ({
            document,
            text,
            line: index + 1,
        })));
        const observations: DifferenceObservation[] = [];
        for (const adapterName of adapters) {
            const adapter = CoreLibsDifferential.createAdapter(adapterName);
            const rules = entries.map((entry) => entry.text);
            const canonical = adapter.toCanonical(rules);
            for (let index = 0; index < entries.length; index += 1) {
                const entry = entries[index];
                const reference = CoreLibsDifferential.referenceRecord(records[index]);
                const candidate = CoreLibsDifferential.candidateRecord(canonical[index]);
                observations.push({
                    input: entry.text,
                    reference: ReferenceKind.CoreLibs,
                    adapter: adapterName,
                    leftRecord: reference,
                    rightRecord: candidate,
                    rightOutput: canonical[index],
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
                reference: 'corelibs',
                adapters: [...adapters],
                suites: [...new Set(documents.map((document) => document.name.split('/')[0]))].sort(),
                limit: options.limit ?? null,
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
            partial: options.limit !== undefined,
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
            totals: artifacts.report.totals,
            clusters: artifacts.report.clusters.length,
            lifecycle: artifacts.report.lifecycle.length,
            report: artifacts.report,
            paths,
            ...(options.captureArtifacts ? { artifacts } : {}),
        };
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
                'CoreLibs comparison produced no comparable rules',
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
                const rightRecord = adapter.toCanonical([candidate])[0];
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
     * Uses the complete candidate canonical record for comparison.
     *
     * @param record Current canonical record.
     *
     * @returns Candidate record with every exposed field.
     */
    private static candidateRecord(record: CanonicalRecord): CanonicalRecord {
        return record;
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
