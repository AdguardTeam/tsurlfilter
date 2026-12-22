import { createHash } from 'node:crypto';

import {
    DEPRECATED_MODIFIER_EXAMPLES,
    DOC_ERROR_EXPECTATIONS,
    DOCUMENTATION_ROLE_REVIEW,
    DOCUMENTED_ROUND_TRIP,
    knownChecksFor,
    THIRD_PARTY_EXCLUDED_EXAMPLES,
} from './doc-example-review';
import reviewedRolesJson from './doc-example-reviewed-roles.json';
import {
    AnchorStyle,
    type ComparableExample,
    type Desync,
    type DocExamplesFixture,
    type DriftDiff,
    type ExampleExpectation,
    ExampleRole,
    type ExtractedExample,
    type ExtractionResult,
    type FixtureExample,
    type Heading,
    ParseVerdict,
    type ReviewedRoles,
    ReviewState,
    RoundTripMode,
    type SourceDescriptor,
    ValidatorVerdict,
} from './doc-example-types';

const RULE_LANGUAGES = new Set(['adblock', 'adb', '', 'text', 'txt']);

/**
 * Headings which belong to the construct of their parent section.
 */
// eslint-disable-next-line max-len
export const GENERIC_HEADING = /^(syntax|examples?(\s+\d+[a-z]?)?|parameters|usage|notes?|related .*|also see.*|restrictions|tokens)$/i;

/**
 * Compares two strings by code unit, so the order does not depend on the locale.
 *
 * @param left First string.
 * @param right Second string.
 *
 * @returns Sort order.
 */
export function compareCodeUnits(left: string, right: string): number {
    if (left === right) {
        return 0;
    }
    return left < right ? -1 : 1;
}

/**
 * Builds the stable identifier of an example from its source and text.
 *
 * @param source Source identifier.
 * @param text Example text.
 *
 * @returns Example identifier.
 */
export function exampleId(source: string, text: string): string {
    return `${source}:${createHash('sha1').update(text).digest('hex').slice(0, 10)}`;
}

/**
 * Returns a stable heading slug for the supported Markdown styles.
 *
 * @param text Heading text.
 *
 * @returns Heading slug.
 */
export function slug(text: string): string {
    return text
        .trim()
        .toLowerCase()
        .replace(/<[^>]+>/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/(^|\s)[_*~]+|[_*~]+(?=\s|$)/g, '$1')
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-');
}

/**
 * Splits a Markdown heading into its title and explicit or generated anchor.
 *
 * @param raw Heading text without the leading hashes.
 * @param style Source anchor style.
 *
 * @returns Heading data.
 */
export function headingAnchor(raw: string, style: AnchorStyle): { title: string; anchor: string } {
    const explicit = /\s*\{#([^}]+)\}\s*$/.exec(raw) ?? /<a id="([^"]+)"><\/a>/.exec(raw);
    const title = raw
        .replace(/\s*\{#[^}]+\}\s*$/, '')
        .replace(/<a id="[^"]+"><\/a>/, '')
        .replace(/⚡️/g, '')
        .replace(/[*`]/g, '')
        .trim();
    if (explicit) {
        return { title, anchor: explicit[1] };
    }
    if (style === AnchorStyle.Explicit) {
        return { title, anchor: title.replace(/\s+/g, '-') };
    }
    return { title, anchor: slug(title) };
}

/**
 * Tests whether an inline code span contains a complete rule candidate.
 *
 * @param text Inline code text.
 *
 * @returns Whether to extract the span.
 */
export function looksLikeRule(text: string): boolean {
    if (text.length < 3) {
        return false;
    }
    if (/^(\|\||@@|\|https?:|!#|!\+|\[\$)/.test(text)) {
        return true;
    }
    if (/(##|#@#|#\?#|#@\?#|#\$#|#@\$#|#\$\?#|#@\$\?#|#%#|#@%#|\$\$|\$@\$)/.test(text)) {
        return true;
    }
    if (/^[^\s`]*\$~?[a-z_0-9][a-z_0-9-]*(=|,|$)/i.test(text) && !/^\$[a-z]+\$$/i.test(text)) {
        return true;
    }
    return /^\/.+\/(\$.+)?$/.test(text) && text.length > 4;
}

/**
 * Marker which appears only in a rule.
 */
const RULE_MARKER = /(##|#@|#\?#|#\$\?#|#\$#|#%#|\$\$|\|\||@@|\$[a-z~_-]+[=,]|^!|^\[|\+js\()/;

/**
 * Bracketed placeholder of a syntax template.
 */
const PLACEHOLDER = new RegExp(
    '\\[[a-z_ ,]*(selector|domains?|modifiers?|arg|name|search|value|hostname\\(s\\)|expression|condition)'
    + '[a-z_ ,]*\\]',
    'i',
);

/**
 * Assigns a role from rule shape before curated review overrides.
 *
 * @param text Candidate text.
 * @param kind Candidate location kind.
 *
 * @returns Initial role.
 */
export function guessRole(
    text: string,
    kind: string,
): ExampleRole.Rule | ExampleRole.Template | ExampleRole.NonRule {
    if (/^\d+\.\s+[A-Za-z]/.test(text) || /^(?:\*\s*){3,}$/.test(text)) {
        return ExampleRole.NonRule;
    }
    if (/^[a-z][a-z-]*(?:\s+[a-z][a-z-]*)+$/i.test(text)
        && !RULE_MARKER.test(text)) {
        return ExampleRole.NonRule;
    }
    if (text.split(/\s+/).length >= 6 && !RULE_MARKER.test(text)) {
        return ExampleRole.NonRule;
    }
    if (/^<\/?[a-z!]/i.test(text) || /^[A-Z][a-z]+(\s[a-z]+){3,}[.:]?$/.test(text)) {
        return ExampleRole.NonRule;
    }
    if (/^#EXT|^#UPLYNK|^[\w.-]+\.ts$/.test(text)) {
        return ExampleRole.NonRule;
    }
    if (/^https?:\/\//.test(text) && kind.startsWith('fence') && !/[$^*|]/.test(text)) {
        return ExampleRole.NonRule;
    }
    if (PLACEHOLDER.test(text)
        || /<[a-z_-]+>/i.test(text)
        || /\.\.\.|…/.test(text)
        || /\[\s*,/.test(text)
        || /^(rule|pattern|selector|modifiers|domains|domain_list|separator) =/.test(text)) {
        return ExampleRole.Template;
    }
    return ExampleRole.Rule;
}

/**
 * Returns the width of the leading whitespace.
 *
 * @param line Source line.
 *
 * @returns Number of leading whitespace characters.
 */
function indentation(line: string): number {
    return line.length - line.trimStart().length;
}

/**
 * Extracts concrete rule candidates and headings from one Markdown document.
 *
 * @param markdown Source Markdown.
 * @param source Source descriptor.
 *
 * @returns Extraction result.
 */
export function extractExamples(markdown: string, source: SourceDescriptor): ExtractionResult {
    const lines = markdown.replace(/\r/g, '').split('\n');
    const raw: Omit<ExtractedExample, 'id' | 'source' | 'role'>[] = [];
    const headings: Heading[] = [];
    const desyncs: Desync[] = [];
    const usedAnchors = new Map<string, number>();
    let inFence = false;
    let fenceLang = '';
    let fenceMarker = '';
    let fenceIndent = 0;
    let fenceIsHtml = false;
    let section = '';
    let anchor = '';
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        const fence = /^\s*(?:[-*]\s+)?(```+|~~~+)\s*([A-Za-z0-9_-]*)\s*$/.exec(line);
        // A closing fence has no info string and is at least as long as the opening fence.
        const closesFence = inFence && fence !== null && fence[2] === ''
            && fence[1][0] === fenceMarker[0] && fence[1].length >= fenceMarker.length;
        const trimmed = line.trim();
        const outdentedProse = fenceIndent > 0
            && trimmed !== ''
            && indentation(line) < fenceIndent
            && guessRole(trimmed, 'fence:adblock') === ExampleRole.NonRule
            && !looksLikeRule(trimmed);
        if (inFence && !fence && (outdentedProse || /^#{1,6}\s+\S/.test(line) || /^:::/.test(line.trim()))) {
            inFence = false;
            desyncs.push({ line: index + 1, anchor, text: trimmed });
        }
        if (closesFence) {
            inFence = false;
            continue;
        }
        if (fence && !inFence) {
            inFence = true;
            const [, marker, language] = fence;
            fenceLang = language.toLowerCase();
            fenceMarker = marker;
            fenceIndent = indentation(line);
            fenceIsHtml = /^\s*</.test(lines[index + 1] ?? '');
            continue;
        }
        if (inFence) {
            if (!RULE_LANGUAGES.has(fenceLang) || fenceIsHtml) {
                continue;
            }
            const text = line.trim();
            // A fence line here belongs to a nested block, so it is not a rule.
            if (fence || text === '' || text === '...' || text === '…') {
                continue;
            }
            const kind = `fence:${fenceLang || 'none'}`;
            const spans = [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1].trim());
            if (spans.length > 0 && /^([-*]\s+)?`/.test(text)) {
                for (const span of spans) {
                    raw.push({
                        text: span, anchor, section, line: index + 1, kind: 'list',
                    });
                }
                continue;
            }
            raw.push({
                text, anchor, section, line: index + 1, kind,
            });
            continue;
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line);
        if (heading && /^[_*]+[^_*]+[_*]+$/.test(heading[2].trim())) {
            continue;
        }
        if (heading) {
            const parsed = headingAnchor(heading[2], source.anchorStyle);
            const seen = usedAnchors.get(parsed.anchor) ?? 0;
            usedAnchors.set(parsed.anchor, seen + 1);
            const uniqueAnchor = seen === 0 ? parsed.anchor : `${parsed.anchor}-${seen}`;
            headings.push({ level: heading[1].length, title: parsed.title, anchor: uniqueAnchor });
            const generic = heading[1].length >= 3 && GENERIC_HEADING.test(parsed.title.replace(/:/g, '').trim());
            const previousLine = lines[index - 1] ?? '';
            const continuesRun = /^#{1,6}\s/.test(previousLine)
                && /^#*/.exec(previousLine)![0].length === heading[1].length;
            if (!generic && !continuesRun) {
                section = parsed.title;
                anchor = uniqueAnchor;
            }
            continue;
        }
        const inline = /(``+|`)((?:(?!\1).)+)\1/g;
        for (const match of line.matchAll(inline)) {
            const text = match[2].trim();
            if (looksLikeRule(text)) {
                raw.push({
                    text, anchor, section, line: index + 1, kind: 'inline',
                });
            }
        }
    }
    const byText = new Map<string, ExtractedExample>();
    for (const candidate of raw) {
        if (byText.has(candidate.text)) {
            continue;
        }
        byText.set(candidate.text, {
            id: exampleId(source.id, candidate.text),
            source: source.id,
            text: candidate.text,
            anchor: candidate.anchor,
            section: candidate.section,
            line: candidate.line,
            kind: candidate.kind,
            role: guessRole(candidate.text, candidate.kind),
        });
    }
    return { examples: [...byText.values()], headings, desyncs };
}

/**
 * Detects an AdGuard scriptlet signature with unquoted argument placeholders.
 *
 * @param text Candidate text.
 *
 * @returns Whether the candidate is a template.
 */
export function isScriptletSignature(text: string): boolean {
    const match = /#@?%#\/\/scriptlet\((.*)\)$/.exec(text);
    if (!match) {
        return false;
    }
    const withoutStrings = match[1].replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''");
    return /(^|,)\s*[A-Za-z_][A-Za-z0-9_]*\s*(?=,|$)/.test(withoutStrings);
}

/**
 * Derives the documented node type from rule structure.
 *
 * @param text Rule text.
 *
 * @returns Documented node type.
 */
export function documentedNodeType(text: string): string {
    if (/^!\+/.test(text)) {
        return 'HintCommentRule';
    }
    if (/^!#\s*(if|else|endif|include|safari_cb_affinity)(?:\s|\(|$)/.test(text) && !/^!#\s+/.test(text)) {
        return 'PreProcessorCommentRule';
    }
    if (/^!#/.test(text)) {
        return 'CommentRule';
    }
    if (/^!\s*(Title|Homepage|Expires|Version|Redirect|Diff-Path|Diff-Expires)\s*:/.test(text)) {
        return 'MetadataCommentRule';
    }
    if (/^!/.test(text) || /^(?:#EXT|#UPLYNK)/.test(text)) {
        return 'CommentRule';
    }
    if (/^(?:#@?#|#@?(?:\?|\$|%)(?:\?)?#)$/.test(text)) {
        return 'CommentRule';
    }
    if (/^\[[^\]]+\]$/.test(text) && /(Adblock|AdGuard|uBlock)/.test(text)) {
        return 'AgentCommentRule';
    }
    if (text.includes('#%#//scriptlet') || text.includes('#@%#//scriptlet') || /#@?#\+js\(/.test(text)) {
        return 'ScriptletInjectionRule';
    }
    if (/#@?%#/.test(text)) {
        return 'JsInjectionRule';
    }
    if (/#@?\$#/.test(text)) {
        const body = text.split(/#@?\$#/).at(-1) ?? '';
        return /\{[\s\S]*\}\s*$/.test(body) ? 'CssInjectionRule' : 'ScriptletInjectionRule';
    }
    if (/#@?\$\?#/.test(text)) {
        return 'CssInjectionRule';
    }
    if (text.includes('$$') || text.includes('$@$') || /#@?#\^/.test(text)) {
        return 'HtmlFilteringRule';
    }
    if (/#@?\?#/.test(text) || /#@?#/.test(text)) {
        return /:style\(|:remove\(\)|\{[\s\S]*\}\s*$/.test(text) ? 'CssInjectionRule' : 'ElementHidingRule';
    }
    return 'NetworkRule';
}

/**
 * Returns the desynchronized fences which nobody has inspected.
 *
 * @param source Source descriptor.
 * @param desyncs Desynchronized fences of the source.
 *
 * @returns Unexpected desynchronizations.
 */
export function unexpectedDesyncs(source: SourceDescriptor, desyncs: readonly Desync[]): Desync[] {
    return desyncs.filter((desync) => !(source.acceptedDesyncs ?? []).some((accepted) => (
        accepted.anchor === desync.anchor && accepted.text === desync.text
    )));
}

/**
 * Throws if a source has a desynchronized fence which nobody has inspected.
 *
 * @param source Source descriptor.
 * @param desyncs Desynchronized fences of the source.
 *
 * @throws If at least one desynchronization is unexpected.
 */
export function assertInspectedDesyncs(source: SourceDescriptor, desyncs: readonly Desync[]): void {
    const unexpected = unexpectedDesyncs(source, desyncs);
    if (unexpected.length > 0) {
        const places = unexpected.map(({ line, anchor, text }) => `line ${line} (#${anchor}): ${text}`);
        throw new Error(`${source.id}: desynchronized fences at ${places.join('; ')}`);
    }
}

/**
 * Role and reason assigned to a candidate.
 */
interface Classification {
    role: ExampleRole;
    reason: string;
    validator?: false;
}

/**
 * Classifies a candidate by its curated entry or, if it has none, by its shape.
 *
 * @param candidate Extracted candidate.
 *
 * @returns Role and reason.
 */
function classify(candidate: ExtractedExample): Classification {
    const curated = DOCUMENTATION_ROLE_REVIEW[`${candidate.source}:${candidate.text}`]
        ?? DOCUMENTATION_ROLE_REVIEW[candidate.text];
    if (curated) {
        return curated;
    }
    if (isScriptletSignature(candidate.text)) {
        return {
            role: ExampleRole.Template,
            reason: 'The signature contains unquoted argument placeholders.',
        };
    }
    const role = /^\$~?[a-z0-9_-]+$/i.test(candidate.text) ? ExampleRole.NonRule : candidate.role;
    if (role === ExampleRole.Rule) {
        return { role, reason: `Concrete ${candidate.section || 'documented syntax'} example.` };
    }
    if (role === ExampleRole.Template) {
        return { role, reason: 'Grammar template with placeholders.' };
    }
    return { role, reason: 'Name, value, URL, or fragment rather than a complete rule.' };
}

/**
 * Derives the expected behavior of a candidate from its role.
 *
 * @param text Example text.
 * @param classification Role of the example.
 *
 * @returns Expected behavior.
 */
function expectationFor(text: string, classification: Classification): ExampleExpectation {
    const { role } = classification;
    if (role === ExampleRole.InvalidSyntax) {
        return { parse: ParseVerdict.Error };
    }
    if (DOC_ERROR_EXPECTATIONS[text]) {
        return { ...DOC_ERROR_EXPECTATIONS[text] };
    }
    const type = documentedNodeType(text);
    const expectation: ExampleExpectation = { parse: ParseVerdict.Ok, type };
    if (role === ExampleRole.Rule) {
        expectation.roundTrip = RoundTripMode.Exact;
        if ((type === 'NetworkRule' || type === 'ScriptletInjectionRule') && classification.validator !== false) {
            expectation.validator = DEPRECATED_MODIFIER_EXAMPLES.has(text)
                ? ValidatorVerdict.Warning
                : ValidatorVerdict.Ok;
        }
    } else if (role === ExampleRole.InvalidSemantic) {
        expectation.validator = ValidatorVerdict.Error;
    }
    const roundTrip = DOCUMENTED_ROUND_TRIP[text];
    if (roundTrip) {
        expectation.roundTrip = roundTrip.mode;
        expectation.roundTripOutput = roundTrip.output;
    }
    return expectation;
}

/**
 * Builds a deterministic fixture from extracted source text.
 *
 * An example is reviewed only if the review list contains its identifier with
 * the same role. New examples, and examples whose role changes, need a review.
 *
 * @param inputs Source texts and descriptors.
 * @param reviewedRoles Accepted roles by source id and text hash.
 *
 * @returns Documentation example fixture.
 */
export function buildDocExamplesFixture(
    inputs: readonly { source: SourceDescriptor; markdown: string }[],
    reviewedRoles: ReviewedRoles = reviewedRolesJson,
): DocExamplesFixture {
    const examples: FixtureExample[] = [];
    const sources: DocExamplesFixture['sources'] = {};
    const add = (example: Omit<FixtureExample, 'review'>): void => {
        const [source, hash] = example.id.split(':');
        const { known, manual, ...fields } = example;
        examples.push({
            ...fields,
            review: reviewedRoles[source]?.[hash] === example.role ? ReviewState.Reviewed : ReviewState.Unreviewed,
            ...(known ? { known } : {}),
            ...(manual ? { manual } : {}),
        });
    };
    for (const { source, markdown } of inputs) {
        const extracted = extractExamples(markdown, source);
        assertInspectedDesyncs(source, extracted.desyncs);
        sources[source.id] = {
            url: source.url ?? 'https://example.com',
            revision: source.revision ?? 'test revision',
            dialect: source.dialect,
            licence: source.licence ?? 'test licence',
        };
        for (const candidate of extracted.examples) {
            if (!THIRD_PARTY_EXCLUDED_EXAMPLES.has(candidate.id)) {
                const classification = classify(candidate);
                add({
                    id: candidate.id,
                    source: candidate.source,
                    anchor: candidate.anchor,
                    text: candidate.text,
                    role: classification.role,
                    expect: expectationFor(candidate.text, classification),
                    reason: classification.reason,
                    known: knownChecksFor(source.id, candidate.text),
                });
            }
        }
        for (const manual of source.manualExamples ?? []) {
            add({
                id: exampleId(source.id, manual.text),
                source: source.id,
                ...manual,
                manual: true,
            });
        }
    }
    examples.sort((left, right) => (
        compareCodeUnits(left.source, right.source) || compareCodeUnits(left.id, right.id)
    ));
    return { format: 'agtree-doc-examples/1', sources, examples };
}

/**
 * Calculates normalized Levenshtein similarity.
 *
 * @param left First string.
 * @param right Second string.
 *
 * @returns Similarity in the range from zero to one.
 */
export function similarity(left: string, right: string): number {
    if (left === right) {
        return 1;
    }
    if (Math.max(left.length, right.length) === 0) {
        return 1;
    }
    if (Math.max(left.length, right.length) > 4096) {
        return 0;
    }
    let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
        const current = [leftIndex];
        for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
            current[rightIndex] = Math.min(
                previous[rightIndex] + 1,
                current[rightIndex - 1] + 1,
                previous[rightIndex - 1] + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
            );
        }
        previous = current;
    }
    return 1 - previous[right.length] / Math.max(left.length, right.length);
}

/**
 * Compares two documentation example sets by exact text and nearby edits.
 *
 * @param before Earlier examples.
 * @param after Later examples.
 * @param options Comparison options.
 * @param options.pairThreshold Minimum similarity of a changed pair.
 *
 * @returns Diff.
 */
export function diffExamples(
    before: readonly ComparableExample[],
    after: readonly ComparableExample[],
    options: { pairThreshold?: number } = {},
): DriftDiff {
    const threshold = options.pairThreshold ?? 0.6;
    const earlier = new Map(before.filter((example) => !example.manual).map((example) => [example.text, example]));
    const later = new Map(after.filter((example) => !example.manual).map((example) => [example.text, example]));
    let unchanged = 0;
    const moved: DriftDiff['moved'] = [];
    for (const [text, example] of earlier) {
        const current = later.get(text);
        if (!current) {
            continue;
        }
        unchanged += 1;
        if (current.anchor !== example.anchor) {
            moved.push({ text, from: example.anchor, to: current.anchor });
        }
    }
    let removed = [...earlier.values()].filter((example) => !later.has(example.text));
    let added = [...later.values()].filter((example) => !earlier.has(example.text));
    const changed: DriftDiff['changed'] = [];
    const usedAdded = new Set<ComparableExample>();
    for (const oldExample of removed) {
        let best: ComparableExample | null = null;
        let bestScore = threshold;
        for (const candidate of added) {
            if (usedAdded.has(candidate) || candidate.anchor !== oldExample.anchor) {
                continue;
            }
            const score = similarity(oldExample.text, candidate.text);
            if (score >= bestScore) {
                best = candidate;
                bestScore = score;
            }
        }
        if (best) {
            usedAdded.add(best);
            changed.push({
                anchor: oldExample.anchor,
                from: oldExample.text,
                to: best.text,
                similarity: Number(bestScore.toFixed(4)),
                fromId: oldExample.id,
                toId: best.id,
            });
        }
    }
    const changedFrom = new Set(changed.map((change) => change.from));
    removed = removed.filter((example) => !changedFrom.has(example.text));
    added = added.filter((example) => !usedAdded.has(example));
    return {
        unchanged, moved, changed, added, removed,
    };
}
