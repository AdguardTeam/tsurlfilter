import { RequestType } from '@adguard/tsurlfilter/es/request-type';

import { type TabContext as TabContextMV2 } from '../../mv2/background/tabs/tab-context';
import { isLocalFrame } from '../../mv2/background/utils/is-local-frame';
import { type TabContext as TabContextMV3 } from '../../mv3/tabs/tab-context';
import { MAIN_FRAME_ID } from '../constants';
import { type ContentScriptMessageSender, type MatchQuery, MessageSenderFrameType } from '../interfaces';

/**
 * Extra context about the content-script sender of a document-level query.
 *
 * It is built from the message sender by the background message handlers
 * and passed down to {@link createFrameMatchQuery}. When the browser does
 * not report the sender frame type, the options are omitted and the match
 * query keeps the tab-context-based classification.
 */
export type CreateFrameMatchQueryOptions = {
    /**
     * Frame type of the content-script sender, when the browser reports it.
     */
    frameType: ContentScriptMessageSender['frameType'];

    /**
     * Resolves the document-level rule for a frame URL, e.g.
     * `DocumentApi.matchFrame`. It is the same matching the navigation path
     * uses for the tab's main frame rule.
     */
    matchFrameRule: (frameUrl: string) => MatchQuery['frameRule'];
};

/**
 * Creates match query for frame based on content script data and background tab context.
 * Used in {@link CosmeticApi} and {@link CookieFiltering} to match rules for content scripts.
 *
 * @param frameUrl Frame url. Received from content script.
 * @param frameId Frame id. Received from content script.
 * @param tabContext Tab context. Received from background script.
 * @param options Optional sender context, see {@link CreateFrameMatchQueryOptions}.
 *
 * @returns Match query for {@link EngineApi}.
 *
 * @throws Error if tab context url is not defined.
 */
export function createFrameMatchQuery(
    frameUrl: string,
    frameId: number,
    tabContext: TabContextMV2 | TabContextMV3,
    options?: CreateFrameMatchQueryOptions,
): MatchQuery {
    const { info } = tabContext;

    if (!info.url) {
        throw new Error('Tab url is required');
    }

    const mainFrameUrl = info.url;

    // A content script running in the outermost frame of its own document
    // tree must be classified by its own URL, not by the tab context. The
    // tab context describes the tab's active main frame, which is stale
    // while a speculative (prerendered) document loads in the same tab: its
    // url, frame id (pre-rendered main frames can have a non-zero frame id)
    // and main frame rule all belong to the previous page. Classifying such
    // a sender by the tab context pairs the prerendered document with a
    // stale frame rule, so document-level allowlist rules stop matching and
    // hiding cosmetic rules get applied to allowlisted pages.
    //
    // Deriving the rule from the sender URL is order-independent: for an
    // active main document it returns the same rule the tab context holds,
    // and it does not rely on navigation events re-firing when a prerendered
    // document is activated, which Chrome does not guarantee.
    if (options?.frameType === MessageSenderFrameType.OutermostFrame) {
        return {
            requestUrl: frameUrl,
            frameUrl,
            requestType: RequestType.Document,
            frameRule: options.matchFrameRule(frameUrl),
        };
    }

    const isLocal = isLocalFrame(frameUrl, frameId, mainFrameUrl);

    const requestUrl = isLocal ? mainFrameUrl : frameUrl;

    let requestType: RequestType;

    // if frame is Local, then apply main frame rules.
    if (isLocal) {
        requestType = RequestType.Document;
    } else if (frameId === MAIN_FRAME_ID) {
        requestType = RequestType.Document;
    } else {
        requestType = RequestType.SubDocument;
    }

    return {
        requestUrl,
        frameUrl: requestUrl,
        requestType,
        frameRule: tabContext.mainFrameRule,
    };
}
