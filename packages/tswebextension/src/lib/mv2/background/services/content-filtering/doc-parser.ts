import { EntityHandler } from './entity-handler';

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

/**
 * How the browser should interpret HTML noscript contents.
 */
export enum HtmlParseMode {
    Default,
    NoscriptText,
}

/**
 * Collects HTML noscript elements in tree order, descending into template contents in place.
 *
 * @param root Document or template contents.
 *
 * @returns The remaining HTML noscript elements.
 */
export function getHtmlNoscriptElements(root: Document | DocumentFragment): Element[] {
    const elements: Element[] = [];
    root.querySelectorAll('noscript, template').forEach((element) => {
        if (element.namespaceURI !== HTML_NAMESPACE) {
            return;
        }
        if (element.localName === 'template') {
            elements.push(...getHtmlNoscriptElements((element as HTMLTemplateElement).content));
        } else {
            elements.push(element);
        }
    });
    return elements;
}

/**
 * Walks both trees in lockstep so a literal string can only be copied to the same node.
 * Template contents form separate trees outside the template's child list.
 *
 * @param escaped Tree with legacy entities protected.
 * @param original Tree parsed from the response.
 *
 * @returns Whether every position and literal string matched.
 */
function restoreLiteralText(escaped: ParentNode, original: ParentNode): boolean {
    let source = original.firstChild;
    for (let node = escaped.firstChild; node; node = node.nextSibling) {
        if (!source || node.nodeName !== source.nodeName || node.nodeType !== source.nodeType) {
            return false;
        }
        if (node.nodeType === node.COMMENT_NODE && escaped instanceof Document) {
            // Document comments contain literal text, including entity-like sequences.
            node.nodeValue = source.nodeValue;
        } else if (node instanceof Element && source instanceof Element) {
            if (node.namespaceURI !== source.namespaceURI) {
                return false;
            }
            if (node.namespaceURI === HTML_NAMESPACE && node.localName === 'noscript') {
                const text = source.textContent ?? '';
                if (EntityHandler.escapeEntities(text) !== node.textContent) {
                    return false;
                }
                node.textContent = text;
            } else if (node instanceof HTMLTemplateElement && source instanceof HTMLTemplateElement) {
                if (!restoreLiteralText(node.content, source.content)) {
                    return false;
                }
            } else if (!restoreLiteralText(node, source)) {
                return false;
            }
        }
        source = source.nextSibling;
    }
    return !source;
}

/**
 * Document parser wrapper.
 */
export class DocumentParser {
    private readonly parser: DOMParser;

    private readonly parsererrorNS: string | null;

    private noscriptTextSupported?: boolean;

    /**
     * Constructor.
     */
    constructor() {
        // eslint-disable-next-line no-undef
        this.parser = new DOMParser();
        const errorneousParse = this.parser.parseFromString('<', 'text/xml');
        this.parsererrorNS = errorneousParse.getElementsByTagName('parsererror')[0].namespaceURI;
    }

    /**
     * Checks for parse errors.
     * {@link https://developer.mozilla.org/en-US/docs/Web/API/DOMParser#Error_handling}.
     *
     * @param parsedDocument Parsed document.
     *
     * @returns True if document cannot be parsed.
     */
    private isParseError(parsedDocument: Document): boolean {
        if (this.parsererrorNS === HTML_NAMESPACE) {
            return parsedDocument.getElementsByTagName('parsererror').length > 0;
        }

        return parsedDocument.getElementsByTagNameNS(this.parsererrorNS, 'parsererror').length > 0;
    }

    /**
     * Reparse the input in the root element's context while retaining the document
     * mode, doctype, root attributes and siblings created by the document parser.
     *
     * @param html HTML source.
     *
     * @returns A detached document, or null on failure.
     */
    private parseHtmlFragment(html: string): Document | null {
        const doc = this.parser.parseFromString(html, 'text/html');
        if (!doc.documentElement || this.isParseError(doc)) {
            return null;
        }
        const root = doc.documentElement;
        root.innerHTML = html;

        // The fragment parser also inserts document-level comments inside the root.
        // Remove only matching copies at its edges, keeping the original siblings.
        for (let node = doc.firstChild; node && node !== root; node = node.nextSibling) {
            if (node === doc.doctype) {
                continue;
            }
            if (!root.firstChild?.isEqualNode(node)) {
                return null;
            }
            root.firstChild.remove();
        }
        for (let node = doc.lastChild; node && node !== root; node = node.previousSibling) {
            if (!root.lastChild?.isEqualNode(node)) {
                return null;
            }
            root.lastChild.remove();
        }

        return this.isParseError(doc) ? null : doc;
    }

    /**
     * Checks the native fragment parser once, independently of any response.
     *
     * @returns Whether noscript markup remains literal text.
     */
    private supportsNoscriptText(): boolean {
        if (this.noscriptTextSupported === undefined) {
            this.noscriptTextSupported = false;
            const probe = this.parseHtmlFragment('<noscript><span>fallback</span></noscript>');
            const element = probe?.querySelector('noscript');
            this.noscriptTextSupported = element?.textContent === '<span>fallback</span>'
                && !element.querySelector('span');
        }
        return this.noscriptTextSupported;
    }

    /**
     * Parses HTML with legacy entity protection outside literal noscript text.
     *
     * @param html HTML content.
     * @param mode Native parsing mode.
     *
     * @returns Document or null if parsing failed or the mode is unsupported.
     */
    parse(html: string, mode = HtmlParseMode.Default): Document | null {
        if (mode === HtmlParseMode.Default) {
            const doc = this.parser.parseFromString(EntityHandler.escapeEntities(html), 'text/html');
            return this.isParseError(doc) ? null : doc;
        }

        try {
            if (!this.supportsNoscriptText()) {
                return null;
            }
            const escaped = EntityHandler.escapeEntities(html);
            const doc = this.parseHtmlFragment(escaped);
            if (!doc || escaped === html) {
                return doc;
            }

            const original = this.parseHtmlFragment(html);
            return original && restoreLiteralText(doc, original) ? doc : null;
        } catch {
            return null;
        }
    }
}

export const documentParser = new DocumentParser();
