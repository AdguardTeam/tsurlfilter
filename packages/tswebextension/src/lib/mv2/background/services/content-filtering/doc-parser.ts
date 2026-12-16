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
     * Collects HTML noscript elements in tree order, descending into template contents in place.
     *
     * @param root Document or template contents.
     *
     * @returns The remaining HTML noscript elements.
     */
    static getHtmlNoscriptElements(root: Document | DocumentFragment): Element[] {
        const elements: Element[] = [];
        root.querySelectorAll('noscript, template').forEach((element) => {
            if (element.namespaceURI !== HTML_NAMESPACE) {
                return;
            }
            if (element.localName === 'template') {
                elements.push(...DocumentParser.getHtmlNoscriptElements((element as HTMLTemplateElement).content));
            } else {
                elements.push(element);
            }
        });
        return elements;
    }

    /**
     * A literal noscript hint in XML comments or CDATA should not disable HTML rules.
     * Keep the response unchanged if the XML parser cannot establish that it is safe to proceed.
     *
     * @param source XHTML response containing a noscript hint.
     *
     * @returns Whether the response is well-formed and contains no noscript element.
     */
    canFilterXhtml(source: string): boolean {
        const doc = this.parser.parseFromString(source, 'application/xhtml+xml');
        return !this.isParseError(doc) && doc.getElementsByTagNameNS('*', 'noscript').length === 0;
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
     * With scripting disabled, later html tags can add attributes to the document root.
     * Recover the original attributes only if fallback text accounts for every such tag
     * after the first noscript hint. Otherwise a later tag might belong to the page.
     *
     * @param doc Document with scripting-enabled fragment contents.
     * @param html Original source.
     *
     * @returns Whether the document root can be used for matching.
     */
    private restoreRootAttributes(doc: Document, html: string): boolean {
        const root = doc.documentElement;
        if (!root.hasAttributes()) {
            return true;
        }

        const htmlTag = /<html(?=[\s/>])/gi;
        const hint = html.search(/<noscript/i);
        if (hint < 0) {
            return true;
        }
        htmlTag.lastIndex = hint;
        const first = htmlTag.exec(html);
        if (!first) {
            return true;
        }

        const fallbackTags = DocumentParser.getHtmlNoscriptElements(doc)
            .reduce((count, element) => count + (element.textContent?.match(htmlTag)?.length ?? 0), 0);
        if (!fallbackTags) {
            return true;
        }
        if (fallbackTags !== html.slice(first.index).match(htmlTag)!.length) {
            return false;
        }

        // The parser only adds missing attributes, never overwrites existing ones.
        const original = this.parser.parseFromString(html.slice(0, first.index), 'text/html').documentElement;
        for (const name of root.getAttributeNames()) {
            if (!original.hasAttribute(name)) {
                root.removeAttribute(name);
            }
        }
        return true;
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
        if (!this.restoreRootAttributes(doc, html)) {
            return null;
        }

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
     * Parses HTML. The noscript path receives references protected by the caller.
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
            return this.supportsNoscriptText() ? this.parseHtmlFragment(html) : null;
        } catch {
            return null;
        }
    }
}

export const documentParser = new DocumentParser();
