/**
 * Raw uBO parser results converted to the shared canonical vocabulary.
 *
 * This module runs only inside the restricted uBO sandbox child. It receives
 * values already extracted from the GPL-3.0 parser and never imports or
 * returns parser source. The output uses the same field names, sentinels, and
 * raw source spellings as the TypeScript canonical adapters.
 */

/**
 * Values that describe exposure instead of rule data.
 *
 * These strings must match `CanonicalSentinel` in
 * `scripts/differential/canon.ts`.
 */
export const UboCanonSentinel = Object.freeze({
    NotExposed: '\u0000not-exposed',
    NotApplicable: '\u0000not-applicable',
});

/**
 * Rule classes shared with the TypeScript canonical adapters.
 */
export const UboCanonClass = Object.freeze({
    Comment: 'comment',
    Network: 'network',
    Cosmetic: 'cosmetic',
    Empty: 'empty',
    Ignored: 'ignored',
    Unknown: 'unknown',
});

/**
 * Rule subtypes shared with the TypeScript canonical adapters.
 */
export const UboCanonSubtype = Object.freeze({
    Comment: 'comment',
    Preparser: 'preparser',
    Hint: 'hint',
    Metadata: 'metadata',
    Network: 'network',
    Host: 'host',
    Elemhide: 'elemhide',
    Css: 'css',
    Scriptlet: 'scriptlet',
    Html: 'html',
    ResponseHeader: 'responseheader',
    Js: 'js',
});

/**
 * Canonical field names in comparison order.
 *
 * These strings must match `CanonicalField` in
 * `scripts/differential/canon.ts`.
 */
export const UboCanonField = Object.freeze({
    Cls: 'cls',
    Subtype: 'subtype',
    Accepted: 'accepted',
    Exception: 'exception',
    NetPattern: 'net.pattern',
    NetIsRegex: 'net.isRegex',
    NetAnchors: 'net.anchors',
    NetModifiers: 'net.modifiers',
    NetTypes: 'net.types',
    NetDomainLists: 'net.domainLists',
    CosDomains: 'cos.domains',
    CosSeparator: 'cos.separator',
    CosBody: 'cos.body',
    CosStyle: 'cos.style',
    ScrName: 'scr.name',
    ScrArgsRaw: 'scr.argsRaw',
    ScrArgs: 'scr.args',
    ScrQuotes: 'scr.quotes',
    HtmlBody: 'html.body',
    RhHeader: 'rh.header',
    PreDirective: 'pre.directive',
    PreValue: 'pre.value',
});

/**
 * Known metadata header names accepted by the current AGTree metadata parser.
 *
 * Kept as observed name data so the reference subtype matches the candidate
 * subtype for list headers.
 */
const METADATA_HEADERS = Object.freeze([
    'checksum',
    'description',
    'diff-expires',
    'diff-name',
    'diff-path',
    'expires',
    'homepage',
    'last-modified',
    'lastmodified',
    'licence',
    'license',
    'redirect',
    'time-updated',
    'timeupdated',
    'version',
    'title',
]);

/**
 * Matches the directives that AGTree accepts. Any other `!#` line is a comment.
 *
 * `!#if` and `!#include` need parameters, and nothing can follow the parentheses
 * of `!#safari_cb_affinity`.
 */
const DIRECTIVE_PATTERN = new RegExp(`^!#(${[
    /if(?!\w)(?=[ \t]*\S)/,
    /(?:else|endif)(?!\w)/,
    /include(?=[ \t]+\S|\()/,
    /safari_cb_affinity(?=[ \t]*(?:$|\((?:\\.|[^\\)])*\)[ \t]*$))/,
].map(({ source }) => source).join('|')})([\\s\\S]*)$`);

/**
 * Network option names that expose request content types.
 *
 * Values are the canonical content-type names used for report metadata. UBO
 * reports request types only through these option names, so the ordered list of
 * names is the closest exposed representation.
 */
const CONTENT_TYPE_OPTIONS = new Map([
    ['all', 'all'],
    ['css', 'css'],
    ['stylesheet', 'css'],
    ['doc', 'document'],
    ['document', 'document'],
    ['font', 'font'],
    ['frame', 'subdocument'],
    ['subdocument', 'subdocument'],
    ['image', 'image'],
    ['media', 'media'],
    ['object', 'object'],
    ['object-subrequest', 'object'],
    ['other', 'other'],
    ['ping', 'ping'],
    ['beacon', 'ping'],
    ['script', 'script'],
    ['websocket', 'websocket'],
    ['webrtc', 'webrtc'],
    ['xhr', 'xmlhttprequest'],
    ['xmlhttprequest', 'xmlhttprequest'],
]);

/** @typedef {import('./canon.d.mts').UboCanonReader} UboCanonReader */
/** @typedef {import('./canon.d.mts').UboCanonicalPayload} UboCanonicalPayload */

/**
 * Converts raw parser values to one canonical record.
 */
export class UboCanon {
    /**
     * Builds one canonical record with the shared sentinel defaults.
     *
     * @param {string} text Original logical line text.
     * @param {UboCanonReader} read Parser values for the line.
     *
     * @returns {UboCanonicalPayload} Canonical record with every shared field.
     */
    static record(text, read) {
        const record = UboCanon.blank();
        record.accepted = read.accepted;
        record.unsupported = read.unsupported === true;
        if (read.error !== null && read.error !== undefined && read.error !== 0) {
            record.error = String(read.error);
        }
        if (read.kind === 'comment') {
            UboCanon.fillComment(record, text);
            return record;
        }
        record.exception = read.exception;
        if (read.kind === 'network') {
            UboCanon.fillNetwork(record, read);
            return record;
        }
        if (read.kind === 'extended') {
            UboCanon.fillCosmetic(record, read);
            return record;
        }
        if (read.kind === 'unknown' || read.kind === 'none') {
            record.cls = UboCanonSentinel.NotExposed;
            return record;
        }
        record.cls = UboCanonClass.Unknown;
        return record;
    }

    /**
     * Creates the sentinel-default record shared with the TypeScript adapters.
     *
     * @returns {UboCanonicalPayload} Blank canonical record.
     */
    static blank() {
        const none = UboCanonSentinel.NotApplicable;
        return {
            cls: none,
            subtype: none,
            accepted: none,
            exception: none,
            [UboCanonField.NetPattern]: none,
            [UboCanonField.NetIsRegex]: none,
            [UboCanonField.NetAnchors]: none,
            [UboCanonField.NetModifiers]: none,
            [UboCanonField.NetTypes]: none,
            [UboCanonField.NetDomainLists]: none,
            [UboCanonField.CosDomains]: none,
            [UboCanonField.CosSeparator]: none,
            [UboCanonField.CosBody]: none,
            [UboCanonField.CosStyle]: none,
            [UboCanonField.ScrName]: none,
            [UboCanonField.ScrArgsRaw]: none,
            [UboCanonField.ScrArgs]: none,
            [UboCanonField.ScrQuotes]: none,
            [UboCanonField.HtmlBody]: none,
            [UboCanonField.RhHeader]: none,
            [UboCanonField.PreDirective]: none,
            [UboCanonField.PreValue]: none,
        };
    }

    /**
     * Fills comment, hint, metadata, and preprocessor fields.
     *
     * @param {UboCanonicalPayload} record Canonical record.
     * @param {string} text Original logical line text.
     */
    static fillComment(record, text) {
        record.cls = UboCanonClass.Comment;
        const trimmed = text.trimStart();
        const match = DIRECTIVE_PATTERN.exec(trimmed);
        if (match !== null) {
            record.subtype = UboCanonSubtype.Preparser;
            const [, directive, rest] = match;
            record[UboCanonField.PreDirective] = directive;
            record[UboCanonField.PreValue] = rest.startsWith(' ') || rest.startsWith('\t')
                ? rest.slice(1)
                : rest;
            return;
        }
        // The white space after `!+` is optional
        if (trimmed.startsWith('!+')) {
            record.subtype = UboCanonSubtype.Hint;
            return;
        }
        if (UboCanon.isMetadataComment(trimmed)) {
            record.subtype = UboCanonSubtype.Metadata;
            return;
        }
        record.subtype = UboCanonSubtype.Comment;
    }

    /**
     * Tests the `! Header: value` and `# Header: value` metadata forms used by
     * AGTree. The white space before the header is optional.
     *
     * @param {string} text Trimmed comment line.
     *
     * @returns {boolean} Whether the comment is a metadata header.
     */
    static isMetadataComment(text) {
        const match = /^[!#][ \t]*([A-Za-z][A-Za-z \t-]*?)[ \t]*:/.exec(text);
        if (match === null) {
            return false;
        }
        return METADATA_HEADERS.includes(match[1].toLowerCase().replace(/ +/g, '-'));
    }

    /**
     * Fills network pattern, anchors, modifiers, types, and domain lists.
     *
     * @param {UboCanonicalPayload} record Canonical record.
     * @param {UboCanonReader} read Parser values.
     */
    static fillNetwork(record, read) {
        record.cls = UboCanonClass.Network;
        record.subtype = UboCanonSubtype.Network;
        record[UboCanonField.NetPattern] = read.netPatternRaw ?? '';
        record[UboCanonField.NetIsRegex] = read.flavor === 'regex';
        record[UboCanonField.NetAnchors] = read.anchors ?? {
            leftHostname: false,
            left: false,
            right: false,
        };
        const raw = read.netOptionsRaw ?? '';
        const parts = read.netOptions ?? (raw === '' ? [] : UboCanon.splitList(raw));
        /** @type {[string, boolean, string | null][]} */
        const modifiers = [];
        /** @type {string[]} */
        const types = [];
        /** @type {[string, [string, boolean][]][]} */
        const domainLists = [];
        for (const part of parts) {
            const modifier = UboCanon.modifier(part);
            modifiers.push([modifier.name, modifier.negated, modifier.value]);
            const contentType = CONTENT_TYPE_OPTIONS.get(modifier.name.toLowerCase());
            if (contentType !== undefined && modifier.negated === false && !types.includes(contentType)) {
                types.push(contentType);
            }
            if (modifier.value !== null
                && ['domain', 'from', 'to', 'denyallow'].includes(modifier.name.toLowerCase())) {
                domainLists.push([modifier.name, UboCanon.domains(modifier.value, '|')]);
            }
        }
        record[UboCanonField.NetModifiers] = modifiers;
        record[UboCanonField.NetTypes] = types;
        record[UboCanonField.NetDomainLists] = domainLists;
    }

    /**
     * Fills cosmetic domains, separator, body, subtype, and action fields.
     *
     * @param {UboCanonicalPayload} record Canonical record.
     * @param {UboCanonReader} read Parser values.
     */
    static fillCosmetic(record, read) {
        record.cls = UboCanonClass.Cosmetic;
        record[UboCanonField.CosDomains] = read.cosmeticDomainsRaw === undefined
            ? []
            : UboCanon.domains(read.cosmeticDomainsRaw, ',');
        record[UboCanonField.CosSeparator] = read.cosmeticSeparator ?? '';

        if (read.flavor === 'scriptlet') {
            record.subtype = UboCanonSubtype.Scriptlet;
            UboCanon.fillScriptlet(record, read);
            return;
        }
        if (read.flavor === 'html') {
            record.subtype = UboCanonSubtype.Html;
            record[UboCanonField.HtmlBody] = read.htmlBodyRaw ?? '';
            return;
        }
        if (read.flavor === 'responseheader') {
            record.subtype = UboCanonSubtype.ResponseHeader;
            record[UboCanonField.RhHeader] = read.responseHeader ?? '';
            return;
        }

        const body = read.cosmeticBodyRaw ?? '';
        const style = UboCanon.style(body);
        if (style !== null) {
            record.subtype = UboCanonSubtype.Css;
            record[UboCanonField.CosBody] = body;
            record[UboCanonField.CosStyle] = style;
            return;
        }
        record.subtype = UboCanonSubtype.Elemhide;
        record[UboCanonField.CosBody] = body;
    }

    /**
     * Fills scriptlet name, raw arguments, parsed arguments, and quote kinds.
     *
     * @param {UboCanonicalPayload} record Canonical record.
     * @param {UboCanonReader} read Parser values.
     */
    static fillScriptlet(record, read) {
        const raw = read.scriptletArgsRaw ?? '';
        const argumentsList = raw === '' ? [] : UboCanon.splitArguments(raw);
        const normalized = read.scriptletArgs ?? [];
        const rawList = [];
        const parsedList = [];
        const quotesList = [];
        for (let index = 0; index < argumentsList.length; index += 1) {
            const argument = argumentsList[index];
            if (argument === null) {
                rawList.push(null);
                parsedList.push(null);
                quotesList.push('');
                continue;
            }
            rawList.push(argument.raw);
            parsedList.push(normalized[index] ?? argument.value);
            quotesList.push(argument.quote);
        }
        record[UboCanonField.ScrArgsRaw] = rawList;
        record[UboCanonField.ScrArgs] = parsedList;
        record[UboCanonField.ScrQuotes] = quotesList;
        record[UboCanonField.ScrName] = normalized[0] ?? '';
    }

    /**
     * Recognizes a trailing `:style(...)` or `:remove()` action.
     *
     * @param {string} body Raw cosmetic body.
     *
     * @returns {[string, string, string]|null} Selector, action, and trimmed value.
     */
    static style(body) {
        for (const action of ['style', 'remove']) {
            const index = UboCanon.lastTopLevelAction(body, `:${action}(`);
            if (index === -1) {
                continue;
            }
            const open = index + action.length + 2;
            if (!body.trimEnd().endsWith(')')) {
                continue;
            }
            const close = body.lastIndexOf(')');
            if (close < open || body.slice(close + 1).trim() !== '') {
                continue;
            }
            const selector = body.slice(0, index);
            const value = action === 'remove' ? '' : body.slice(open, close).trim();
            return [selector, action, value];
        }
        return null;
    }

    /**
     * Finds the last occurrence of an action token outside quotes and brackets.
     *
     * @param {string} body Raw cosmetic body.
     * @param {string} token Action token such as `:style(`.
     *
     * @returns {number} Token start, or -1.
     */
    static lastTopLevelAction(body, token) {
        let found = -1;
        let quote = '';
        let escaped = false;
        let depth = 0;
        for (let index = 0; index < body.length; index += 1) {
            const character = body[index];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (character === '\\') {
                escaped = true;
                continue;
            }
            if (quote !== '') {
                if (character === quote) {
                    quote = '';
                }
                continue;
            }
            if (character === '"' || character === "'" || character === '`') {
                quote = character;
                continue;
            }
            if (character === '(' || character === '[') {
                depth += 1;
                continue;
            }
            if (character === ')' || character === ']') {
                depth = Math.max(0, depth - 1);
                continue;
            }
            if (depth === 0 && body.startsWith(token, index)) {
                found = index;
                index += token.length - 1;
            }
        }
        return found;
    }

    /**
     * Splits one raw cosmetic or network domain list without changing spelling.
     *
     * A `/.../` regular expression stays one item, because it can contain the separator.
     *
     * @param {string} raw Raw list text.
     * @param {string} separator List separator.
     *
     * @returns {[string, boolean][]} Raw domain items and negation flags.
     */
    static domains(raw, separator) {
        /** @type {[string, boolean][]} */
        const items = [];
        let start = 0;
        while (start < raw.length) {
            const next = raw.indexOf(separator, UboCanon.regexItemEnd(raw, start));
            const end = next === -1 ? raw.length : next;
            const part = raw.slice(start, end);
            if (part !== '') {
                const negated = part.startsWith('~');
                items.push([negated ? part.slice(1) : part, negated]);
            }
            start = end + 1;
        }
        return items;
    }

    /**
     * Finds the end of a regular expression at the start of a list item.
     *
     * @param {string} raw Raw list text.
     * @param {number} start Item start.
     *
     * @returns {number} Offset after the closing slash, or the item start when the item has no closed expression.
     */
    static regexItemEnd(raw, start) {
        let open = start;
        while (raw[open] === ' ') {
            open += 1;
        }
        if (raw[open] === '~') {
            open += 1;
        }
        if (raw[open] !== '/') {
            return start;
        }
        let inClass = false;
        for (let index = open + 1; index < raw.length; index += 1) {
            const character = raw[index];
            if (character === '\\') {
                index += 1;
            } else if (character === '[') {
                inClass = true;
            } else if (character === ']') {
                inClass = false;
            } else if (character === '/' && !inClass) {
                return index + 1;
            }
        }
        return start;
    }

    /**
     * Splits one modifier list into raw name, negation flag, and raw value.
     *
     * @param {string} raw Raw option text.
     *
     * @returns {{name: string, negated: boolean, value: string|null}} Parsed modifier.
     */
    static modifier(raw) {
        let text = raw.trimStart();
        let negated = false;
        if (text.startsWith('~')) {
            negated = true;
            text = text.slice(1);
        }
        const assignment = text.indexOf('=');
        if (assignment === -1) {
            return { name: text.trim(), negated, value: null };
        }
        return {
            name: text.slice(0, assignment).trim(),
            negated,
            value: text.slice(assignment + 1),
        };
    }

    /**
     * Splits an option list on top-level commas.
     *
     * Quoted values, escaped characters, regex values, and brace groups keep
     * their commas inside the option value.
     *
     * @param {string} raw Raw option text.
     *
     * @returns {string[]} Raw parts in source order.
     */
    static splitList(raw) {
        const parts = [];
        let start = 0;
        let quote = '';
        let escaped = false;
        let braceDepth = 0;
        let inRegex = false;
        let regexClass = false;
        for (let index = 0; index <= raw.length; index += 1) {
            if (index === raw.length) {
                parts.push(raw.slice(start));
                break;
            }
            const character = raw[index];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (character === '\\') {
                escaped = true;
                continue;
            }
            if (inRegex) {
                if (character === '[') {
                    regexClass = true;
                } else if (character === ']') {
                    regexClass = false;
                } else if (character === '/' && !regexClass) {
                    inRegex = false;
                }
                continue;
            }
            if (quote !== '') {
                if (character === quote) {
                    quote = '';
                }
                continue;
            }
            if (character === '\'' || character === '"' || character === '`') {
                quote = character;
                continue;
            }
            if (character === '/' && UboCanon.startsRegexValue(raw, start, index)) {
                inRegex = true;
                regexClass = false;
                continue;
            }
            if (character === '{') {
                braceDepth += 1;
                continue;
            }
            if (character === '}') {
                braceDepth = Math.max(0, braceDepth - 1);
                continue;
            }
            if (character === ',' && braceDepth === 0) {
                parts.push(raw.slice(start, index));
                start = index + 1;
            }
        }
        return parts;
    }

    /**
     * Tests whether a slash starts a regex option value.
     *
     * @param {string} raw Raw option text.
     * @param {number} optionStart Current option start.
     * @param {number} slashIndex Slash offset.
     *
     * @returns {boolean} Whether the slash opens a regex value.
     */
    static startsRegexValue(raw, optionStart, slashIndex) {
        const assignment = raw.lastIndexOf('=', slashIndex);
        if (assignment < optionStart) {
            return false;
        }
        return raw.slice(assignment + 1, slashIndex).trim() === '';
    }

    /**
     * Splits raw scriptlet arguments into raw text, unquoted value, and quote.
     *
     * @param {string} raw Raw argument text without delimiters.
     *
     * @returns {Array<{raw: string, value: string, quote: string}|null>} Arguments with empty slots.
     */
    static splitArguments(raw) {
        const argumentsList = [];
        let index = 0;
        while (index < raw.length) {
            const argument = UboCanon.nextListArgument(raw, index);
            if (argument === null) {
                break;
            }
            const text = raw.slice(argument.start, argument.end);
            if (text === '') {
                argumentsList.push(null);
            } else {
                const quote = UboCanon.quoteKind(text);
                argumentsList.push({
                    raw: text,
                    value: quote === '' ? text.replaceAll('\\,', ',') : text.slice(1, -1),
                    quote,
                });
            }
            index = argument.next;
        }
        if (UboCanon.endsWithSeparator(raw)) {
            argumentsList.push(null);
        }
        return argumentsList;
    }

    /**
     * Gets the outer quote kind only for a properly closed quoted argument.
     *
     * @param {string} text Argument text.
     *
     * @returns {string} Quote character or an empty string.
     */
    static quoteKind(text) {
        const first = text[0];
        const last = text[text.length - 1];
        if (text.length < 2 || (first !== '"' && first !== "'" && first !== '`') || last !== first) {
            return '';
        }
        let escaped = false;
        for (let index = 1; index < text.length - 1; index += 1) {
            const character = text[index];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (character === '\\') {
                escaped = true;
                continue;
            }
            if (character === first) {
                return '';
            }
        }
        return escaped ? '' : first;
    }

    /**
     * Tests whether a raw list ends with an unescaped comma.
     *
     * @param {string} raw Raw list text.
     *
     * @returns {boolean} Whether a trailing empty argument is present.
     */
    static endsWithSeparator(raw) {
        const trimmed = raw.trimEnd();
        if (!trimmed.endsWith(',')) {
            return false;
        }
        let backslashes = 0;
        for (let index = trimmed.length - 2; index >= 0 && trimmed[index] === '\\'; index -= 1) {
            backslashes += 1;
        }
        return backslashes % 2 === 0;
    }

    /**
     * Finds the next comma-separated argument using uBO argument boundaries.
     *
     * Quoted arguments start only when the first non-whitespace character is a
     * quote. When a closing quote is not followed by a comma, the boundary is
     * the next unescaped comma, matching uBO's shared argument parser.
     *
     * @param {string} raw Raw argument list.
     * @param {number} from Search start.
     *
     * @returns {{start: number, end: number, next: number}|null} Argument bounds or null at the end.
     */
    static nextListArgument(raw, from) {
        let index = from;
        while (index < raw.length && /\s/.test(raw[index])) {
            index += 1;
        }
        if (index >= raw.length) {
            return null;
        }
        const quote = raw[index];
        let end = index;
        if (quote === '"' || quote === "'" || quote === '`') {
            let cursor = index + 1;
            let escaped = false;
            while (cursor < raw.length) {
                const character = raw[cursor];
                if (escaped) {
                    escaped = false;
                } else if (character === '\\') {
                    escaped = true;
                } else if (character === quote) {
                    break;
                }
                cursor += 1;
            }
            if (cursor < raw.length) {
                end = cursor + 1;
                if (raw[end] === ',') {
                    return { start: index, end, next: end + 1 };
                }
                let probe = end;
                while (probe < raw.length && /\s/.test(raw[probe])) {
                    probe += 1;
                }
                if (probe >= raw.length) {
                    return { start: index, end, next: raw.length };
                }
                if (raw[probe] === ',') {
                    return { start: index, end, next: probe + 1 };
                }
                end = index;
            }
        }
        let cursor = end;
        let escaped = false;
        while (cursor < raw.length) {
            const character = raw[cursor];
            if (escaped) {
                escaped = false;
                cursor += 1;
                continue;
            }
            if (character === '\\') {
                escaped = true;
                cursor += 1;
                continue;
            }
            if (character === ',') {
                break;
            }
            cursor += 1;
        }
        return {
            start: index,
            end: cursor,
            next: cursor < raw.length ? cursor + 1 : raw.length,
        };
    }
}
