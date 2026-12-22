export interface SourceDescriptor {
    /** Short source identifier. */
    id: string;
    /** Source dialect. */
    dialect: 'adg' | 'ubo' | 'abp';
    /** Heading anchor convention. */
    anchorStyle: string;
    /** Canonical page URL. */
    url?: string;
    /** Pinned revision. */
    revision?: string;
    /** Source licence or excerpt approval. */
    licence?: string;
    /** Additional reviewed documentation-error records. */
    manualExamples?: Array<Record<string, unknown>>;
}

export interface ExtractedExample {
    /** Text-hash identifier. */
    id: string;
    /** Short source identifier. */
    source: string;
    /** Exact candidate text. */
    text: string;
    /** Heading anchor. */
    anchor: string;
    /** Heading title. */
    section: string;
    /** One-based source line used only during extraction. */
    line: number;
    /** Candidate location kind. */
    kind: string;
    /** Initial reviewed role candidate. */
    role: string;
}

export interface Heading {
    /** Markdown heading level. */
    level: number;
    /** Heading title. */
    title: string;
    /** Unique heading anchor. */
    anchor: string;
}

export interface ExtractionResult {
    /** Unique extracted examples. */
    examples: ExtractedExample[];
    /** All Markdown headings. */
    headings: Heading[];
    /** One-based lines where an open fence desynchronizes. */
    desyncs: number[];
}

export interface ReviewedExample extends ExtractedExample {
    /** Reviewed expectation. */
    expect: {
        /** Expected parse result. */
        parse: 'ok' | 'error';
        /** Expected node type. */
        type?: string;
        /** Expected round-trip mode. */
        roundTrip?: 'exact' | 'whitespace' | 'normalized' | 'none';
        /** Required generated output for a non-exact round trip. */
        roundTripOutput?: string;
        /** Expected source-product validator verdict. */
        validator?: 'ok' | 'error';
    };
    /** Review state. */
    review: 'reviewed';
    /** Review reason. */
    reason: string;
    /** Fixing issue for a current AGTree defect. */
    known?: 'AG-63802';
    /** Whether this is a manual documentation-error record. */
    manual?: true;
}

export interface DocExamplesFixture {
    /** Fixture format. */
    format: 'agtree-doc-examples/1';
    /** Source metadata indexed by short name. */
    sources: Record<string, {
        /** Canonical page URL. */
        url: string;
        /** Pinned revision. */
        revision: string;
        /** Source dialect. */
        dialect: 'adg' | 'ubo' | 'abp';
        /** Source licence or excerpt approval. */
        licence: string;
    }>;
    /** Reviewed examples. */
    examples: ReviewedExample[];
}

export interface DriftDiff {
    /** Number of exact text matches. */
    unchanged: number;
    /** Exact text matches under new anchors. */
    moved: Array<{ text: string; from: string; to: string }>;
    /** Similar text replacements under one anchor. */
    changed: Array<{
        /** Shared anchor. */
        anchor: string;
        /** Earlier text. */
        from: string;
        /** Later text. */
        to: string;
        /** Levenshtein similarity. */
        similarity: number;
        /** Earlier text-hash identifier. */
        fromId: string;
        /** Later text-hash identifier. */
        toId: string;
    }>;
    /** New examples which need review. */
    added: ExtractedExample[];
    /** Removed examples. */
    removed: ExtractedExample[];
}

export function slug(text: string): string;
export function headingAnchor(raw: string, style: string): { title: string; anchor: string };
export function looksLikeRule(text: string): boolean;
export function guessRole(text: string, kind: string): 'rule' | 'template' | 'non-rule';
export function extractExamples(markdown: string, source: SourceDescriptor): ExtractionResult;
export function isScriptletSignature(text: string): boolean;
export function documentedNodeType(text: string): string;
export function buildDocExamplesFixture(
    inputs: Array<{ source: SourceDescriptor; markdown: string }>,
): DocExamplesFixture;
export function similarity(left: string, right: string): number;
export function diffExamples(
    before: Array<Partial<ReviewedExample> & Pick<ReviewedExample, 'id' | 'text' | 'anchor'>>,
    after: Array<Partial<ReviewedExample> & Pick<ReviewedExample, 'id' | 'text' | 'anchor'>>,
    options?: { pairThreshold?: number },
): DriftDiff;
