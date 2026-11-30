/**
 * Frame information as returned by `webNavigation.getFrame`.
 */
type WebNavigationFrame = {
    /**
     * The type of the frame: `outermost_frame`, `fenced_frame` or
     * `sub_frame` (Chrome 109+).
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
 */
type GetFrameDetails = {
    /**
     * The ID of the tab in which the frame is.
     */
    tabId: number;

    /**
     * The ID of the frame in the given tab.
     */
    frameId?: number;

    /**
     * The UUID of the document. If provided, `tabId` and `frameId` are
     * validated to match the document found by this ID (Chrome 106+).
     */
    documentId?: string;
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
     * @param details Frame locator: the tab ID with either the frame ID or
     * the document ID, or both.
     *
     * @returns Frame information, or undefined when the frame is unknown.
     */
    public static async getFrame(
        details: GetFrameDetails,
    ): Promise<WebNavigationFrame | undefined> {
        const getFrame = chrome.webNavigation.getFrame as unknown as
            | ((frameDetails: GetFrameDetails) => Promise<WebNavigationFrame | undefined>)
            | undefined;

        if (!getFrame) {
            return undefined;
        }

        return getFrame(details);
    }
}
