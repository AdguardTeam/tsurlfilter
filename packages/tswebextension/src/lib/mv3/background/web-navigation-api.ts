/**
 * Frame information as returned by `webNavigation.getFrame`.
 */
type WebNavigationFrame = {
    /**
     * The type of the frame: `outermost_frame`, `fenced_frame` or
     * `sub_frame` (Chrome 106+).
     */
    frameType?: string;

    /**
     * The UUID of the document loaded (Chrome 106+).
     */
    documentId?: string;

    /**
     * The lifecycle the document is in (Chrome 106+).
     */
    documentLifecycle?: string;
};

/**
 * Frame locator accepted by `webNavigation.getFrame`.
 *
 * `documentId` alone identifies the document: a prerendered main frame can
 * report a non-zero `frameId` while prerendering and become frame 0 on
 * activation, and `getFrame` validates a provided `frameId` against the
 * document's current frame ID, so the frame ID must not be passed along.
 * Without a `documentId` (and a `frameId`) Chrome rejects the call, so the
 * document ID is required here.
 */
type GetFrameDetails = {
    /**
     * The ID of the tab in which the frame is.
     */
    tabId: number;

    /**
     * The UUID of the document (Chrome 106+).
     */
    documentId: string;
};

/**
 * WebNavigation API wrapper.
 *
 * The `chrome` global typing of this package is a merged declaration of
 * `@types/chrome` and `chrome-types`; the former does not know the
 * `documentId` frame locator yet (Chrome 106+), so the call is typed
 * locally here.
 */
export class WebNavigationApi {
    /**
     * Retrieves information about the given frame.
     *
     * @param details Frame locator: the tab ID with the document ID.
     *
     * @returns Frame information, or null when the frame is unknown.
     */
    public static async getFrame(
        details: GetFrameDetails,
    ): Promise<WebNavigationFrame | null> {
        const getFrame = chrome.webNavigation.getFrame as unknown as
            (frameDetails: GetFrameDetails) => Promise<WebNavigationFrame | null>;

        return getFrame(details);
    }
}
