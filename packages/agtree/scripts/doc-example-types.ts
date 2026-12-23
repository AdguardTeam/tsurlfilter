/**
 * @file Types shared by the documentation extractor, the matrix builder, and their tests.
 */

import type { KnownIssue } from '../test/known-issues';

/**
 * Dialect of a documentation source.
 */
export enum DocDialect {
    AdGuard = 'adg',
    Ubo = 'ubo',
    Abp = 'abp',
}

/**
 * Meaning of an extracted text.
 */
export enum ExampleRole {
    Rule = 'rule',
    Template = 'template',
    NonRule = 'non-rule',
    InvalidSyntax = 'invalid-syntax',
    InvalidSemantic = 'invalid-semantic',
    DocError = 'doc-error',
}

/**
 * Review state of an extracted text.
 */
export enum ReviewState {
    Reviewed = 'reviewed',
    Unreviewed = 'unreviewed',
}

/**
 * Separate checks that run for one example.
 */
export enum ExampleCheck {
    Parse = 'parse',
    Type = 'type',
    RoundTrip = 'roundTrip',
    Validator = 'validator',
}

/**
 * Expected parse result.
 */
export enum ParseVerdict {
    Ok = 'ok',
    Error = 'error',
}

/**
 * Expected validator result.
 */
export enum ValidatorVerdict {
    Ok = 'ok',
    Warning = 'warning',
    Error = 'error',
}

/**
 * Permitted difference between a rule and its generated text.
 */
export enum RoundTripMode {
    Exact = 'exact',
    Whitespace = 'whitespace',
    Normalized = 'normalized',
    None = 'none',
}

/**
 * Heading anchor convention of a source.
 */
export enum AnchorStyle {
    Explicit = 'explicit',
    ExplicitOrDocusaurus = 'explicit-or-docusaurus',
    GitHub = 'github',
}

/**
 * Issues behind the checks which currently fail, by check.
 */
export type KnownChecks = Partial<Record<ExampleCheck, KnownIssue>>;

/**
 * Expected behavior of one example.
 */
export interface ExampleExpectation {
    parse: ParseVerdict;
    type?: string;
    roundTrip?: RoundTripMode;
    roundTripOutput?: string;
    validator?: ValidatorVerdict;
}

/**
 * Example which the documentation mentions outside a rule text.
 */
export interface ManualExample {
    text: string;
    anchor: string;
    role: ExampleRole;
    expect: ExampleExpectation;
    reason: string;
}

/**
 * Inspected place where an upstream code fence is not closed.
 */
export interface AcceptedDesync {
    anchor: string;
    text: string;
}

/**
 * Documentation source and its extraction settings.
 */
export interface SourceDescriptor {
    id: string;
    dialect: DocDialect;
    anchorStyle: AnchorStyle;
    url?: string;
    revision?: string;
    licence?: string;
    manualExamples?: ManualExample[];
    acceptedDesyncs?: AcceptedDesync[];
}

/**
 * Documentation source which can be fetched.
 */
export interface RemoteSource extends SourceDescriptor {
    url: string;
    revision: string;
    licence: string;
    pinnedRawUrl: string;
    latestRawUrl: string;
    format?: 'html';
    gitRepository?: string;
    gitRevision?: string;
    gitPath?: string;
}

/**
 * Markdown heading.
 */
export interface Heading {
    level: number;
    title: string;
    anchor: string;
}

/**
 * Text extracted from a source, before review data is applied.
 */
export interface ExtractedExample {
    id: string;
    source: string;
    text: string;
    anchor: string;
    section: string;
    line: number;
    kind: string;
    role: ExampleRole;
}

/**
 * Place where an open code fence had to be closed by the extractor.
 */
export interface Desync extends AcceptedDesync {
    line: number;
}

/**
 * Everything extracted from one source.
 */
export interface ExtractionResult {
    examples: ExtractedExample[];
    headings: Heading[];
    desyncs: Desync[];
}

/**
 * Example stored in the committed fixture.
 */
export interface FixtureExample {
    id: string;
    source: string;
    anchor: string;
    text: string;
    role: ExampleRole;
    expect: ExampleExpectation;
    review: ReviewState;
    reason: string;
    known?: KnownChecks;
    manual?: true;
}

/**
 * Committed documentation example fixture.
 */
export interface DocExamplesFixture {
    format: 'agtree-doc-examples/1';
    sources: Record<string, {
        url: string;
        revision: string;
        dialect: DocDialect;
        licence: string;
    }>;
    examples: FixtureExample[];
}

/**
 * Role accepted during review, by source id and text hash.
 */
export type ReviewedRoles = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * Loaded source text with its extracted headings.
 */
export interface SourceDocument {
    source: RemoteSource;
    markdown: string;
    normalizedTextSha256: string;
    headings: Heading[];
    desyncs: Desync[];
}

/**
 * Serialized source pin.
 */
export interface SourceRegistryEntry {
    id: string;
    url: string;
    revision: string;
    dialect: DocDialect;
    licence: string;
    pinnedRawUrl: string;
    latestRawUrl: string;
    normalizedTextSha256: string;
    headings: Heading[];
}

/**
 * Fields needed to compare two example sets.
 */
export type ComparableExample = Pick<FixtureExample, 'id' | 'text' | 'anchor' | 'manual'>;

/**
 * Difference between two example sets.
 */
export interface DriftDiff {
    unchanged: number;
    moved: { text: string; from: string; to: string }[];
    changed: {
        anchor: string;
        from: string;
        to: string;
        similarity: number;
        fromId: string;
        toId: string;
    }[];
    added: ComparableExample[];
    removed: ComparableExample[];
}
