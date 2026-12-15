/**
 * Handles HTML entities.
 * This is a workaround for the following issue:
 * https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2249
 * website was broken because win-1251 charset doesn't support some entities, e.g., ❤,
 * which initially in the html string was &#10084 and after parsing became ❤.
 */
export class EntityHandler {
    /**
     * Escapes specific entities in an HTML string.
     *
     * @param html String to escape.
     * @param prefix Substitution for the opening characters of a numeric reference.
     *
     * @returns Escaped string.
     */
    static escapeEntities(html: string, prefix = '&amp;#x'): string {
        return html.replace(/&#x([A-Fa-f0-9]{4});/g, `${prefix}$1;`);
    }

    /**
     * Exposes the original reference spelling to selectors and log entries.
     * Save only affected values so serialization can distinguish numeric references
     * from identical text originating from an escaped ampersand.
     *
     * @param doc Detached document with marked references.
     * @param prefix Per-response marker for numeric references.
     *
     * @returns Values to restore after matching.
     */
    static exposeReferences(doc: Document, prefix: string): Map<Node, string> {
        const marked = new Map<Node, string>();
        const expose = (node: Node): void => {
            const value = node.nodeValue;
            if (value?.includes(prefix)) {
                marked.set(node, value);
                node.nodeValue = value.replaceAll(prefix, '&#x');
            }
        };

        const visit = (root: Document | DocumentFragment): void => {
            const walker = doc.createTreeWalker(root);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                if (node instanceof Element) {
                    if (node.hasAttributes()) {
                        const { attributes } = node;
                        for (let i = 0; i < attributes.length; i += 1) {
                            expose(attributes[i]);
                        }
                    }
                    if (node instanceof HTMLTemplateElement) {
                        visit(node.content);
                    }
                } else {
                    expose(node);
                }
            }
        };

        visit(doc);
        return marked;
    }

    /**
     * Reverts escaped entities back to their original form.
     *
     * @param html String to revert.
     *
     * @returns Reverted string.
     */
    static revertEntities(html: string): string {
        return html.replace(/&amp;#x([A-Fa-f0-9]{4});/g, '&#x$1;');
    }
}
