import type { OperationStatus } from '../../shared/status';

/**
 * Acceptance result shared by AGTree and the released engine.
 */
export enum AcceptanceStatus {
    Accepted = 'accepted',
    Rejected = 'rejected',
}

/**
 * Generated rule forms.
 */
export enum EngineAcceptanceCaseKind {
    SingleBlock = 'single-block',
    SingleException = 'single-exception',
    SingleNegated = 'single-negated',
    SingleBlockValue = 'single-block-value',
    SingleExceptionValue = 'single-exception-value',
    PairBlock = 'pair-block',
    PairException = 'pair-exception',
}

/**
 * Released-engine products checked by the register.
 */
export enum EngineAcceptanceProduct {
    Mv2 = 'mv2',
    Mv3 = 'mv3',
}

/**
 * AGTree validator paths checked by the register.
 */
export enum AgTreeValidatorKind {
    Public = 'public',
    Table = 'table',
}

/**
 * Direction of an acceptance difference.
 */
export enum EngineAcceptanceDriftDirection {
    EngineOnly = 'engine-only',
    AgTreeOnly = 'agtree-only',
}

/**
 * Machine-readable report schema versions.
 */
export enum EngineAcceptanceReportSchema {
    V1 = 'agtree-engine-acceptance-drift/v1',
}

/**
 * One generated network-rule input.
 */
export interface EngineAcceptanceCase {
    /**
     * Primary modifier spelling without negation or a value.
     */
    readonly modifier: string;

    /**
     * Second modifier spelling for a pair, or null for a single-modifier input.
     */
    readonly pairedWith: string | null;

    /**
     * Complete network-rule text passed to both implementations.
     */
    readonly input: string;

    /**
     * Generated rule form.
     */
    readonly kind: EngineAcceptanceCaseKind;
}

/**
 * Acceptance verdict with an optional rejection reason.
 */
export interface AcceptanceVerdict {
    /**
     * Whether construction or validation accepted the input.
     */
    readonly status: AcceptanceStatus;

    /**
     * Rejection detail, or null for an accepted input.
     */
    readonly error: string | null;
}

/**
 * Product-specific modifier flags behind an AGTree verdict.
 */
export interface EngineAcceptanceModifierData {
    /**
     * Canonical modifier name recorded by AGTree, when present.
     */
    readonly name: string | null;

    /**
     * Whether the modifier can only be used in blocking rules.
     */
    readonly blockOnly: boolean;

    /**
     * Whether the modifier can only be used in exception rules.
     */
    readonly exceptionOnly: boolean;

    /**
     * Whether the modifier spelling can be negated.
     */
    readonly negatable: boolean;

    /**
     * Whether the modifier accepts a value.
     */
    readonly assignable: boolean;

    /**
     * Whether an assignable modifier can omit its value.
     */
    readonly valueOptional: boolean;

    /**
     * Whether only exception rules can omit the value.
     */
    readonly valueOptionalExceptionOnly: boolean;

    /**
     * Whether AGTree marks the modifier as deprecated.
     */
    readonly deprecated: boolean;

    /**
     * Whether AGTree marks the modifier as removed.
     */
    readonly removed: boolean;

    /**
     * Recorded value grammar or regular expression.
     */
    readonly valueFormat: string | null;

    /**
     * Recorded modifier conflict names.
     */
    readonly conflicts: readonly string[];

    /**
     * Whether the conflict list contains the only permitted companions.
     */
    readonly inverseConflicts: boolean;
}

/**
 * AGTree verdict and the data used to explain it.
 */
export interface AgTreeDataDecision extends AcceptanceVerdict {
    /**
     * KB description and reference recorded in AGTree data.
     */
    readonly kbStatement: string;

    /**
     * Product-specific data, or null when the product has no row.
     */
    readonly modifierData: EngineAcceptanceModifierData | null;
}

/**
 * Injected released-engine boundary used by ordinary unit tests.
 */
export interface EngineAcceptanceAdapter {
    /**
     * Runs the released rule constructor for one input.
     *
     * @param input Complete network-rule text.
     *
     * @returns Constructor acceptance verdict.
     */
    accept(input: string): AcceptanceVerdict;
}

/**
 * Injected AGTree boundary used by ordinary unit tests.
 */
export interface AgTreeAcceptanceAdapter {
    /**
     * Validates one input for one product through both AGTree paths.
     *
     * @param testCase Generated input and its primary modifier.
     * @param product Target product.
     *
     * @returns One data decision per validator path.
     */
    evaluate(
        testCase: EngineAcceptanceCase,
        product: EngineAcceptanceProduct,
    ): Readonly<Record<AgTreeValidatorKind, AgTreeDataDecision>>;
}

/**
 * One acceptance difference in the drift register.
 */
export interface EngineAcceptanceDriftRow {
    /**
     * Primary modifier spelling without negation or a value.
     */
    readonly modifier: string;

    /**
     * Second modifier spelling for a pair, or null for a single-modifier input.
     */
    readonly pairedWith: string | null;

    /**
     * Complete network-rule text passed to both implementations.
     */
    readonly input: string;

    /**
     * Generated rule form.
     */
    readonly kind: EngineAcceptanceCaseKind;

    /**
     * Target product for the AGTree verdict.
     */
    readonly product: EngineAcceptanceProduct;

    /**
     * AGTree validator path that produced the verdict.
     */
    readonly validator: AgTreeValidatorKind;

    /**
     * KB statement recorded for the primary modifier.
     */
    readonly kbStatement: string;

    /**
     * AGTree verdict and its product-specific modifier data.
     */
    readonly agTreeDataDecision: AgTreeDataDecision;

    /**
     * Released-engine constructor verdict.
     */
    readonly engineVerdict: AcceptanceVerdict;

    /**
     * Which implementation accepted the input.
     */
    readonly direction: EngineAcceptanceDriftDirection;
}

/**
 * Reproduction metadata stored in every report.
 */
export interface EngineAcceptanceMetadata {
    /**
     * Command used to create the report.
     */
    readonly command: string;

    /**
     * Git revision of the current AGTree sources.
     */
    readonly agTreeRevision: string;

    /**
     * Whether tracked files were dirty when the report was created.
     */
    readonly agTreeDirty: boolean;

    /**
     * SHA-256 of the current AGTree dist entry.
     */
    readonly agTreeDistSha256: string;

    /**
     * Whether the newest src/** file has a later mtime than dist/index.js.
     */
    readonly agTreeDistStale: boolean;

    /**
     * Exact npm alias used for the released engine.
     */
    readonly engineAlias: string;

    /**
     * Exact released-engine version.
     */
    readonly engineVersion: string;

    /**
     * AGTree version resolved from the released engine.
     */
    readonly engineAgTreeVersion: string;

    /**
     * Node.js runtime version.
     */
    readonly runtime: string;

    /**
     * Operating-system identifier.
     */
    readonly os: string;

    /**
     * CPU model and architecture.
     */
    readonly cpu: string;

    /**
     * SHA-256 of the JSON-encoded generated input list.
     */
    readonly inputSha256: string;
}

/**
 * Generated input counts by rule form.
 */
export interface EngineAcceptanceGenerationSummary {
    /**
     * Total generated input count.
     */
    readonly inputCount: number;

    /**
     * Unique generated input count.
     */
    readonly uniqueInputCount: number;

    /**
     * Number of known modifier spellings.
     */
    readonly modifierCount: number;

    /**
     * Number of modifier spellings with a sample value.
     */
    readonly valuedModifierCount: number;

    /**
     * Number of modifiers used as the first member of generated pairs.
     */
    readonly restrictedModifierCount: number;

    /**
     * Input count for each generated rule form.
     */
    readonly composition: Readonly<Record<EngineAcceptanceCaseKind, number>>;

    /**
     * Arithmetic that explains the total input count.
     */
    readonly formula: string;
}

/**
 * Comparison and difference counts for one grouping.
 */
export interface EngineAcceptanceSummaryGroup {
    /**
     * Total verdict comparisons in the group.
     */
    readonly comparisons: number;

    /**
     * Differing verdict comparisons in the group.
     */
    readonly differences: number;
}

/**
 * Aggregate register counts.
 */
export interface EngineAcceptanceSummary {
    /**
     * Total comparisons across products and validator paths.
     */
    readonly comparisons: number;

    /**
     * Comparisons with equal verdicts.
     */
    readonly agreements: number;

    /**
     * Comparisons with different verdicts.
     */
    readonly differences: number;

    /**
     * Differing verdict comparisons accepted only by the released engine.
     */
    readonly engineOnly: number;

    /**
     * Differing verdict comparisons accepted only by AGTree.
     */
    readonly agTreeOnly: number;

    /**
     * Counts grouped by target product.
     */
    readonly byProduct: Readonly<Record<EngineAcceptanceProduct, EngineAcceptanceSummaryGroup>>;

    /**
     * Counts grouped by AGTree validator path.
     */
    readonly byValidator: Readonly<Record<AgTreeValidatorKind, EngineAcceptanceSummaryGroup>>;

    /**
     * Counts grouped by generated rule form.
     */
    readonly byKind: Readonly<Record<EngineAcceptanceCaseKind, EngineAcceptanceSummaryGroup>>;
}

/**
 * Complete deterministic machine-readable report.
 */
export interface EngineAcceptanceReport {
    /**
     * Report schema version.
     */
    readonly schema: EngineAcceptanceReportSchema;

    /**
     * Report-only operation status.
     */
    readonly status: OperationStatus.Passed;

    /**
     * Reproduction metadata.
     */
    readonly metadata: EngineAcceptanceMetadata;

    /**
     * Generated input composition.
     */
    readonly generation: EngineAcceptanceGenerationSummary;

    /**
     * Aggregate verdict counts.
     */
    readonly summary: EngineAcceptanceSummary;

    /**
     * Stable-sorted rows, one per differing verdict.
     */
    readonly rows: readonly EngineAcceptanceDriftRow[];
}

/**
 * Report and process status returned by the injected command.
 */
export interface EngineAcceptanceRunResult {
    /**
     * Process exit code. Report rows do not change this value.
     */
    readonly exitCode: number;

    /**
     * Generated report.
     */
    readonly report: EngineAcceptanceReport;
}
