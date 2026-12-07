import { type CosmeticRule, type ScriptletData } from '@adguard/tsurlfilter';

import { FrameCommon, type PreparedCosmeticResultCommon } from '../../common/tabs/frame';

/**
 * Prepared cosmetic result for MV3.
 *
 * This type represents the processed cosmetic data extracted from the initial
 * cosmetic result.
 */
export type PreparedCosmeticResultMV3 = PreparedCosmeticResultCommon & {
    /**
     * Whether CSS hits statistics collection is enabled for this frame.
     * Drives both hits-marker encoding in `extCssRules` and the injected
     * `beforeStyleApplied` callback registration.
     */
    areHitsStatsCollected: boolean;

    /**
     * ExtendedCss rule strings (`selector { style }`) to inject directly from
     * the background via `chrome.scripting.executeScript`. `null` when there
     * are no matching ExtendedCss rules, in which case nothing is applied and a
     * previously injected instance is disposed, if any.
     */
    extCssRules: string[] | null;

    /**
     * Prepared cosmetic result for MV3 with scriptlets data and script texts.
     */
    localRules: {
        /**
         * Script texts extracted from rules to decrease injection time.
         */
        scriptTexts: string[];

        /**
         * A list of scriptlet data extracted from rules to decrease injection time.
         */
        scriptletDataList: ScriptletData[];

        /**
         * A list of raw script rules for log in filtering log.
         */
        rawRules: CosmeticRule[];
    };

    /**
     * Prepared cosmetic result for MV3 for user scripts API with already
     * combined scripts and scriptlets text into one script to decrease injection
     * time.
     */
    remoteRules: {
        /**
         * Combined scripts and scriptlets text into one script.
         */
        scriptText: string;

        /**
         * A list of raw script rules for log in filtering log.
         */
        rawRules: CosmeticRule[];
    };
};

/**
 * Frame context data for MV3.
 *
 * @see {@link FrameCommon} description.
 */
export class FrameMV3 extends FrameCommon {
    /**
     * Prepared cosmetic result for the frame in MV3.
     *
     * This data is saved in the frame because it is needed for injecting
     * cosmetic rules into the frames.
     *
     * Optional, since this data will be computed after the frame is created
     * and may not be available immediately, but it should be available.
     */
    public preparedCosmeticResult?: PreparedCosmeticResultMV3;

    /**
     * Id of the document whose commit has been handled, i.e. the document
     * either got its cosmetic rules or was found to need none.
     *
     * The commit of a document is handled once. It is normally reported by
     * `webNavigation.onCommitted`, but when the browser does not send this
     * event, the document's content script reports it instead. Whichever of
     * the two comes second finds the document id here and does nothing.
     */
    public committedDocumentId?: string;

    /**
     * Id of the navigation request that loads the document of the frame.
     */
    public requestId?: string;

    /**
     * Url the response to the navigation request came from, i.e. the url of
     * the document that the request loads.
     *
     * It differs from `url` when the browser redirects the request without
     * sending `webRequest.onBeforeRequest` for the new url. Chromium does so
     * from the second DNR redirect in a row, e.g. when several `$removeparam`
     * rules apply to one url, and then the response is the first event that
     * brings the final url.
     */
    public responseUrl?: string;
}
