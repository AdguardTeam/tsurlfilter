import type { OperationStatus } from '../shared/status';

import type { AdapterAspect } from './adapter';
import type { DifferenceClass, ReferenceKind } from './explainers';

/**
 * Corpus revision name of the public lists in observations and registry counts.
 */
export const LISTS_REVISION = 'lists';

/**
 * Released baselines that can own a known-difference registry.
 */
export enum RegistryBaseline {
    V5 = 'agtree-v5',
    V4 = 'agtree-v4',
}

/**
 * Lifecycle problem kinds that make a differential run fail.
 */
export enum RegistryIssueKind {
    Unexplained = 'unexplained',
    Stale = 'stale',
    Drift = 'drift',
    Minimization = 'minimization',
}

/**
 * Narrow properties used to identify one discrepancy cluster.
 */
export interface KnownDifferenceMatch {
    /**
     * First differing canonical field or released aspect field.
     */
    field: string;

    /**
     * Rule family.
     */
    family: string;

    /**
     * Direction-aware cluster signature. It covers every differing field.
     */
    signature: string;

    /**
     * Exact fixture input, when applicable.
     */
    input?: string;

    /**
     * Narrow regular expression for the input, when applicable.
     */
    inputPattern?: string;

    /**
     * Released comparison aspect.
     */
    aspect?: AdapterAspect;
}

/**
 * Previous-AGTree example values.
 */
export interface KnownDifferenceExample {
    /**
     * Original input rule.
     */
    input: string;

    /**
     * Released output or record value.
     */
    old: unknown;

    /**
     * Current output or record value.
     */
    new: unknown;
}

/**
 * Review boundary for an intentional difference.
 */
export interface KnownDifferenceReview {
    /**
     * Release or date before which the entry must be reviewed.
     */
    before: string;
}

/**
 * One intentional difference and its maintenance evidence.
 */
export interface KnownDifferenceEntry {
    /**
     * Stable registry identifier.
     */
    id: string;

    /**
     * Narrow cluster matches of one cause. A single match can be written
     * without the surrounding array. Every match must stay observed.
     */
    match: KnownDifferenceMatch | KnownDifferenceMatch[];

    /**
     * Difference class.
     */
    class: DifferenceClass;

    /**
     * Technical explanation of the observed behavior.
     */
    explanation: string;

    /**
     * Documentation or implementation references.
     */
    references: string[];

    /**
     * Reason why the difference is intentional.
     */
    justification: string;

    /**
     * Regression test as `<path>#<name>`. The path is a `.test.ts` file with the test name, or a syntax case
     * file (`.cases.ts` below `test/cases/`) with the case id. The part after the hash is required.
     */
    regressionTest: string;

    /**
     * Expected occurrence counts keyed by corpus revision. The `LISTS_REVISION` key marks an entry that the list
     * differential found. Its count is not checked, because the public lists change all the time.
     */
    count: Record<string, number>;

    /**
     * Maintainer responsible for review.
     */
    owner: string;

    /**
     * Review boundary.
     */
    review: KnownDifferenceReview;

    /**
     * Previous-AGTree example, required only for released comparisons.
     */
    example?: KnownDifferenceExample;

    /**
     * Existing changelog entry pointer, required only for released comparisons.
     */
    changelog?: string;
}

/**
 * Complete registry file for one reference.
 */
export interface KnownDifferenceRegistryData {
    /**
     * Reference implementation kind.
     */
    reference: ReferenceKind;

    /**
     * Released baseline for previous-AGTree comparisons.
     */
    baseline?: RegistryBaseline;

    /**
     * Corpus lock associated with the counts.
     */
    lock: string;

    /**
     * Intentional differences.
     */
    entries: KnownDifferenceEntry[];
}

/**
 * Observed cluster counts supplied to registry lifecycle checks.
 */
export interface RegistryClusterObservation {
    /**
     * Unique identity of this observation within the evaluated run.
     */
    observationId: string;

    /**
     * Complete cluster key.
     */
    key: string;

    /**
     * First differing field.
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
     * Representative original input.
     */
    input: string;

    /**
     * Corpus revision used for count validation.
     */
    corpusRevision: string;

    /**
     * Number of discrepancies represented by this observation.
     */
    count: number;

    /**
     * Released comparison aspect, when applicable.
     */
    aspect?: AdapterAspect;

    /**
     * Whether this cluster comes from a committed fixture.
     */
    fixture?: boolean;
}

/**
 * One lifecycle failure.
 */
export interface RegistryIssue {
    /**
     * Failure kind.
     */
    kind: RegistryIssueKind;

    /**
     * Human-readable failure detail.
     */
    message: string;

    /**
     * Related registry entry, when available.
     */
    entryId?: string;

    /**
     * Related cluster, when available.
     */
    clusterKey?: string;

    /**
     * Unique observation identity, when the issue belongs to one observation.
     */
    observationId?: string;

    /**
     * Expected revision counts for drift.
     */
    expected?: Record<string, number>;

    /**
     * Observed revision counts for drift.
     */
    observed?: Record<string, number>;
}

/**
 * Registry lifecycle outcome.
 */
export interface RegistryLifecycleResult {
    /**
     * Public operation status.
     */
    status: OperationStatus;

    /**
     * Unexplained, stale, and drift failures.
     */
    issues: RegistryIssue[];

    /**
     * Registry entry matched to each observation identity.
     */
    explanations: Record<string, string>;

    /**
     * Observed counts keyed by entry and corpus revision.
     */
    observedCounts: Record<string, Record<string, number>>;
}

/**
 * Optional lifecycle validation context.
 */
export interface RegistryLifecycleOptions {
    /**
     * Package root used to validate regression and changelog references.
     */
    packageRoot?: string;

    /**
     * Whether the run covers only a part of the corpus or of the adapters. Such a run cannot prove an exact
     * count, so it does not report stale entries and counts below the registry. It still reports unexplained
     * differences, clusters that match more than one entry, fixture matches without input evidence, and
     * counts above the registry.
     */
    partial?: boolean;

    /**
     * Corpus revisions that the registry cannot cover, for example a candidate uBO revision. A partial run does
     * not check the counts of these revisions. An unexplained difference in them still fails.
     */
    unregisteredRevisions?: readonly string[];
}
