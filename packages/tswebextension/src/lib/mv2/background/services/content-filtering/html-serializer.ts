import { nanoid } from '../../../../common/utils/nanoid';

/**
 * Serializes a matched document for the response charset.
 */
export class HtmlSerializer {
    /**
     * Serializes the document. Characters unsupported by the encoder are
     * replaced with references only in text and attributes, where HTML parses
     * them back to the same values. Raw text, comments, names and doctypes
     * cannot use this technique and are checked by the caller instead.
     *
     * @param doc Document after rule application.
     * @param canEncode Checks whether a string can be encoded.
     * @param serializeNoscript Serializes literal noscript contents when required.
     *
     * @returns Serialized HTML, which the caller must validate before writing.
     */
    static serialize(
        doc: Document,
        canEncode?: (value: string) => boolean,
        serializeNoscript?: (document: Document) => string | null,
    ): string | null {
        // eslint-disable-next-line no-undef
        const doctype = !serializeNoscript && doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : '';
        const serialize = (): string | null => (serializeNoscript
            ? serializeNoscript(doc)
            : (doc.documentElement?.outerHTML || ''));
        const html = serialize();
        const prefix = doctype ? `${doctype}\r\n` : '';
        if (html === null) {
            return null;
        }
        // The noscript serializer includes a CRLF after the doctype. Ignore only
        // that separator so ordinary UTF-8 documents avoid a second DOM walk.
        const start = serializeNoscript && doc.doctype ? html.indexOf('\r') + 1 : 0;
        const hasCarriageReturn = html.includes('\r', start);
        if (!doc.documentElement || (!hasCarriageReturn && (!canEncode || canEncode(prefix + html)))) {
            return prefix + html;
        }

        // A marker is used because the DOM serializer would escape the '&' in
        // a reference inserted into a text node or attribute. It must not
        // occur in the serialized document, including its comments and names.
        let marker: string;
        do {
            marker = `AGCHARREF${nanoid()}X`;
        } while (html.includes(marker));

        const references: string[] = [];
        const supported = new Map<string, boolean>();
        const escape = (value: string): string => value.replace(/\r|[^\p{ASCII}]/gu, (character) => {
            let encodable = supported.get(character);
            if (encodable === undefined) {
                // Literal CR is normalized to LF by the HTML parser, even in
                // attributes. Preserve a CR produced by a character reference.
                encodable = character !== '\r' && (!canEncode || canEncode(character));
                supported.set(character, encodable);
            }
            if (encodable) {
                return character;
            }
            const index = references.push(`&#${character.codePointAt(0)};`) - 1;
            return `${marker}${index}X`;
        });

        // HTML raw-text and plaintext elements do not decode references.
        const rawTextTags = new Set([
            'SCRIPT', 'STYLE', 'XMP', 'IFRAME', 'NOEMBED', 'NOFRAMES', 'PLAINTEXT', 'NOSCRIPT',
        ]);
        // Restore the filtered DOM before comparing it with the reparsed output.
        const originals = new Map<Node, string>();
        const protect = (node: Node): void => {
            const value = node.nodeValue || '';
            const escaped = escape(value);
            if (value !== escaped) {
                originals.set(node, value);
                node.nodeValue = escaped;
            }
        };

        // Template contents live in a separate document fragment and are not
        // descendants of the template element for TreeWalker purposes.
        const roots: Node[] = [doc.documentElement];
        while (roots.length > 0) {
            const walker = doc.createTreeWalker(roots.pop()!, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
            let node: Node | null = walker.currentNode;
            while (node) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    const element = node as Element;
                    for (const attribute of Array.from(element.attributes)) {
                        protect(attribute);
                    }
                    if (element instanceof HTMLTemplateElement) {
                        roots.push(element.content);
                    }
                } else if (node.nodeType === Node.TEXT_NODE
                    && (!node.parentElement
                        || node.parentElement.namespaceURI !== 'http://www.w3.org/1999/xhtml'
                        || !rawTextTags.has(node.parentElement.tagName.toUpperCase()))) {
                    protect(node);
                }
                node = walker.nextNode();
            }
        }

        const serialized = serialize();
        originals.forEach((value, node) => {
            node.nodeValue = value;
        });
        if (serialized === null) {
            return null;
        }
        return prefix + serialized.replace(new RegExp(`${marker}(\\d+)X`, 'g'), (_, index: string) => {
            return references[Number(index)];
        });
    }
}
