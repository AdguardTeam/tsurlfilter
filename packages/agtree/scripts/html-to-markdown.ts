/**
 * @file Converts the ABP and eyeo documentation pages to normalized Markdown.
 */

const SKIPPED_TAGS = new Set(['script', 'style', 'nav', 'header', 'footer', 'svg', 'noscript']);
const RAW_TEXT_TAGS = new Set(['script', 'style']);
const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5']);
const OPENING_BLOCK_TAGS = new Set(['p', 'div', 'li', 'tr', 'br', 'section', 'table']);
const CLOSING_BLOCK_TAGS = new Set(['p', 'div', 'li', 'tr', 'table']);

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
    amp: '&',
    apos: "'",
    bull: '•',
    copy: '©',
    gt: '>',
    hellip: '…',
    laquo: '«',
    ldquo: '“',
    lsquo: '‘',
    lt: '<',
    mdash: '—',
    middot: '·',
    nbsp: '\u00A0',
    ndash: '–',
    quot: '"',
    raquo: '»',
    rarr: '→',
    rdquo: '”',
    reg: '®',
    rsquo: '’',
    times: '×',
    trade: '™',
};

/**
 * Decodes character references.
 *
 * @param text HTML text or attribute value.
 *
 * @returns Decoded text.
 *
 * @throws If a named reference is unknown, because dropping it would change an example silently.
 */
function decodeEntities(text: string): string {
    return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z][a-z0-9]*));/gi, (match, hex, decimal, name) => {
        if (name) {
            const value = NAMED_ENTITIES[name];
            if (value === undefined) {
                throw new Error(`Unknown HTML entity ${match}`);
            }
            return value;
        }
        return String.fromCodePoint(hex ? Number.parseInt(hex, 16) : Number.parseInt(decimal, 10));
    });
}

/**
 * Keeps headings, code, examples, lists, and table cells of an HTML page.
 */
class HtmlToMarkdownConverter {
    /**
     * Finished Markdown blocks.
     */
    private readonly blocks: string[] = [];

    /**
     * Text of the current block.
     */
    private buffer = '';

    /**
     * Nesting level of skipped elements.
     */
    private skipDepth = 0;

    /**
     * Nesting level of preformatted elements.
     */
    private preDepth = 0;

    /**
     * Anchor of the current heading.
     */
    private headingId: string | undefined;

    /**
     * Ends the current block. Inside `<pre>`, only ends the current line.
     */
    private flush(): void {
        if (this.preDepth > 0) {
            if (this.buffer !== '' && !this.buffer.endsWith('\n')) {
                this.buffer += '\n';
            }
            return;
        }
        const text = this.buffer.trim().replace(/\s+/g, ' ');
        this.buffer = '';
        if (text) {
            this.blocks.push(text);
        }
    }

    /**
     * Handles a start tag.
     *
     * @param tag Lower-case tag name.
     * @param attributes Raw attribute text.
     */
    private open(tag: string, attributes: string): void {
        if (SKIPPED_TAGS.has(tag)) {
            this.skipDepth += 1;
            return;
        }
        if (this.skipDepth > 0) {
            return;
        }
        if (tag === 'pre') {
            this.flush();
            this.preDepth += 1;
        } else if (HEADING_TAGS.has(tag)) {
            this.flush();
            const id = /(?:^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attributes);
            this.headingId = id ? decodeEntities(id[1] ?? id[2] ?? id[3]) : undefined;
            this.buffer += `${'#'.repeat(Number(tag[1]))} `;
        } else if (tag === 'code' && this.preDepth === 0) {
            this.buffer += '`';
        } else if (tag === 'br' && this.preDepth > 0) {
            this.buffer += '\n';
        } else if (OPENING_BLOCK_TAGS.has(tag)) {
            this.flush();
            if (tag === 'li') {
                this.buffer += '- ';
            }
        } else if (tag === 'td' || tag === 'th') {
            this.buffer += ' | ';
        }
    }

    /**
     * Handles an end tag.
     *
     * @param tag Lower-case tag name.
     */
    private close(tag: string): void {
        if (SKIPPED_TAGS.has(tag)) {
            this.skipDepth = Math.max(0, this.skipDepth - 1);
            return;
        }
        if (this.skipDepth > 0) {
            return;
        }
        if (tag === 'pre' && this.preDepth > 0) {
            this.preDepth -= 1;
            this.blocks.push(`\`\`\`\n${this.buffer.replace(/^\n+|\n+$/g, '')}\n\`\`\``);
            this.buffer = '';
        } else if (tag === 'code' && this.preDepth === 0) {
            this.buffer += '`';
        } else if (HEADING_TAGS.has(tag)) {
            if (this.headingId) {
                this.buffer += ` {#${this.headingId}}`;
                this.headingId = undefined;
            }
            this.flush();
        } else if (CLOSING_BLOCK_TAGS.has(tag)) {
            this.flush();
        }
    }

    /**
     * Converts a complete page.
     *
     * @param html Page source.
     *
     * @returns Normalized Markdown.
     */
    public convert(html: string): string {
        const token = /<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi;
        let position = 0;
        let match = token.exec(html);
        while (match) {
            this.text(html.slice(position, match.index));
            position = token.lastIndex;
            const tag = match[2]?.toLowerCase();
            if (tag && match[1]) {
                this.close(tag);
            } else if (tag) {
                this.open(tag, match[3]);
                if (match[3].endsWith('/')) {
                    this.close(tag);
                } else if (RAW_TEXT_TAGS.has(tag)) {
                    const end = html.toLowerCase().indexOf(`</${tag}`, position);
                    position = end < 0 ? html.length : end;
                    token.lastIndex = position;
                }
            }
            match = token.exec(html);
        }
        this.text(html.slice(position));
        this.flush();
        return `${this.blocks.join('\n\n')}\n`;
    }

    /**
     * Keeps text outside skipped elements.
     *
     * @param text HTML text.
     */
    private text(text: string): void {
        if (this.skipDepth === 0) {
            this.buffer += decodeEntities(text);
        }
    }
}

/**
 * Converts an HTML page to normalized Markdown.
 *
 * @param html Page source.
 *
 * @returns Normalized Markdown.
 */
export function htmlToMarkdown(html: string): string {
    return new HtmlToMarkdownConverter().convert(html);
}
