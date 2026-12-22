/* eslint-disable no-await-in-loop -- Sequential corpus and cluster rounds keep reference ordering stable. */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    CorpusAcquisition,
    type LatestAcquisitionOptions,
    type LatestAcquisitionResult,
} from '../../shared/acquisition';
import { CorpusFileRole, LockFile, type UboDifferentialLock } from '../../shared/lock';
import { NodeAcquisitionTransport } from '../../shared/node-transport';
import { UboSuite } from '../../shared/providers';
import { type LoadMetadata, type NodeReportMetadataDependencies, ReportMetadata } from '../../shared/report-metadata';
import { OperationStatus } from '../../shared/status';
import { type AcquisitionTransport } from '../../shared/transport';
import {
    type UboSandboxEvaluator,
    type UboSandboxLineRecord,
    type UboSandboxOptions,
    type UboSandboxResult,
    UboSandboxRunner,
    UboSandboxSession,
    type UboSandboxSessionOpenResult,
    type UboSandboxSessionOptions,
} from '../../shared/ubo-sandbox';
import { AdapterAspect } from '../adapter';
import { type CanonicalAdapter } from '../adapter';
import { AgTreeAstAdapter } from '../adapters/agtree-ast';
import { AgTreeAstValidatorAdapter } from '../adapters/agtree-ast-validator';
import { DifferenceClusterer, type DifferenceObservation } from '../cluster';
import { compare } from '../compare';
import { DifferenceClass, ReferenceKind } from '../explainers';
import { KnownDifferenceRegistry, type KnownDifferenceRegistryData, RegistryIssueKind } from '../known-differences';
import {
    DifferentialDisposition,
    DifferentialReport,
    type DifferentialReportArtifacts,
    type DifferentialReportData,
    type DifferentialReportPaths,
    type DifferentialTotals,
    type FilterListDefect,
} from '../report';

import { AtomicTextFile } from './atomic-file';
import { CandidateAdapterName } from './options';
import { UboCanonicalComparison } from './ubo-comparison';
import { UboCorpus, type UboCorpusDocument } from './ubo-corpus';
import { UboMinimizer } from './ubo-minimize';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const UBO_LOCK = path.join('test', 'differential', 'ubo-differential.lock.json');
const UBO_REGISTRY = path.join('test', 'differential', 'known-differences', 'ubo.json');
const UBO_DIALECT = 'ublock,firefox';
const DEFAULT_ADAPTERS: readonly CandidateAdapterName[] = [CandidateAdapterName.Ast, CandidateAdapterName.Validator];
const CANDIDATE_DIFF_SCHEMA = 'agtree-ubo-candidate-diff/1';

/**
 * Side of a pinned or candidate comparison.
 */
export enum UboComparisonSide {
    Pinned = 'pinned',
    Candidate = 'candidate',
}

/**
 * Input supplied to an injectable filter-list defect detector.
 */
export interface UboFilterListDefectInput {
    /**
     * Fixture and mutant documents selected for the run.
     */
    readonly documents: readonly UboCorpusDocument[];

    /**
     * Active suite, fixture, and mutant records.
     */
    readonly records: readonly UboSandboxLineRecord[];
}

/**
 * Narrow detector hook for proven list defects.
 *
 * The offline command accepts an already computed defect list. This uBO
 * interface is the integration point for a shared detector when it becomes
 * available; it stays separate from the known-difference registry.
 */
export interface UboFilterListDefectsDetector {
    /**
     * Detects proven defects in the selected corpus.
     *
     * @param input Selected documents and records.
     *
     * @returns Defects rendered in the report section.
     */
    detect(input: UboFilterListDefectInput): FilterListDefect[] | Promise<FilterListDefect[]>;
}

/**
 * Metadata sources used by deterministic uBO command tests.
 */
export interface UboMetadataOptions {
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
 * UBO differential options.
 */
export interface UboDifferentialOptions {
    /**
     * AGTree package root.
     */
    readonly packageRoot?: string;

    /**
     * Built entry point checked before any sandbox work.
     */
    readonly distPath?: string;

    /**
     * Pinned uBO lock path.
     */
    readonly lockPath?: string;

    /**
     * Shared corpus cache root.
     */
    readonly cacheRoot?: string;

    /**
     * Whether to resolve and run a candidate HEAD.
     */
    readonly latest?: boolean;

    /**
     * Selected uBO suite.
     */
    readonly suite?: UboSuite;

    /**
     * Selected candidate adapters.
     */
    readonly adapters?: readonly CandidateAdapterName[];

    /**
     * Optional total record limit for smoke runs.
     */
    readonly limit?: number;

    /**
     * Whether unexplained clusters are minimized. Defaults to true.
     */
    readonly minimize?: boolean;

    /**
     * Dialect label used when the sandbox header is unavailable.
     */
    readonly dialect?: string;

    /**
     * In-memory registry instead of the committed uBO registry.
     */
    readonly registry?: KnownDifferenceRegistryData;

    /**
     * Precomputed list defects rendered in the report section.
     */
    readonly filterListDefects?: readonly FilterListDefect[];

    /**
     * Narrow detector hook for list defects, kept separate from the registry.
     */
    readonly filterListDefectsDetector?: UboFilterListDefectsDetector;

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
    readonly metadata?: UboMetadataOptions;

    /**
     * Exact command arguments recorded in report metadata.
     */
    readonly commandLine?: readonly string[];

    /**
     * Injectable sandbox runner for the uAssets suite.
     */
    readonly runSandbox?: (options: UboSandboxOptions) => Promise<UboSandboxResult>;

    /**
     * Injectable persistent reference evaluator factory.
     */
    readonly openEvaluator?: (options: UboSandboxSessionOptions) => Promise<UboSandboxSessionOpenResult>;

    /**
     * Injectable latest acquisition.
     */
    readonly acquireLatest?: (options: LatestAcquisitionOptions) => Promise<LatestAcquisitionResult>;

    /**
     * Injectable source lock reader.
     */
    readonly readSourceLock?: (lockPath: string) => Promise<UboDifferentialLock>;

    /**
     * Injectable transport used only by latest acquisition.
     */
    readonly transport?: AcquisitionTransport;
}

/**
 * Minimization totals for one report.
 */
export interface UboMinimizationSummary {
    /**
     * Clusters with a verified shorter input.
     */
    readonly minimized: number;

    /**
     * Unexplained clusters whose minimization was unavailable.
     */
    readonly unavailable: number;

    /**
     * Distinct reference evaluations performed.
     */
    readonly tests: number;

    /**
     * Neutral unavailable reasons, when present.
     */
    readonly reasons?: string[];
}

/**
 * Summary for the uBO report.
 */
export interface UboReportSummary {
    /**
     * Reference name.
     */
    readonly reference: string;

    /**
     * Compared side.
     */
    readonly side: UboComparisonSide;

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

    /**
     * Minimization totals.
     */
    readonly minimization?: UboMinimizationSummary;

    /**
     * Number of separate filter-list defects rendered in the report.
     */
    readonly filterListDefects: number;

    /**
     * Candidate lock review path for latest runs.
     */
    candidateLockPath?: string;

    /**
     * Candidate diff review path for latest runs.
     */
    candidateDiffPath?: string;
}

/**
 * One cluster in the candidate comparison diff.
 */
export interface UboClusterDiffEntry {
    /**
     * Complete cluster key.
     */
    readonly key: string;

    /**
     * First differing field.
     */
    readonly field: string;

    /**
     * Rule family.
     */
    readonly family: string;

    /**
     * Direction-aware signature.
     */
    readonly signature: string;

    /**
     * Number of discrepancies.
     */
    readonly count: number;

    /**
     * Representative input, when available.
     */
    readonly input?: string;

    /**
     * Registered or inferred discrepancy class.
     */
    readonly class: string;

    /**
     * Named explainer applied to the cluster, when present.
     */
    readonly explanation?: string;
}

/**
 * Cluster and revision diff between pinned and candidate runs.
 */
export interface UboCandidateDiffSummary {
    /**
     * Clusters present only with the pinned reference.
     */
    readonly baselineOnly: UboClusterDiffEntry[];

    /**
     * Clusters present only with the candidate reference.
     */
    readonly candidateOnly: UboClusterDiffEntry[];

    /**
     * Candidate-only clusters that remain unclassified or are explicitly
     * classified as new upstream syntax candidates.
     */
    readonly newUpstreamSyntax: UboClusterDiffEntry[];

    /**
     * Clusters present in both runs.
     */
    readonly common: string[];
}

/**
 * Outcome of a uBO differential run.
 */
export interface UboDifferentialResult {
    /**
     * Public operation status.
     */
    readonly status: OperationStatus;

    /**
     * Neutral failure or skip detail.
     */
    readonly reason?: string;

    /**
     * Reports written for completed comparisons.
     */
    readonly reports: UboReportSummary[];

    /**
     * Pinned and candidate cluster diff for latest runs.
     */
    readonly candidateDiff?: UboCandidateDiffSummary;
}

/**
 * Outcome of one comparison side.
 */
interface UboSideResult {
    /**
     * Public operation status.
     */
    readonly status: OperationStatus;

    /**
     * Neutral failure or skip detail.
     */
    readonly reason?: string;

    /**
     * Report summary for a completed side.
     */
    readonly summary?: UboReportSummary;

    /**
     * Observations used for the candidate cluster diff.
     */
    readonly observations?: DifferenceObservation[];
}

/**
 * UBO differential command comparing current AGTree against the pinned or candidate sandbox.
 */
export class UboDifferential {
    /**
     * Runs the pinned cached reference and, with `--latest`, one candidate HEAD.
     *
     * @param options Command options and injected dependencies.
     *
     * @returns Public status and report summaries.
     */
    public static async run(options: UboDifferentialOptions = {}): Promise<UboDifferentialResult> {
        const packageRoot = options.packageRoot ?? PACKAGE_ROOT;
        const distPath = options.distPath ?? path.join(packageRoot, 'dist', 'index.js');
        if (!existsSync(distPath)) {
            return {
                status: OperationStatus.InfraUnavailable,
                reason: 'Build the AGTree package before the differential command',
                reports: [],
            };
        }
        const lockPath = options.lockPath ?? path.join(packageRoot, UBO_LOCK);
        const cacheRoot = options.cacheRoot ?? CorpusAcquisition.defaultCacheRoot();
        const suite = options.suite ?? UboSuite.Small;
        const adapters = options.adapters ?? DEFAULT_ADAPTERS;
        const readLock = options.readSourceLock ?? ((filePath: string) => LockFile.readUbo(filePath));
        let pinnedSnapshot: string;
        try {
            pinnedSnapshot = UboDifferential.readSnapshot(lockPath);
        } catch {
            return {
                status: OperationStatus.InfraUnavailable,
                reason: 'The pinned uBO lock is unavailable',
                reports: [],
            };
        }
        let pinnedLock: UboDifferentialLock;
        try {
            pinnedLock = await readLock(lockPath);
        } catch (error) {
            return {
                status: OperationStatus.Failed,
                reason: UboDifferential.errorMessage('The pinned uBO lock is invalid', error),
                reports: [],
            };
        }
        let registry: KnownDifferenceRegistryData;
        try {
            registry = options.registry
                ?? KnownDifferenceRegistry.read(path.join(packageRoot, UBO_REGISTRY), packageRoot);
        } catch (error) {
            return {
                status: OperationStatus.Failed,
                reason: UboDifferential.errorMessage('The uBO known-difference registry is invalid', error),
                reports: [],
            };
        }
        const pinned = await UboDifferential.runSide({
            side: UboComparisonSide.Pinned,
            packageRoot,
            distPath,
            lock: pinnedLock,
            cacheRoot,
            suite,
            adapters,
            registry,
            options,
        });
        const reports: UboReportSummary[] = pinned.summary ? [pinned.summary] : [];
        if (!pinned.summary) {
            const changed = UboDifferential.pinnedLockChanged(lockPath, pinnedSnapshot);
            return {
                status: changed ? OperationStatus.Failed : pinned.status,
                reason: changed
                    ? 'The pinned uBO lock changed during the run'
                    : pinned.reason ?? 'The pinned uBO comparison did not complete',
                reports,
            };
        }
        let candidateResult: LatestAcquisitionResult | undefined;
        let candidateDiff: UboCandidateDiffSummary | undefined;
        if (options.latest) {
            const acquire = options.acquireLatest ?? CorpusAcquisition.acquireLatest;
            candidateResult = await acquire({
                lock: pinnedLock,
                cacheRoot,
                transport: options.transport ?? new NodeAcquisitionTransport(),
                requestedFiles: UboDifferential.requestedFiles(pinnedLock),
                discoverUboClosure: true,
            });
            if (candidateResult.status !== OperationStatus.Passed) {
                const changedAfterAcquisition = UboDifferential.pinnedLockChanged(lockPath, pinnedSnapshot);
                return {
                    status: changedAfterAcquisition ? OperationStatus.Failed : candidateResult.status,
                    reason: changedAfterAcquisition
                        ? 'The pinned uBO lock changed during the run'
                        : candidateResult.error ?? 'The candidate uBO acquisition did not complete',
                    reports,
                };
            }
            const candidateLock = candidateResult.candidateLock as UboDifferentialLock;
            const candidate = await UboDifferential.runSide({
                side: UboComparisonSide.Candidate,
                packageRoot,
                distPath,
                lock: candidateLock,
                cacheRoot,
                suite,
                adapters,
                registry,
                options,
                candidate: candidateResult,
            });
            if (candidate.summary) {
                reports.push(candidate.summary);
            }
            const changed = UboDifferential.pinnedLockChanged(lockPath, pinnedSnapshot);
            if (changed) {
                return {
                    status: OperationStatus.Failed,
                    reason: 'The pinned uBO lock changed during the run',
                    reports,
                };
            }
            if (!candidate.summary) {
                return {
                    status: candidate.status,
                    reason: candidate.reason ?? 'The candidate uBO comparison did not complete',
                    reports,
                };
            }
            candidateDiff = UboDifferential.candidateDiff(
                pinned.summary,
                candidate.summary,
                pinned.observations ?? [],
                candidate.observations ?? [],
            );
            if (options.writeReport !== false) {
                const review = UboDifferential.writeCandidateReview(
                    packageRoot,
                    candidateResult,
                    candidateDiff,
                    candidate.status,
                );
                candidate.summary.candidateLockPath = review.candidateLockPath;
                candidate.summary.candidateDiffPath = review.candidateDiffPath;
            }
        }
        const changed = UboDifferential.pinnedLockChanged(lockPath, pinnedSnapshot);
        if (changed) {
            return {
                status: OperationStatus.Failed,
                reason: 'The pinned uBO lock changed during the run',
                reports,
            };
        }
        const status = reports.some((report) => report.status === OperationStatus.Failed)
            ? OperationStatus.Failed
            : OperationStatus.Passed;
        return {
            status,
            reports,
            ...(candidateDiff ? { candidateDiff } : {}),
        };
    }

    /**
     * Runs one pinned or candidate comparison over the suite, fixture, and mutants.
     *
     * @param input Comparison inputs.
     * @param input.side Compared side.
     * @param input.packageRoot AGTree package root.
     * @param input.distPath Built entry point.
     * @param input.lock Active full uBO lock.
     * @param input.cacheRoot Shared cache root.
     * @param input.suite Selected suite.
     * @param input.adapters Selected adapters.
     * @param input.registry Known-difference registry.
     * @param input.options Command options.
     * @param input.candidate Candidate acquisition for the candidate side.
     *
     * @returns Side status, summary, and observations.
     */
    private static async runSide(input: {
        side: UboComparisonSide;
        packageRoot: string;
        distPath: string;
        lock: UboDifferentialLock;
        cacheRoot: string;
        suite: UboSuite;
        adapters: readonly CandidateAdapterName[];
        registry: KnownDifferenceRegistryData;
        options: UboDifferentialOptions;
        candidate?: LatestAcquisitionResult;
    }): Promise<UboSideResult> {
        const {
            side, packageRoot, distPath, lock, cacheRoot, suite, adapters, registry, options, candidate,
        } = input;
        const sandbox = await (options.runSandbox ?? ((sandboxOptions: UboSandboxOptions) => (
            UboSandboxRunner.run(sandboxOptions)
        )))({ lock, cacheRoot, suite });
        if (sandbox.status !== OperationStatus.Passed) {
            return {
                status: sandbox.status,
                reason: sandbox.error ?? 'The uBO sandbox did not complete',
            };
        }
        const evaluatorOpen = await (options.openEvaluator ?? ((sessionOptions: UboSandboxSessionOptions) => (
            UboSandboxSession.open(sessionOptions)
        )))({ lock, cacheRoot });
        if (evaluatorOpen.status !== OperationStatus.Passed || !evaluatorOpen.evaluator) {
            return {
                status: evaluatorOpen.status,
                reason: evaluatorOpen.error ?? 'The uBO evaluation sandbox did not start',
            };
        }
        const { evaluator } = evaluatorOpen;
        try {
            const revision = UboCorpus.revision(lock, suite);
            const suiteRecords = sandbox.records
                .filter((record) => record.chainActive && record.active !== false)
                .map((record): UboSandboxLineRecord => ({
                    ...record,
                    corpusRevision: revision,
                    fixture: false,
                }));
            const allDocuments = UboCorpus.load({ packageRoot });
            const capacities = [
                suiteRecords.length,
                ...allDocuments.map((document) => document.lines.length),
            ];
            const shares = options.limit === undefined
                ? capacities
                : UboCorpus.allocate(options.limit, capacities);
            const selectedSuiteRecords = suiteRecords.slice(0, shares[0]);
            const documents = allDocuments
                .map((document, index) => UboCorpus.slice(document, shares[index + 1]))
                .filter((document) => document.lines.length > 0);
            const corpus = await UboDifferential.corpusRecords(evaluator, documents);
            if (corpus.status !== OperationStatus.Passed) {
                return corpus;
            }
            const records = [...selectedSuiteRecords, ...(corpus.records ?? [])];
            if (records.length === 0) {
                return {
                    status: OperationStatus.Skipped,
                    reason: 'The selected uBO corpora have no active logical lines',
                };
            }
            const dialect = sandbox.header?.env?.join(',') ?? options.dialect ?? UBO_DIALECT;
            const observations = UboDifferential.observations({
                side,
                records,
                adapters,
                dialect,
            });
            const filterListDefects = await UboDifferential.filterListDefects({
                options,
                documents,
                records,
            });
            const metadata = UboDifferential.metadata({
                side,
                packageRoot,
                distPath,
                lock,
                cacheRoot,
                suite,
                adapters,
                options,
                sandbox,
                documents,
                records,
                candidate,
                revision,
                dialect,
            });
            const minimize = options.minimize !== false;
            let minimization: UboMinimizationSummary | undefined;
            let minimizedInputs = new Map<string, string>();
            if (minimize) {
                const minimizationResult = await UboDifferential.minimizeClusters({
                    observations,
                    registry,
                    metadata,
                    filterListDefects,
                    adapterNames: adapters,
                    evaluator,
                });
                minimizedInputs = minimizationResult.inputs;
                minimization = minimizationResult.summary;
            }
            const artifacts = DifferentialReport.create({
                metadata,
                observations,
                registry,
                partial: options.limit !== undefined || DEFAULT_ADAPTERS.some((name) => !adapters.includes(name)),
                filterListDefects: [...filterListDefects],
                minimize: minimize
                    ? (difference) => minimizedInputs.get(difference.key)
                    : undefined,
            });
            const paths = options.writeReport === false
                ? undefined
                : DifferentialReport.write(artifacts, {
                    packageRoot,
                    outputSlot: side === UboComparisonSide.Pinned ? 'ubo' : 'ubo-candidate',
                });
            return {
                status: artifacts.report.status,
                summary: {
                    reference: ReferenceKind.Ubo,
                    side,
                    status: artifacts.report.status,
                    totals: artifacts.report.totals,
                    clusters: artifacts.report.clusters.length,
                    lifecycle: artifacts.report.lifecycle.length,
                    report: artifacts.report,
                    paths,
                    filterListDefects: filterListDefects.length,
                    ...(options.captureArtifacts ? { artifacts } : {}),
                    ...(minimization ? { minimization } : {}),
                },
                observations,
            };
        } catch (error) {
            return {
                status: OperationStatus.Failed,
                reason: UboDifferential.errorMessage('uBO differential report creation failed', error),
            };
        } finally {
            await evaluator.close();
        }
    }

    /**
     * Evaluates fixture and mutant documents with the persistent reference evaluator.
     *
     * @param evaluator Open reference evaluator.
     * @param documents Fixture and mutant documents.
     *
     * @returns Records with provenance, or a side failure.
     */
    private static async corpusRecords(
        evaluator: UboSandboxEvaluator,
        documents: readonly UboCorpusDocument[],
    ): Promise<{ status: OperationStatus; reason?: string; records?: UboSandboxLineRecord[] }> {
        const records: UboSandboxLineRecord[] = [];
        for (const document of documents) {
            const indexes = document.lines
                .map((line, index) => ({ line, index }))
                .filter((entry) => entry.line.trim() !== '');
            const evaluated = await evaluator.evaluate(indexes.map((entry) => entry.line));
            if (evaluated.status !== OperationStatus.Passed) {
                return {
                    status: evaluated.status,
                    reason: evaluated.error ?? 'Fixture evaluation did not complete',
                };
            }
            if (evaluated.records.length !== indexes.length) {
                return {
                    status: OperationStatus.Failed,
                    reason: 'Fixture evaluation returned incomplete records',
                };
            }
            for (let index = 0; index < indexes.length; index += 1) {
                const source = evaluated.records[index];
                records.push({
                    ...source,
                    file: document.file,
                    line: indexes[index].index + 1,
                    lineEnd: indexes[index].index + 1,
                    text: indexes[index].line,
                    cond: [],
                    hint: null,
                    affinity: null,
                    active: true,
                    chainActive: true,
                    corpusRevision: document.revision,
                    fixture: document.fixture,
                });
            }
        }
        return { status: OperationStatus.Passed, records };
    }

    /**
     * Builds one observation per record and adapter.
     *
     * @param input Observation inputs.
     * @param input.side Compared side.
     * @param input.records Active records.
     * @param input.adapters Selected adapters.
     * @param input.dialect Actual dialect label.
     *
     * @returns Difference observations.
     */
    private static observations(input: {
        side: UboComparisonSide;
        records: readonly UboSandboxLineRecord[];
        adapters: readonly CandidateAdapterName[];
        dialect: string;
    }): DifferenceObservation[] {
        const observations: DifferenceObservation[] = [];
        for (const adapterName of input.adapters) {
            const adapter = UboDifferential.createAdapter(adapterName);
            const canonical = adapter.toCanonical(input.records.map((record) => record.text));
            for (let index = 0; index < input.records.length; index += 1) {
                const record = input.records[index];
                const masked = UboCanonicalComparison.records(record.text, record, canonical[index]);
                observations.push({
                    input: record.text,
                    reference: ReferenceKind.Ubo,
                    adapter: adapterName,
                    leftRecord: masked.reference,
                    rightRecord: masked.candidate,
                    leftOutput: masked.reference,
                    rightOutput: canonical[index],
                    comparison: compare(masked.reference, masked.candidate),
                    provenance: {
                        file: record.file,
                        line: record.line,
                        text: record.text,
                        cond: record.cond,
                        hint: record.hint ?? undefined,
                        affinity: record.affinity ?? undefined,
                        active: record.active ?? undefined,
                    },
                    corpusRevision: record.corpusRevision
                        ?? `${input.side}:unknown`,
                    fixture: record.fixture === true,
                    dialect: input.dialect,
                    aspect: AdapterAspect.Canonical,
                });
            }
        }
        return observations;
    }

    /**
     * Minimizes the first example of every unexplained cluster.
     *
     * @param input Minimization inputs.
     * @param input.observations Complete observations.
     * @param input.registry Known-difference registry.
     * @param input.metadata Collected report metadata.
     * @param input.adapterNames Selected adapter names.
     * @param input.evaluator Open reference evaluator.
     * @param input.filterListDefects Separate list defects rendered in the report.
     *
     * @returns Verified minimized inputs and totals.
     */
    private static async minimizeClusters(input: {
        observations: readonly DifferenceObservation[];
        registry: KnownDifferenceRegistryData;
        metadata: ReturnType<typeof ReportMetadata.collectNode>;
        adapterNames: readonly CandidateAdapterName[];
        evaluator: UboSandboxEvaluator;
        filterListDefects: readonly FilterListDefect[];
    }): Promise<{ inputs: Map<string, string>; summary: UboMinimizationSummary }> {
        const preliminary = DifferentialReport.create({
            metadata: input.metadata,
            observations: input.observations,
            registry: input.registry,
            filterListDefects: [...input.filterListDefects],
        });
        const targets = new Set(
            preliminary.report.lifecycle
                .filter((issue) => issue.kind === RegistryIssueKind.Unexplained && issue.clusterKey !== undefined)
                .map((issue) => issue.clusterKey!),
        );
        const adapters = new Map<string, CanonicalAdapter>();
        for (const name of input.adapterNames) {
            adapters.set(name, UboDifferential.createAdapter(name));
        }
        const inputs = new Map<string, string>();
        const reasons: string[] = [];
        let minimized = 0;
        let unavailable = 0;
        let tests = 0;
        for (const observation of input.observations) {
            if (targets.size === 0) {
                break;
            }
            let analyzed;
            try {
                analyzed = DifferenceClusterer.analyze(observation);
            } catch {
                continue;
            }
            if (analyzed === null || !targets.has(analyzed.key)) {
                continue;
            }
            const adapter = adapters.get(observation.adapter);
            if (!adapter) {
                continue;
            }
            targets.delete(analyzed.key);
            const outcome = await UboMinimizer.minimize({
                input: observation.input,
                adapter,
                adapterName: observation.adapter,
                field: analyzed.field,
                family: analyzed.family,
                signature: analyzed.signature,
                evaluate: (lines) => input.evaluator.evaluate(lines),
            });
            tests += outcome.tests;
            if (outcome.input !== undefined) {
                inputs.set(analyzed.key, outcome.input);
                minimized += 1;
            } else {
                unavailable += 1;
                if (outcome.reason !== undefined && reasons.length < 5) {
                    reasons.push(`${analyzed.key}: ${outcome.reason}`);
                }
            }
        }
        return {
            inputs,
            summary: {
                minimized,
                unavailable,
                tests,
                ...(reasons.length > 0 ? { reasons } : {}),
            },
        };
    }

    /**
     * Collects precomputed or detector-provided list defects.
     *
     * @param input Command options, documents, and records.
     * @param input.options Command options.
     * @param input.documents Selected fixture and mutant documents.
     * @param input.records Active records.
     *
     * @returns Separate list defects.
     */
    private static async filterListDefects(input: {
        options: UboDifferentialOptions;
        documents: readonly UboCorpusDocument[];
        records: readonly UboSandboxLineRecord[];
    }): Promise<readonly FilterListDefect[]> {
        if (input.options.filterListDefects !== undefined) {
            return input.options.filterListDefects;
        }
        if (input.options.filterListDefectsDetector === undefined) {
            return [];
        }
        return input.options.filterListDefectsDetector.detect({
            documents: input.documents,
            records: input.records,
        });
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
     * Reads exact bytes of one lock file.
     *
     * @param lockPath Lock file path.
     *
     * @returns File text.
     */
    private static readSnapshot(lockPath: string): string {
        return readFileSync(lockPath, 'utf8');
    }

    /**
     * Detects a pinned lock change without writing the lock.
     *
     * @param lockPath Pinned lock path.
     * @param snapshot Exact bytes read before the run.
     *
     * @returns Whether the pinned lock changed or became unreadable.
     */
    private static pinnedLockChanged(lockPath: string, snapshot: string): boolean {
        try {
            return UboDifferential.readSnapshot(lockPath) !== snapshot;
        } catch {
            return true;
        }
    }

    /**
     * Lists uAssets list requests from the pinned lock.
     *
     * @param lock Pinned uBO lock.
     *
     * @returns Requested filter-list files.
     */
    private static requestedFiles(lock: UboDifferentialLock) {
        return Object.entries(lock.repositories).flatMap(([repository, data]) => (
            data.files
                .filter((file) => file.role === CorpusFileRole.UboList)
                .map((file) => ({ repository, path: file.path, role: file.role }))
        ));
    }

    /**
     * Collects report metadata with actual dialect and command arguments.
     *
     * @param input Metadata inputs.
     * @param input.side Compared side.
     * @param input.packageRoot AGTree package root.
     * @param input.distPath Built entry point.
     * @param input.lock Active lock.
     * @param input.cacheRoot Shared cache root.
     * @param input.suite Selected suite.
     * @param input.adapters Selected adapters.
     * @param input.options Command options.
     * @param input.sandbox Complete sandbox result.
     * @param input.documents Selected fixture and mutant documents.
     * @param input.records Observed records selected after allocation.
     * @param input.candidate Candidate acquisition.
     * @param input.revision Registry corpus revision key.
     * @param input.dialect Actual dialect label.
     *
     * @returns Shared report metadata.
     */
    private static metadata(input: {
        side: UboComparisonSide;
        packageRoot: string;
        distPath: string;
        lock: UboDifferentialLock;
        cacheRoot: string;
        suite: UboSuite;
        adapters: readonly CandidateAdapterName[];
        options: UboDifferentialOptions;
        sandbox: UboSandboxResult;
        documents: readonly UboCorpusDocument[];
        records: readonly UboSandboxLineRecord[];
        candidate?: LatestAcquisitionResult;
        revision: string;
        dialect: string;
    }) {
        const {
            side, packageRoot, distPath, lock, cacheRoot, suite, adapters, options, sandbox,
            documents, records, candidate, revision, dialect,
        } = input;
        const sources = options.metadata;
        const suiteFiles = new Map((sandbox.header?.files ?? []).map((file) => [file.file, file]));
        const documentFiles = new Map(documents.map((document) => [document.file, document]));
        const observedCounts = new Map<string, number>();
        const observedText = new Map<string, string[]>();
        for (const record of records) {
            observedCounts.set(record.file, (observedCounts.get(record.file) ?? 0) + 1);
            const texts = observedText.get(record.file) ?? [];
            texts.push(record.text);
            observedText.set(record.file, texts);
        }
        const corpus = [...observedCounts.entries()].map(([file, lines]) => {
            const suiteFile = suiteFiles.get(file);
            const document = documentFiles.get(file);
            const fallbackText = document?.text ?? (observedText.get(file) ?? []).join('\n');
            const sha256 = suiteFile?.sha256
                ?? createHash('sha256').update(fallbackText).digest('hex');
            return { name: file, sha256, lines };
        });
        const isFixtureRecord = (file: string, fixture: boolean | undefined): boolean => (
            fixture === true || documentFiles.get(file)?.fixture === true
        );
        const isMutantRecord = (file: string): boolean => {
            const document = documentFiles.get(file);
            return document ? document.fixture === false : file.startsWith('mutants/');
        };
        const observedSuites: string[] = [];
        if (records.some((record) => !isFixtureRecord(record.file, record.fixture)
            && !isMutantRecord(record.file))) {
            observedSuites.push('uassets');
        }
        if (records.some((record) => isFixtureRecord(record.file, record.fixture))) {
            observedSuites.push('fixture');
        }
        if (records.some((record) => isMutantRecord(record.file))) {
            observedSuites.push('mutants');
        }
        return ReportMetadata.collectNode({
            packageRoot,
            distPath,
            refs: {
                uBO: lock.repositories.uBO.commit,
                uAssets: lock.repositories.uAssets.commit,
                mode: side,
            },
            corpus,
            method: {
                reference: ReferenceKind.Ubo,
                baseline: 'ubo-pinned',
                mode: side,
                suite,
                adapters: [...adapters],
                latest: options.latest === true,
                dialect,
                parserOptions: sandbox.header?.options ?? null,
                sandboxEnv: sandbox.header?.env ?? null,
                lockSha256: LockFile.sha256(lock),
                cacheState: existsSync(cacheRoot) ? 'present' : 'absent',
                limit: options.limit ?? null,
                minimize: options.minimize !== false,
                aspect: AdapterAspect.Canonical,
                corpusRevision: revision,
                corpusSuites: observedSuites,
                candidateDiff: candidate?.diff ?? null,
            },
            commandLine: [...(options.commandLine ?? UboDifferential.actualCommandLine(packageRoot))],
            load: sources?.load ?? { before: loadavg(), after: loadavg() },
        }, {
            now: sources?.now,
            git: sources?.git,
            environment: sources?.environment,
        });
    }

    /**
     * Returns the actual process arguments relative to the package root.
     *
     * @param packageRoot AGTree package root.
     *
     * @returns Command arguments recorded in the report.
     */
    private static actualCommandLine(packageRoot: string): string[] {
        const argumentsList = process.argv.slice(1).map((argument) => (
            path.isAbsolute(argument) ? path.relative(packageRoot, argument) : argument
        ));
        return argumentsList.length > 0 ? argumentsList : ['pnpm', 'test:differential:ubo'];
    }

    /**
     * Compares cluster identities between the pinned and candidate reports.
     *
     * @param pinned Pinned report summary.
     * @param candidate Candidate report summary.
     * @param pinnedObservations Pinned observations.
     * @param candidateObservations Candidate observations.
     *
     * @returns Candidate-only clusters classified as new upstream syntax.
     */
    private static candidateDiff(
        pinned: UboReportSummary,
        candidate: UboReportSummary,
        pinnedObservations: readonly DifferenceObservation[],
        candidateObservations: readonly DifferenceObservation[],
    ): UboCandidateDiffSummary {
        const baseline = new Map(pinned.report.clusters.map((cluster) => [cluster.key, cluster]));
        const current = new Map(candidate.report.clusters.map((cluster) => [cluster.key, cluster]));
        const examples = UboDifferential.clusterExamples(candidateObservations);
        const entry = (cluster: typeof pinned.report.clusters[number]): UboClusterDiffEntry => ({
            key: cluster.key,
            field: cluster.field,
            family: cluster.family,
            signature: cluster.signature,
            count: cluster.count,
            class: cluster.class,
            ...(cluster.explanation ? { explanation: cluster.explanation.name } : {}),
            ...(examples.has(cluster.key) ? { input: examples.get(cluster.key) } : {}),
        });
        const candidateOnly = [...current.values()]
            .filter((cluster) => !baseline.has(cluster.key))
            .map(entry)
            .sort((left, right) => left.key.localeCompare(right.key));
        return {
            baselineOnly: [...baseline.values()]
                .filter((cluster) => !current.has(cluster.key))
                .map(entry)
                .sort((left, right) => left.key.localeCompare(right.key)),
            candidateOnly,
            newUpstreamSyntax: candidateOnly.filter((cluster) => (
                cluster.class === DifferentialDisposition.Unexplained
                || cluster.class === DifferenceClass.NewUpstreamSyntax
            )),
            common: [...baseline.keys()].filter((key) => current.has(key)).sort(),
        };
    }

    /**
     * Collects one representative input per analyzed cluster.
     *
     * @param observations Observed comparisons.
     *
     * @returns Representative inputs keyed by cluster key.
     */
    private static clusterExamples(
        observations: readonly DifferenceObservation[],
    ): Map<string, string> {
        const examples = new Map<string, string>();
        for (const observation of observations) {
            try {
                const analyzed = DifferenceClusterer.analyze(observation);
                if (analyzed !== null && !examples.has(analyzed.key)) {
                    examples.set(analyzed.key, analyzed.input);
                }
            } catch {
                continue;
            }
        }
        return examples;
    }

    /**
     * Writes the candidate lock and combined diff below the ignored directory.
     *
     * @param packageRoot AGTree package root.
     * @param candidate Latest acquisition result.
     * @param diff Cluster diff.
     * @param status Candidate status.
     *
     * @returns Candidate review file paths.
     */
    private static writeCandidateReview(
        packageRoot: string,
        candidate: LatestAcquisitionResult,
        diff: UboCandidateDiffSummary,
        status: OperationStatus,
    ): { candidateLockPath: string; candidateDiffPath: string } {
        const directory = path.join(packageRoot, '.differential', 'ubo-candidate');
        const candidateLockPath = path.join(directory, 'candidate.lock.json');
        const candidateDiffPath = path.join(directory, 'candidate.diff.json');
        AtomicTextFile.write(candidateLockPath, LockFile.stringify(candidate.candidateLock));
        AtomicTextFile.write(candidateDiffPath, `${JSON.stringify({
            schema: CANDIDATE_DIFF_SCHEMA,
            status,
            revisions: candidate.diff.revisions,
            files: candidate.diff.files,
            clusters: diff,
        }, null, 4)}\n`);
        return { candidateLockPath, candidateDiffPath };
    }

    /**
     * Formats one neutral failure reason without leaking adapter output.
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
