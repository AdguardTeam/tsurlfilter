/**
 * @file Types of the syntax traceability matrix and its curated input data.
 */

import type { Case, CaseOptions, ValidationExpectation } from '../test/cases/_schema';
import type { KnownIssue } from '../test/known-issues';

import type { DocDialect, SourceRegistryEntry } from './doc-example-types';

/**
 * State of a documented construct in AGTree.
 */
export enum Disposition {
    SupportedAndTested = 'supported-and-tested',
    SupportedMissingTest = 'supported-missing-test',
    SupportedDefective = 'supported-defective',
    IntentionallyUnsupported = 'intentionally-unsupported',
    OutsideResponsibility = 'outside-agtree-responsibility',
    Ambiguous = 'ambiguous-needs-investigation',
}

/**
 * Part of the product stack which owns a construct.
 */
export type Responsibility = 'syntax' | 'semantic' | 'runtime';

/**
 * Rule-level semantic expectation.
 */
export type RuleValidation = ValidationExpectation;

/**
 * Case fields which a case can take from another curated file.
 */
export type CaseOverride = Partial<Pick<
Case,
'loc' | 'roundTrip' | 'roundTripOutput' | 'known' | 'factsKnown' | 'roundTripKnown' | 'validation' | 'conversion'
>>;

/**
 * Reviewed edge case linked to its matrix rows through `spec`.
 */
export type EdgeCase = Case;

/**
 * Hand-curated construct row. The short keys keep the table readable.
 */
export interface Construct {
    id: string;
    /**
     * Category.
     */
    cat: string;
    name: string;
    /**
     * Source headings in `DOC#anchor` form.
     */
    src: string[];
    /**
     * Space-separated dialects.
     */
    d: string;
    /**
     * Responsibility.
     */
    resp: Responsibility | Responsibility[];
    /**
     * Inputs which must parse.
     */
    ex?: string[];
    /**
     * Inputs which must be rejected.
     */
    rej?: string[];
    /**
     * Expected node type of `ex`.
     */
    type?: string | null;
    /**
     * Expected tokenizer behavior.
     */
    tok?: string | null;
    /**
     * Expected structural behavior.
     */
    struct?: string | null;
    /**
     * Expected AST.
     */
    ast?: string | null;
    /**
     * Expected validation behavior.
     */
    val?: string | null;
    /**
     * Intentional limitation.
     */
    limit?: string;
    /**
     * Difference between the dialects.
     */
    diff?: string;
    /**
     * Disposition, when it differs from the derived one.
     */
    disp?: `${Disposition}`;
    /**
     * Known gap. A row with a gap is defective unless `disp` says otherwise.
     */
    gap?: string;
    /**
     * Documented behavior without a test. Required for `supported-missing-test`.
     */
    missing?: string;
    note?: string;
}

/**
 * Kind of a row generated from a documented name.
 */
export enum GeneratedKind {
    Modifier = 'modifier',
    CosmeticModifier = 'cosmetic-modifier',
    PseudoClass = 'pseudo-class',
    Scriptlet = 'scriptlet',
    Redirect = 'redirect',
}

/**
 * Row generated from a documented name.
 */
export interface GeneratedRow {
    id: string;
    kind: GeneratedKind;
    name: string;
    dialect: `${DocDialect}`;
    src: string[];
    status?: string | null;
    aliases?: string[];
    trusted?: boolean;
}

/**
 * Documented alias of a name.
 */
export interface Alias {
    from: string;
    to: string;
    source: string;
}

/**
 * Reference from a matrix row to a documentation heading.
 */
export interface SourceReference {
    doc: string;
    url: string;
    section: string;
    revision: string;
    anchorFound: true;
}

/**
 * Expected behavior of a construct, by layer.
 */
export interface LayerExpectations {
    tokenizer: string | null;
    structure: string | null;
    ast: string | null;
    validation: string | null;
    nodeType: string | null;
}

/**
 * Matrix row before its sources, examples, and tests are linked.
 */
export interface RowBase {
    id: string;
    category: string;
    construct: string;
    dialects: string[];
    responsibility: Responsibility[];
    expected: LayerExpectations;
    missingCoverage: string | null;
    intentionalLimitation: string | null;
    dialectDifferences: string | null;
    gap: KnownIssue | null;
    disposition: Disposition;
    notes: string | null;
    /**
     * Text for the release notes. Set for defective rows.
     */
    releaseNote?: string;
}

/**
 * Complete matrix row.
 */
export interface MatrixRow extends RowBase {
    sources: SourceReference[];
    examples: {
        input: string[];
        mustReject: string[];
        fixtureIds: string[];
    };
    tests: string[];
}

/**
 * Known error in the upstream documentation.
 */
export interface DocumentationError {
    id: string;
    source: string;
    summary: string;
    reportDraft: string;
    reportUrl: string | null;
    filingStatus: 'owner-pending';
}

/**
 * Committed syntax traceability matrix.
 */
export interface SyntaxMatrix {
    format: 'agtree-syntax-traceability/1';
    sources: SourceRegistryEntry[];
    dispositionDefinitions: Record<Disposition, string>;
    responsibilitySplit: Record<Responsibility, string[]>;
    aliases: Record<string, Alias[]>;
    ignoredHeadings: Record<string, { anchor: string; reason: string }[]>;
    rows: MatrixRow[];
    documentationErrors: DocumentationError[];
}

/**
 * Curated input used for a construct row instead of its first example.
 */
export interface CuratedCaseOverride {
    input: string;
    type?: string;
    options?: CaseOptions;
    modifiers?: string[];
    args?: string[];
    exception?: boolean;
    /**
     * Generated text, if it differs from the input.
     */
    roundTripOutput?: string;
    error?: true;
    /**
     * Error code. Defaults to `AdblockSyntaxError`.
     */
    code?: string;
    /**
     * Text at which the error is expected. Defaults to the first character.
     */
    at?: string;
}
