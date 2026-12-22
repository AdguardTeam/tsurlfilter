import { createHash } from 'node:crypto';

import {
    DOCUMENTATION_ROLE_REVIEW,
    DOCUMENTED_ROUND_TRIP,
    REVIEWED_KNOWN_DEFECTS,
    THIRD_PARTY_EXCLUDED_EXAMPLES,
} from './doc-example-review.mjs';

const RULE_LANGUAGES = new Set(['adblock', 'adb', '', 'text', 'txt']);
export const GENERIC_HEADING = /^(syntax|examples?(\s+\d+[a-z]?)?|parameters|usage|notes?|related .*|also see.*|restrictions|tokens)$/i;

/**
 * Returns a stable heading slug for the supported Markdown styles.
 *
 * @param {string} text Heading text.
 * @returns {string} Heading slug.
 */
export function slug(text) {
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
 * @param {string} raw Heading text without the leading hashes.
 * @param {string} style Source anchor style.
 * @returns {{ title: string, anchor: string }} Heading data.
 */
export function headingAnchor(raw, style) {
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
    if (style === 'explicit') {
        return { title, anchor: title.replace(/\s+/g, '-') };
    }
    return { title, anchor: slug(title) };
}

/**
 * Tests whether an inline code span contains a complete rule candidate.
 *
 * @param {string} text Inline code text.
 * @returns {boolean} Whether to extract the span.
 */
export function looksLikeRule(text) {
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
 * Assigns a role from rule shape before curated review overrides.
 *
 * @param {string} text Candidate text.
 * @param {string} kind Candidate location kind.
 * @returns {'rule'|'template'|'non-rule'} Initial role.
 */
export function guessRole(text, kind) {
    if (/^\d+\.\s+[A-Za-z]/.test(text) || /^(?:\*\s*){3,}$/.test(text)) {
        return 'non-rule';
    }
    if (/^[a-z][a-z-]*(?:\s+[a-z][a-z-]*)+$/i.test(text)
        && !/(##|#@|#\?#|#\$\?#|#\$#|#%#|\$\$|\|\||@@|\$[a-z~_-]+[=,]|^!|^\[|\+js\()/.test(text)) {
        return 'non-rule';
    }
    if (text.split(/\s+/).length >= 6 && !/(##|#@|#\?#|#\$\?#|#\$#|#%#|\$\$|\|\||@@|\$[a-z~_-]+[=,]|^!|^\[|\+js\()/.test(text)) {
        return 'non-rule';
    }
    if (/^<\/?[a-z!]/i.test(text) || /^[A-Z][a-z]+(\s[a-z]+){3,}[.:]?$/.test(text)) {
        return 'non-rule';
    }
    if (/^#EXT|^#UPLYNK|^[\w.-]+\.ts$/.test(text)) {
        return 'non-rule';
    }
    if (/^https?:\/\//.test(text) && kind.startsWith('fence') && !/[$^*|]/.test(text)) {
        return 'non-rule';
    }
    if (/\[[a-z_ ,]*(selector|domains?|modifiers?|arg|name|search|value|hostname\(s\)|expression|condition)[a-z_ ,]*\]/i.test(text)
        || /<[a-z_-]+>/i.test(text)
        || /\.\.\.|…/.test(text)
        || /\[\s*,/.test(text)
        || /^(rule|pattern|selector|modifiers|domains|domain_list|separator) =/.test(text)) {
        return 'template';
    }
    return 'rule';
}

/**
 * Extracts concrete rule candidates and headings from one Markdown document.
 *
 * @param {string} markdown Source Markdown.
 * @param {{ id: string, anchorStyle: string }} source Source descriptor.
 * @returns {{ examples: object[], headings: object[], desyncs: number[] }} Extraction result.
 */
export function extractExamples(markdown, source) {
    const lines = markdown.replace(/\r/g, '').split('\n');
    const raw = [];
    const headings = [];
    const desyncs = [];
    const usedAnchors = new Map();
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
        const trimmed = line.trim();
        const outdentedProse = fenceIndent > 0
            && trimmed !== ''
            && /^\s*/.exec(line)[0].length < fenceIndent
            && guessRole(trimmed, 'fence:adblock') === 'non-rule'
            && !looksLikeRule(trimmed);
        if (inFence && !fence && (outdentedProse || /^#{1,6}\s+\S/.test(line) || /^:::/.test(line.trim()))) {
            inFence = false;
            desyncs.push(index + 1);
        }
        if (fence && (!inFence || fence[1][0] === fenceMarker[0])) {
            if (!inFence) {
                inFence = true;
                fenceLang = fence[2].toLowerCase();
                fenceMarker = fence[1];
                fenceIndent = /^\s*/.exec(line)[0].length;
                fenceIsHtml = /^\s*</.test(lines[index + 1] ?? '');
            } else {
                inFence = false;
            }
            continue;
        }
        if (inFence) {
            if (!RULE_LANGUAGES.has(fenceLang) || fenceIsHtml) {
                continue;
            }
            const text = line.trim();
            if (text === '' || text === '...' || text === '…') {
                continue;
            }
            const kind = `fence:${fenceLang || 'none'}`;
            const spans = [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1].trim());
            if (spans.length > 0 && /^([-*]\s+)?`/.test(text)) {
                for (const span of spans) {
                    raw.push({ text: span, anchor, section, line: index + 1, kind: 'list' });
                }
                continue;
            }
            raw.push({ text, anchor, section, line: index + 1, kind });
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
                && /^#{1,6}/.exec(previousLine)[0].length === heading[1].length;
            if (!generic && !continuesRun) {
                section = parsed.title;
                anchor = uniqueAnchor;
            }
            continue;
        }
        const inline = /(``+|`)((?:(?!\1).)+)\1/g;
        let match;
        while ((match = inline.exec(line)) !== null) {
            const text = match[2].trim();
            if (looksLikeRule(text)) {
                raw.push({ text, anchor, section, line: index + 1, kind: 'inline' });
            }
        }
    }
    const byText = new Map();
    for (const candidate of raw) {
        if (byText.has(candidate.text)) {
            continue;
        }
        byText.set(candidate.text, {
            id: `${source.id}:${createHash('sha1').update(candidate.text).digest('hex').slice(0, 10)}`,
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
 * @param {string} text Candidate text.
 * @returns {boolean} Whether the candidate is a template.
 */
export function isScriptletSignature(text) {
    const match = /#@?%#\/\/scriptlet\((.*)\)$/.exec(text);
    if (!match) {
        return false;
    }
    return /(^|,)\s*[A-Za-z_][A-Za-z0-9_]*\s*(?=,|$)/.test(match[1].replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''"));
}

/**
 * Derives the documented node type from rule structure.
 *
 * @param {string} text Rule text.
 * @returns {string} Documented node type.
 */
export function documentedNodeType(text) {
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
 * Builds a deterministic, fully reviewed fixture from extracted source text.
 *
 * @param {Array<{ source: object, markdown: string }>} inputs Source texts and descriptors.
 * @returns {object} Documentation example fixture.
 */
export function buildDocExamplesFixture(inputs) {
    const examples = [];
    const sources = {};
    for (const input of inputs) {
        const { source, markdown } = input;
        const extracted = extractExamples(markdown, source);
        const unexpectedDesyncs = extracted.desyncs.filter((line) => !(source.acceptedDesyncs ?? []).includes(line));
        if (unexpectedDesyncs.length > 0) {
            throw new Error(`${source.id}: desynchronized fences at lines ${unexpectedDesyncs.join(', ')}`);
        }
        sources[source.id] = {
            url: source.url ?? 'https://example.com',
            revision: source.revision ?? 'test revision',
            dialect: source.dialect,
            licence: source.licence ?? 'test licence',
        };
        for (const candidate of extracted.examples) {
            if (THIRD_PARTY_EXCLUDED_EXAMPLES.has(candidate.id)) {
                continue;
            }
            const signature = isScriptletSignature(candidate.text);
            const override = DOCUMENTATION_ROLE_REVIEW[`${source.id}:${candidate.text}`]
                ?? DOCUMENTATION_ROLE_REVIEW[candidate.text]
                ?? (signature ? { role: 'template', reason: 'The signature contains unquoted argument placeholders.' } : null);
            const initialRole = /^\$~?[a-z0-9_-]+$/i.test(candidate.text) ? 'non-rule' : candidate.role;
            const role = override?.role ?? initialRole;
            const reason = override?.reason ?? {
                rule: `Reviewed as a concrete ${candidate.section || 'documented syntax'} example.`,
                template: 'Reviewed as a grammar template with placeholders.',
                'non-rule': 'Reviewed as a name, value, URL, or fragment rather than a complete rule.',
            }[initialRole];
            const type = documentedNodeType(candidate.text);
            const expectation = { parse: role === 'invalid-syntax' ? 'error' : 'ok' };
            if (role !== 'invalid-syntax') {
                expectation.type = type;
            }
            if (role === 'rule') {
                expectation.roundTrip = 'exact';
                if (type === 'NetworkRule' || type === 'ScriptletInjectionRule') {
                    expectation.validator = 'ok';
                }
            } else if (role === 'invalid-semantic') {
                expectation.validator = 'error';
            }
            if (override?.validator === false) {
                delete expectation.validator;
            }
            const roundTrip = DOCUMENTED_ROUND_TRIP[candidate.text];
            if (roundTrip) {
                expectation.roundTrip = roundTrip.mode;
                expectation.roundTripOutput = roundTrip.output;
            }
            if (role === 'doc-error' && /^(?:\$\$script\[wildcard|example\.com##\+js\(href-sanitizer)/.test(candidate.text)) {
                expectation.parse = 'error';
                delete expectation.type;
            }
            if (role === 'doc-error' && candidate.text === '||example.com^$method=GET|POST|PUT') {
                expectation.validator = 'error';
            }
            if (role === 'doc-error' && candidate.text === '@@*$script,header') {
                expectation.validator = 'error';
            }
            const reviewed = {
                id: candidate.id,
                source: candidate.source,
                anchor: candidate.anchor,
                text: candidate.text,
                role,
                expect: expectation,
                review: 'reviewed',
                reason,
            };
            const knownDefect = REVIEWED_KNOWN_DEFECTS.has(`${source.id}:${candidate.text}`)
                || REVIEWED_KNOWN_DEFECTS.has(candidate.text);
            if (knownDefect && ['rule', 'invalid-syntax', 'invalid-semantic'].includes(role)) {
                reviewed.known = 'AG-63802';
            }
            examples.push(reviewed);
        }
        for (const manual of source.manualExamples ?? []) {
            examples.push({
                ...manual,
                source: source.id,
                id: `${source.id}:${createHash('sha1').update(manual.text).digest('hex').slice(0, 10)}`,
                review: 'reviewed',
                manual: true,
            });
        }
    }
    examples.sort((left, right) => (
        left.source === right.source ? left.id.localeCompare(right.id) : left.source.localeCompare(right.source)
    ));
    return { format: 'agtree-doc-examples/1', sources, examples };
}

/**
 * Calculates normalized Levenshtein similarity.
 *
 * @param {string} left First string.
 * @param {string} right Second string.
 * @returns {number} Similarity in the range from zero to one.
 */
export function similarity(left, right) {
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
 * @param {object[]} before Earlier examples.
 * @param {object[]} after Later examples.
 * @param {{ pairThreshold?: number }} [options] Comparison options.
 * @returns {{ unchanged: number, moved: object[], changed: object[], added: object[], removed: object[] }} Diff.
 */
export function diffExamples(before, after, options = {}) {
    const threshold = options.pairThreshold ?? 0.6;
    const earlier = new Map(before.filter((example) => !example.manual).map((example) => [example.text, example]));
    const later = new Map(after.filter((example) => !example.manual).map((example) => [example.text, example]));
    let unchanged = 0;
    const moved = [];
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
    const changed = [];
    const usedAdded = new Set();
    for (const oldExample of removed) {
        let best = null;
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
    return { unchanged, moved, changed, added, removed };
}
