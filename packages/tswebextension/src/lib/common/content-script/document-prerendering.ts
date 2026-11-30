/**
 * @file Detects and waits for the completion of document prerendering.
 *
 * Chrome may load a document speculatively via the Prerender pages API:
 * the document is fully created and runs scripts before the navigation to
 * it is committed. Content scripts run in such documents as usual, but the
 * background tab context still describes the previous page, so work that
 * depends on it should wait until the document is activated.
 *
 * @see {@link https://developer.chrome.com/docs/web-platform/prerender-pages}
 */

/**
 * Document type with the prerendering API.
 *
 * `document.prerendering` is not typed in the current DOM lib and is absent
 * in browsers without the Prerender pages API, so it is optional here.
 */
type PrerenderingDocument = Document & {
    /**
     * Whether the document is currently prerendering.
     */
    prerendering?: boolean;
};

/**
 * Checks whether the current document is being prerendered.
 *
 * @returns True if the document is prerendering.
 */
export const isDocumentPrerendering = (): boolean => {
    return (document as PrerenderingDocument).prerendering === true;
};

/**
 * Waits until the current document finishes prerendering.
 *
 * Resolves immediately when the document is not prerendering — including
 * every browser without the Prerender pages API. On prerendered documents
 * it resolves on `prerenderingchange`, i.e. when the document becomes the
 * active page.
 *
 * @returns Promise that resolves when the document is active.
 */
export const waitUntilDocumentActivated = (): Promise<void> => {
    const prerenderingDocument = document as PrerenderingDocument;

    if (prerenderingDocument.prerendering !== true) {
        return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
        document.addEventListener('prerenderingchange', () => resolve(), { once: true });

        // The document may have been activated between the check above and
        // the listener registration, e.g. by a polyfill flipping the flag
        // without dispatching the event. Resolve instead of waiting forever.
        if (prerenderingDocument.prerendering !== true) {
            resolve();
        }
    });
};
