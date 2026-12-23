import type { OperationStatus } from '../../shared/status';
import type { AdapterAspect, ValidatorProduct } from '../adapter';
import type { CandidateAdapterName } from '../commands/options';
import type { DifferenceClass } from '../explainers';

/**
 * References that the list differential can use.
 */
export enum ListReference {
    V5 = 'agtree-v5',
    V4 = 'agtree-v4',
    Ubo = 'ubo',
    CoreLibs = 'corelibs',
}

/**
 * Work that one child process can do.
 */
export enum ListJobKind {
    Compare = 'compare',
    Minimize = 'minimize',
}

/**
 * One unique line and its first source.
 */
export interface ListEntry {
    /**
     * Exact line text.
     */
    readonly text: string;

    /**
     * List that contains the line first, as `<repository>/<path>`.
     */
    readonly file: string;

    /**
     * One-based line number in that list.
     */
    readonly line: number;

    /**
     * Number of occurrences in all selected lists.
     */
    readonly count: number;
}

/**
 * NDJSON file with a part of the unique lines, one `ListEntry` per line.
 */
export interface ListShard {
    /**
     * Absolute file path.
     */
    readonly path: string;

    /**
     * SHA-256 of the file.
     */
    readonly sha256: string;

    /**
     * Number of entries.
     */
    readonly lines: number;

    /**
     * Product whose modifier data the validator adapter uses for these lines.
     */
    readonly product: ValidatorProduct;
}

/**
 * One differing rule of a cluster.
 */
export interface ListExample {
    /**
     * Rule text.
     */
    readonly input: string;

    /**
     * List that contains the rule first.
     */
    readonly file: string;

    /**
     * One-based line number in that list.
     */
    readonly line: number;

    /**
     * Number of occurrences in all selected lists.
     */
    readonly count: number;

    /**
     * Candidate adapter that found the difference.
     */
    readonly adapter: CandidateAdapterName;

    /**
     * Product of the validator adapter.
     */
    readonly product: ValidatorProduct;

    /**
     * Reference value of the first differing field, shortened.
     */
    readonly reference: string;

    /**
     * Candidate value of the first differing field, shortened.
     */
    readonly candidate: string;
}

/**
 * Rules that differ in the same way.
 */
export interface ListCluster {
    /**
     * Cluster key of the differential reports.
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
     * Compared aspect.
     */
    readonly aspect: AdapterAspect;

    /**
     * Registry entry that explains the cluster, or null for an unexplained cluster.
     */
    readonly entry: string | null;

    /**
     * Class suggested by an explainer. It is a hint and does not explain a cluster.
     */
    readonly hint: DifferenceClass | null;

    /**
     * Candidate adapters that found the difference.
     */
    readonly adapters: readonly string[];

    /**
     * Number of affected unique rules.
     */
    readonly rules: number;

    /**
     * Number of affected source lines in all selected lists.
     */
    readonly occurrences: number;

    /**
     * Shortest affected rules.
     */
    readonly examples: readonly ListExample[];

    /**
     * Shortest text that shows the same difference, when it was calculated.
     */
    readonly minimized?: string;

    /**
     * Reason of a missing minimized text.
     */
    readonly minimizationError?: string;
}

/**
 * Result of comparing some unique lines with one reference. Every line is counted once in the first four numbers.
 */
export interface ListTally {
    /**
     * Compared fields are equal.
     */
    readonly matching: number;

    /**
     * At least one field or aspect differs.
     */
    readonly differing: number;

    /**
     * No field has a value on both sides.
     */
    readonly notComparable: number;

    /**
     * Lines outside the scope of the reference, by syntax name.
     */
    readonly excluded: Readonly<Record<string, number>>;

    /**
     * Differing lines with at least one unexplained difference.
     */
    readonly unexplained: number;

    /**
     * Difference clusters.
     */
    readonly clusters: readonly ListCluster[];
}

/**
 * Settings shared by all jobs of one reference.
 */
export interface ListJobContext {
    /**
     * AGTree package root.
     */
    readonly packageRoot: string;

    /**
     * Shared corpus cache root.
     */
    readonly cacheRoot: string;

    /**
     * Compared reference.
     */
    readonly reference: ListReference;

    /**
     * Selected candidate adapters.
     */
    readonly adapters: readonly CandidateAdapterName[];
}

/**
 * Comparison of one shard.
 */
export interface ListCompareJob extends ListJobContext {
    /**
     * Job kind.
     */
    readonly kind: ListJobKind.Compare;

    /**
     * Compared lines.
     */
    readonly shard: ListShard;
}

/**
 * Minimization of cluster examples.
 */
export interface ListMinimizeJob extends ListJobContext {
    /**
     * Job kind.
     */
    readonly kind: ListJobKind.Minimize;

    /**
     * Cluster keys with the rule to minimize.
     */
    readonly targets: readonly {
        readonly key: string;
        readonly example: ListExample;
    }[];
}

/**
 * Any job of a child process.
 */
export type ListJob = ListCompareJob | ListMinimizeJob;

/**
 * Result of a comparison job.
 */
export interface ListCompareResult {
    /**
     * Result kind.
     */
    readonly kind: ListJobKind.Compare;

    /**
     * SHA-256 of the entries that the job read.
     */
    readonly sha256: string;

    /**
     * Number of entries that the job read.
     */
    readonly lines: number;

    /**
     * Comparison result.
     */
    readonly tally: ListTally;
}

/**
 * Result of a minimization job.
 */
export interface ListMinimizeResult {
    /**
     * Result kind.
     */
    readonly kind: ListJobKind.Minimize;

    /**
     * One result per target, in the same order.
     */
    readonly results: readonly {
        readonly input?: string;
        readonly error?: string;
    }[];
}

/**
 * Job result.
 */
export type ListJobResult = ListCompareResult | ListMinimizeResult;

/**
 * File that a child process writes: a result, or a failure with a public status.
 */
export interface ListJobOutput {
    /**
     * Job result, when the job completed.
     */
    readonly result?: ListJobResult;

    /**
     * Public failure, when the job did not complete.
     */
    readonly failure?: { readonly status: OperationStatus; readonly message: string };

    /**
     * Largest resident set size of the child process in bytes.
     */
    readonly peakRssBytes: number;
}
