export const DEFAULT_CHARSET = 'utf-8';
export const LATIN_1 = 'iso-8859-1';
export const WIN_1251 = 'windows-1251';
export const WIN_1252 = 'windows-1252';

/**
 * Supported charsets array.
 */
export const SUPPORTED_CHARSETS = [DEFAULT_CHARSET, WIN_1251, WIN_1252, LATIN_1];

/**
 * Parses charset from content-type header.
 *
 * @param contentType Content-type header.
 *
 * @returns Charset string or null.
 */
export function parseCharsetFromHeader(contentType: string | undefined): string | null {
    if (!contentType) {
        return null;
    }

    const match = /charset="?(.*?)"?$/.exec(contentType.toLowerCase());
    if (match && match.length > 1) {
        return match[1].toLowerCase();
    }

    return null;
}

enum ScriptDataState {
    Data,
    Escaped,
    DoubleEscaped,
}

/**
 * Extracts charset declarations from HTML.
 */
class HtmlCharsetParser {
    private static readonly SPACE = /[\t\n\f\r ]/;

    /**
     * Normalizes an encoding label understood by the browser.
     *
     * @param value Encoding label.
     *
     * @returns Canonical label or null if invalid.
     */
    private static normalizeCharset(value: string): string | null {
        if (/[^\p{ASCII}]/u.test(value)) {
            return null;
        }
        try {
            const { encoding } = new TextDecoder(value);
            return encoding === 'utf-16le' || encoding === 'utf-16be' ? DEFAULT_CHARSET : encoding;
        } catch {
            return null;
        }
    }

    /**
     * Reads attributes from a tag.
     *
     * @param text Lowercase input.
     * @param start Position after the tag name.
     *
     * @returns Attributes and position after the tag.
     */
    private static readAttributes(
        text: string,
        start: number,
    ): { attributes: Map<string, string>; end: number; complete: boolean } {
        const attributes = new Map<string, string>();
        let position = start;
        while (position < text.length) {
            while (HtmlCharsetParser.SPACE.test(text[position] || '') || text[position] === '/') {
                position += 1;
            }
            if (position >= text.length || text[position] === '>') {
                return { attributes, end: position + 1, complete: position < text.length };
            }
            const nameStart = position;
            // An equals sign before an attribute name starts that name.
            if (text[position] === '=') {
                position += 1;
            }
            while (position < text.length && !HtmlCharsetParser.SPACE.test(text[position])
                && !['=', '/', '>'].includes(text[position])) {
                position += 1;
            }
            const name = text.slice(nameStart, position);
            while (HtmlCharsetParser.SPACE.test(text[position] || '')) {
                position += 1;
            }
            let value = '';
            if (text[position] === '=') {
                position += 1;
                while (HtmlCharsetParser.SPACE.test(text[position] || '')) {
                    position += 1;
                }
                const quote = text[position];
                if (quote === '"' || quote === "'") {
                    position += 1;
                    const valueStart = position;
                    while (position < text.length && text[position] !== quote) {
                        position += 1;
                    }
                    value = text.slice(valueStart, position);
                    if (text[position] === quote) {
                        position += 1;
                    }
                } else {
                    const valueStart = position;
                    while (position < text.length && !HtmlCharsetParser.SPACE.test(text[position])
                        && text[position] !== '>') {
                        position += 1;
                    }
                    value = text.slice(valueStart, position);
                }
            } else if (!name && text[position] !== '>') {
                position += 1;
            }
            if (name && !attributes.has(name)) {
                attributes.set(name, value);
            }
        }
        return { attributes, end: position, complete: false };
    }

    /**
     * Reads an encoding from a content attribute.
     *
     * @param content Attribute value.
     *
     * @returns Encoding label or null.
     */
    private static readContentCharset(content: string): string | null {
        const marker = /charset[\t\n\f\r ]*=[\t\n\f\r ]*/g;
        const match = marker.exec(content);
        if (!match) {
            return null;
        }
        const start = match.index + match[0].length;
        const quote = content[start];
        if (quote === '"' || quote === "'") {
            const end = content.indexOf(quote, start + 1);
            return end < 0 ? null : content.slice(start + 1, end);
        }
        return content.slice(start).split(/[\t\n\f\r ;]/, 1)[0] || null;
    }

    /**
     * Finds the end of script data, accounting for escaped script states.
     *
     * @param text Lowercase input.
     * @param start Position after the opening script tag.
     *
     * @returns Position after the closing script tag, or the input length.
     */
    private static skipScript(text: string, start: number): number {
        let state = ScriptDataState.Data;
        // Two trailing dashes followed by '>' leave either escaped state.
        let dashes = 0;
        let position = start;

        while (position < text.length) {
            if (state === ScriptDataState.Data && text.startsWith('<!--', position)) {
                state = ScriptDataState.Escaped;
                dashes = 2;
                position += 4;
                continue;
            }

            if (text[position] === '<') {
                dashes = 0;
                const closingScript = text.startsWith('</script', position)
                    && /[\t\n\f\r />]/.test(text[position + 8] || '');
                if (closingScript) {
                    if (state === ScriptDataState.DoubleEscaped) {
                        state = ScriptDataState.Escaped;
                        // Consume the delimiter as part of the state transition.
                        position += 9;
                        continue;
                    }
                    const result = HtmlCharsetParser.readAttributes(text, position + 8);
                    return result.complete ? result.end : text.length;
                }
                if (state === ScriptDataState.Escaped && text.startsWith('<script', position)
                    && /[\t\n\f\r />]/.test(text[position + 7] || '')) {
                    state = ScriptDataState.DoubleEscaped;
                    position += 8;
                    continue;
                }
            } else if (state !== ScriptDataState.Data && text[position] === '-') {
                dashes = Math.min(dashes + 1, 2);
                position += 1;
                continue;
            } else {
                if (state !== ScriptDataState.Data && text[position] === '>' && dashes === 2) {
                    state = ScriptDataState.Data;
                }
                dashes = 0;
            }
            position += 1;
        }
        return text.length;
    }

    /**
     * Scans HTML for an in-document charset declaration.
     *
     * @param input HTML content.
     * @param bodyMetaLimit Position limit after entering the body or a template;
     * positions correspond to bytes only for single-byte-decoded input.
     *
     * @returns Charset label or null.
     */
    static parse(input: string, bodyMetaLimit = Number.POSITIVE_INFINITY): string | null {
        const text = input.replace(/[A-Z]/g, (character) => character.toLowerCase());
        let position = 0;
        let inBody = false;
        let templateDepth = 0;
        let templateSeen = false;
        while (position < text.length) {
            const start = text.indexOf('<', position);
            if (start < 0) {
                return null;
            }
            if (templateDepth === 0 && /[^\t\n\f\r ]/.test(text.slice(position, start))) {
                inBody = true;
            }
            if (text.startsWith('<!--', start)) {
                const end = text.indexOf('-->', start + 2);
                position = end < 0 ? text.length : end + 3;
            } else if (text.startsWith('</', start)) {
                // Only ASCII letters begin an end tag; other openers end at '>'.
                if (!/[a-z]/.test(text[start + 2] || '')) {
                    const end = text.indexOf('>', start + 2);
                    position = end < 0 ? text.length : end + 1;
                    continue;
                }
                let nameEnd = start + 2;
                while (nameEnd < text.length && !HtmlCharsetParser.SPACE.test(text[nameEnd])
                    && text[nameEnd] !== '/' && text[nameEnd] !== '>') {
                    nameEnd += 1;
                }
                const name = text.slice(start + 2, nameEnd);
                const result = HtmlCharsetParser.readAttributes(text, nameEnd);
                if (!result.complete) {
                    return null;
                }
                if (name === 'template') {
                    templateDepth = Math.max(0, templateDepth - 1);
                } else if (templateDepth === 0 && name === 'head') {
                    inBody = true;
                }
                position = result.end;
            } else if ('!/?'.includes(text[start + 1] || ' ')) {
                const end = text.indexOf('>', start + 2);
                position = end < 0 ? text.length : end + 1;
            } else if (/[a-z]/.test(text[start + 1] || '')) {
                let end = start + 2;
                while (end < text.length && !HtmlCharsetParser.SPACE.test(text[end])
                    && text[end] !== '/' && text[end] !== '>') {
                    end += 1;
                }
                const name = text.slice(start + 1, end);
                if (name === 'plaintext') {
                    return null;
                }
                if (name === 'template') {
                    templateDepth += 1;
                    templateSeen = true;
                }
                if (templateDepth === 0 && name !== 'html' && name !== 'head'
                    && !['base', 'basefont', 'bgsound', 'link', 'meta', 'title', 'noscript', 'noframes',
                        'style', 'script', 'template'].includes(name)) {
                    inBody = true;
                }
                const result = text[end] === '>'
                    ? { attributes: new Map<string, string>(), end: end + 1, complete: true }
                    : HtmlCharsetParser.readAttributes(text, end);
                if (!result.complete) {
                    return null;
                }
                position = result.end;
                if (name === 'script') {
                    position = HtmlCharsetParser.skipScript(text, position);
                } else if (['style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes',
                    'noscript'].includes(name)) {
                    const close = new RegExp(`</${name}(?=[\\t\\n\\f\\r />])`, 'g');
                    close.lastIndex = position;
                    const match = close.exec(text);
                    position = match ? match.index : text.length;
                }
                // Once a template has appeared, the limit remains in effect
                // even after its closing tag.
                if (name === 'meta' && (!(inBody || templateSeen) || start < bodyMetaLimit)) {
                    const charset = result.attributes.get('charset');
                    if (charset !== undefined) {
                        const normalized = HtmlCharsetParser.normalizeCharset(charset);
                        if (normalized) {
                            return normalized;
                        }
                    } else if (result.attributes.get('http-equiv') === 'content-type') {
                        const contentCharset = HtmlCharsetParser.readContentCharset(
                            result.attributes.get('content') || '',
                        );
                        const normalized = contentCharset && HtmlCharsetParser.normalizeCharset(contentCharset);
                        if (normalized) {
                            return normalized;
                        }
                    }
                }
            } else {
                position = start + 1;
            }
        }
        return null;
    }
}

/**
 * Parses a charset declaration from HTML meta tags.
 *
 * @param text HTML content.
 * @param bodyMetaLimit Position limit after entering the body or a template;
 * positions correspond to bytes only for single-byte-decoded input.
 *
 * @returns Charset string or null.
 */
export function parseCharsetFromHtml(text: string, bodyMetaLimit?: number): string | null {
    return HtmlCharsetParser.parse(text, bodyMetaLimit);
}

/**
 * Parses charset from css.
 *
 * @param text Css content.
 *
 * @returns Charset string or null.
 */
export function parseCharsetFromCss(text: string): string | null {
    const match = /^@charset\s*['"](.*?)['"]/.exec(text.toLowerCase());

    if (match && match.length > 1) {
        return match[1].trim().toLowerCase();
    }

    return null;
}
