import { existsSync } from 'node:fs';
import { loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { type LoadMetadata, type NodeReportMetadataDependencies, ReportMetadata } from '../../shared/report-metadata';
import { OperationStatus } from '../../shared/status';
import { AdapterAspect, type CanonicalAdapter, ValidatorProduct } from '../adapter';
import { AgTreeAstAdapter } from '../adapters/agtree-ast';
import { AgTreeAstValidatorAdapter, VALIDATOR_PRODUCT_PLATFORMS } from '../adapters/agtree-ast-validator';
import {
    AgTreeReleasedAdapter,
    RELEASED_NORMALIZATIONS,
    type ReleasedCanonicalRecord,
    type ReleasedConversion,
    type ReleasedDetails,
    ReleasedVerdict,
    ReleasedVersion,
} from '../adapters/agtree-released';
import { AgTreeWorkspaceDetails } from '../adapters/agtree-workspace';
import { CANONICAL_FIELDS, type CanonicalRecord, CanonicalSentinel } from '../canon';
import { type AnalyzedDifference, DifferenceClusterer, type DifferenceObservation } from '../cluster';
import { compare, type ComparisonResult, ComparisonState } from '../compare';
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

import {
    OfflineCorpus,
    OfflineCorpusError,
    type OfflineDocument,
    OfflineSuite,
} from './corpus';
import { CandidateAdapterName, OfflineReferenceName } from './options';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

const RELEASED_VERSIONS: Record<OfflineReferenceName, ReleasedVersion> = {
    [OfflineReferenceName.V5]: ReleasedVersion.V5,
    [OfflineReferenceName.V4]: ReleasedVersion.V4,
};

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
 * One non-canonical released aspect compared by the offline runner.
 */
interface ReleasedAspect {
    /**
     * Aspect name stored in registry matches.
     */
    readonly aspect: AdapterAspect;

    /**
     * Aspect-specific field name stored in registry matches.
     */
    readonly field: string;

    /**
     * Reads the aspect value from one detail record.
     *
     * @param details Released or workspace detail record.
     *
     * @returns Aspect value.
     */
    readonly value: (details: ReleasedDetails) => unknown;

    /**
     * Compares two aspect values. The default is deep equality.
     *
     * @param left Reference value.
     * @param right Candidate value.
     *
     * @returns Whether the values are equal.
     */
    readonly equal?: (left: unknown, right: unknown) => boolean;
}

/**
 * Compares conversion status, forms, and form count. Error texts are diagnostics and are not compared.
 *
 * @param left Reference conversion.
 * @param right Candidate conversion.
 *
 * @returns Whether both conversions have the same outcome.
 */
const equalConversions = (left: unknown, right: unknown): boolean => {
    const a = left as ReleasedConversion;
    const b = right as ReleasedConversion;
    return a.status === b.status
        && a.formCount === b.formCount
        && isDeepStrictEqual(a.forms, b.forms);
};

/**
 * Released aspects compared after canonical fields.
 */
const RELEASED_ASPECTS: readonly ReleasedAspect[] = [
    {
        aspect: AdapterAspect.Verdict,
        field: 'released.verdict',
        value: (details) => details.verdict,
    },
    {
        aspect: AdapterAspect.Type,
        field: 'released.type',
        value: (details) => details.type,
    },
    {
        aspect: AdapterAspect.Syntax,
        field: 'released.syntax',
        value: (details) => details.syntax,
    },
    {
        aspect: AdapterAspect.Facts,
        field: 'released.facts',
        value: (details) => details.facts,
    },
    {
        aspect: AdapterAspect.Text,
        field: 'released.text',
        value: (details) => details.generated,
    },
    {
        aspect: AdapterAspect.Conversion,
        field: 'released.conversion.adg',
        value: (details) => details.conversions.adg,
        equal: equalConversions,
    },
    {
        aspect: AdapterAspect.Conversion,
        field: 'released.conversion.ubo',
        value: (details) => details.conversions.ubo,
        equal: equalConversions,
    },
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
        const releasedVersion = RELEASED_VERSIONS[reference];
        const released = new AgTreeReleasedAdapter(releasedVersion);
        const workspaceDetails = new AgTreeWorkspaceDetails();
        const adaptersByName = new Map<string, CanonicalAdapter>();
        for (const adapterName of adapters) {
            adaptersByName.set(adapterName, OfflineDifferential.createAdapter(adapterName));
        }
        const aspectAdapter = adapters.includes(CandidateAdapterName.Ast)
            ? CandidateAdapterName.Ast
            : adapters[0];
        const observations: DifferenceObservation[] = [];
        for (const document of documents) {
            const releasedRecords = released.toCanonical(document.lines);
            const workspaceRecords = workspaceDetails.toDetails(document.lines);
            for (const adapterName of adapters) {
                const adapter = adaptersByName.get(adapterName)!;
                const { leftRecords, rightRecords } = OfflineDifferential.records({
                    released,
                    releasedRecords,
                    adapter,
                    adapterName,
                    lines: document.lines,
                    file: document.file,
                });
                for (let index = 0; index < document.lines.length; index += 1) {
                    const leftRecord = leftRecords[index];
                    const rightRecord = rightRecords[index];
                    observations.push({
                        input: document.lines[index],
                        reference: ReferenceKind.Released,
                        adapter: adapterName,
                        leftRecord,
                        rightRecord,
                        leftOutput: leftRecord.released,
                        rightOutput: rightRecord,
                        comparison: compare(leftRecord, rightRecord),
                        provenance: {
                            file: document.file,
                            line: index + 1,
                            text: document.lines[index],
                        },
                        corpusRevision: document.revision,
                        fixture: document.fixture,
                        aspect: AdapterAspect.Canonical,
                    });
                    if (adapterName === aspectAdapter) {
                        observations.push(...OfflineDifferential.aspectObservations({
                            document,
                            adapter: adapterName,
                            index,
                            leftRecord,
                            rightRecord,
                            left: leftRecord.released,
                            right: workspaceRecords[index],
                        }));
                    }
                }
            }
        }
        const minimize = options.minimize === false
            ? undefined
            : OfflineDifferential.minimizer(released, adapters);
        const metadata = OfflineDifferential.metadata({
            packageRoot,
            distPath,
            documents,
            reference,
            releasedPackageVersion: released.packageVersion,
            adapters,
            options,
        });
        const artifacts = DifferentialReport.create({
            metadata,
            observations,
            registry,
            partial: OfflineDifferential.isPartial(options, adapters),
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
     * Gets comparable records for one candidate adapter.
     *
     * The validator candidate judges modifiers for the product of the source list, so the released
     * validator judges the same modifiers for the same product.
     *
     * @param input Comparison inputs.
     * @param input.released Released adapter.
     * @param input.releasedRecords Released parser records for the lines.
     * @param input.adapter Candidate adapter.
     * @param input.adapterName Candidate adapter name.
     * @param input.lines Input lines.
     * @param input.file Source list or derived document name.
     *
     * @returns Reference and candidate records.
     */
    private static records(input: {
        released: AgTreeReleasedAdapter;
        releasedRecords: ReleasedCanonicalRecord[];
        adapter: CanonicalAdapter;
        adapterName: string;
        lines: readonly string[];
        file: string;
    }): { leftRecords: ReleasedCanonicalRecord[]; rightRecords: CanonicalRecord[] } {
        const {
            released, releasedRecords, adapter, adapterName, lines, file,
        } = input;
        if (adapterName !== CandidateAdapterName.Validator) {
            return { leftRecords: releasedRecords, rightRecords: adapter.toCanonical(lines) };
        }
        const product = path.posix.basename(file) === UBO_FIXTURE_NAME
            ? ValidatorProduct.UboForFirefox
            : ValidatorProduct.AdguardForWindows;
        return {
            leftRecords: released.validate(lines, releasedRecords, product),
            rightRecords: adapter.toCanonical(lines, { platforms: [VALIDATOR_PRODUCT_PLATFORMS[product]] }),
        };
    }

    /**
     * Creates one observation per differing released aspect for a source line.
     *
     * @param input Aspect context.
     * @param input.document Owned document.
     * @param input.adapter Candidate adapter name.
     * @param input.index Zero-based line index.
     * @param input.leftRecord Reference canonical record.
     * @param input.rightRecord Candidate canonical record.
     * @param input.left Released detail record.
     * @param input.right Workspace detail record.
     *
     * @returns Differing aspect observations in stable order.
     */
    private static aspectObservations(input: {
        document: OfflineDocument;
        adapter: CandidateAdapterName;
        index: number;
        leftRecord: CanonicalRecord;
        rightRecord: CanonicalRecord;
        left: ReleasedDetails;
        right: ReleasedDetails;
    }): DifferenceObservation[] {
        const {
            document, adapter, index, leftRecord, rightRecord, left, right,
        } = input;
        const familyRecord = leftRecord.cls === CanonicalSentinel.NotExposed ? rightRecord : leftRecord;
        const family = DifferenceClusterer.family(familyRecord);
        if (left.verdict !== right.verdict) {
            const verdict = RELEASED_ASPECTS[0];
            return [OfflineDifferential.aspectObservation({
                document,
                adapter,
                index,
                leftRecord,
                rightRecord,
                family,
                aspect: verdict,
                left: verdict.value(left),
                right: verdict.value(right),
            })];
        }
        if (left.verdict !== ReleasedVerdict.Accepted) {
            return [];
        }
        const observations: DifferenceObservation[] = [];
        for (const aspect of RELEASED_ASPECTS.slice(1)) {
            const leftValue = aspect.value(left);
            const rightValue = aspect.value(right);
            if ((aspect.equal ?? isDeepStrictEqual)(leftValue, rightValue)) {
                continue;
            }
            observations.push(OfflineDifferential.aspectObservation({
                document,
                adapter,
                index,
                leftRecord,
                rightRecord,
                family,
                aspect,
                left: leftValue,
                right: rightValue,
            }));
        }
        return observations;
    }

    /**
     * Creates one differing aspect observation.
     *
     * @param input Aspect observation fields.
     * @param input.document Owned document.
     * @param input.adapter Candidate adapter name.
     * @param input.index Zero-based line index.
     * @param input.leftRecord Reference canonical record.
     * @param input.rightRecord Candidate canonical record.
     * @param input.family Rule family derived from the accepted side.
     * @param input.aspect Aspect descriptor.
     * @param input.left Reference aspect value.
     * @param input.right Candidate aspect value.
     *
     * @returns Differing aspect observation.
     */
    private static aspectObservation(input: {
        document: OfflineDocument;
        adapter: CandidateAdapterName;
        index: number;
        leftRecord: CanonicalRecord;
        rightRecord: CanonicalRecord;
        family: string;
        aspect: ReleasedAspect;
        left: unknown;
        right: unknown;
    }): DifferenceObservation {
        const {
            document, adapter, index, leftRecord, rightRecord, family, aspect, left, right,
        } = input;
        return {
            input: document.lines[index],
            reference: ReferenceKind.Released,
            adapter,
            leftRecord,
            rightRecord,
            leftOutput: left,
            rightOutput: right,
            comparison: OfflineDifferential.notApplicableComparison(),
            provenance: {
                file: document.file,
                line: index + 1,
                text: document.lines[index],
            },
            corpusRevision: document.revision,
            fixture: document.fixture,
            aspect: aspect.aspect,
            aspectField: aspect.field,
            aspectComparison: {
                left,
                right,
                equal: false,
            },
            family,
        };
    }

    /**
     * Creates a comparison whose canonical fields do not apply to an aspect observation.
     *
     * @returns Every canonical field marked not-applicable.
     */
    private static notApplicableComparison(): ComparisonResult {
        return Object.fromEntries(CANONICAL_FIELDS.map((field) => [
            field,
            ComparisonState.NotApplicable,
        ])) as ComparisonResult;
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
     * Builds a per-adapter direction-aware minimizer for unexplained clusters.
     *
     * @param released Released adapter for one reference.
     * @param adapters Selected candidate adapter names.
     *
     * @returns Minimizer function for report creation.
     */
    private static minimizer(
        released: AgTreeReleasedAdapter,
        adapters: readonly CandidateAdapterName[],
    ): (difference: AnalyzedDifference) => string {
        const candidates = new Map<string, CanonicalAdapter>();
        for (const name of adapters) {
            candidates.set(name, OfflineDifferential.createAdapter(name));
        }
        return (difference) => {
            const adapter = candidates.get(difference.adapter);
            if (!adapter) {
                throw new Error(`The candidate adapter is unavailable for minimization: ${difference.adapter}`);
            }
            const workspace = new AgTreeWorkspaceDetails();
            const target = {
                field: difference.field,
                family: difference.family,
                signature: difference.signature,
                aspect: difference.aspect,
            };
            const evaluate = (candidate: string) => {
                const { leftRecords, rightRecords } = OfflineDifferential.records({
                    released,
                    releasedRecords: released.toCanonical([candidate]),
                    adapter,
                    adapterName: difference.adapter,
                    lines: [candidate],
                    file: difference.provenance.file,
                });
                const [leftRecord] = leftRecords;
                const [rightRecord] = rightRecords;
                const aspect = difference.aspect !== undefined && difference.aspect !== AdapterAspect.Canonical
                    ? RELEASED_ASPECTS.find((entry) => entry.field === difference.field)
                    : undefined;
                if (aspect) {
                    const leftValue = aspect.value(leftRecord.released);
                    const rightValue = aspect.value(workspace.toDetails([candidate])[0]);
                    const familyRecord = leftRecord.cls === CanonicalSentinel.NotExposed
                        ? rightRecord
                        : leftRecord;
                    return DifferenceClusterer.analyze({
                        input: candidate,
                        reference: ReferenceKind.Released,
                        adapter: difference.adapter,
                        leftRecord,
                        rightRecord,
                        comparison: OfflineDifferential.notApplicableComparison(),
                        provenance: { file: 'minimize', line: 1, text: candidate },
                        corpusRevision: difference.corpusRevision,
                        aspect: aspect.aspect,
                        aspectField: aspect.field,
                        aspectComparison: {
                            left: leftValue,
                            right: rightValue,
                            equal: (aspect.equal ?? isDeepStrictEqual)(leftValue, rightValue),
                        },
                        family: DifferenceClusterer.family(familyRecord),
                    });
                }
                return DifferenceClusterer.analyze({
                    input: candidate,
                    reference: ReferenceKind.Released,
                    adapter: difference.adapter,
                    leftRecord,
                    rightRecord,
                    comparison: compare(leftRecord, rightRecord),
                    provenance: { file: 'minimize', line: 1, text: candidate },
                    corpusRevision: difference.corpusRevision,
                    aspect: AdapterAspect.Canonical,
                });
            };
            const result = DifferenceMinimizer.minimize(
                difference.input,
                DifferenceMinimizer.predicate(evaluate, target),
            );
            if (result.input.length > difference.input.length) {
                throw new Error('The minimized input is longer than the original input');
            }
            return result.input;
        };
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
    }) {
        const {
            packageRoot,
            distPath,
            documents,
            reference,
            releasedPackageVersion,
            adapters,
            options,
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
