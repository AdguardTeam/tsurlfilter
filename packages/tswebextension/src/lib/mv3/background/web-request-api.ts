/**
 * @file
 * API for applying rules from background service
 * by handling web Request API and web navigation events.
 *
 * This scheme describes flow for MV3.
 *
 * Event data is aggregated into two contexts: {@link RequestContext},
 * which contains data about the specified request
 * and {@link TabContext} which contains data about the specified tab and frames inside it.
 *
 * Applying {@link NetworkRule} from the background page:
 *
 * In case if {@link browser.tabs.onCreated} event is not fired before —
 * we create a {@link TabContext} manually for document requests,
 * and the cssText, scriptText, scriptletDataList for specified frame are calculated and stored in tab context storage,
 * at the time {@link RequestEvents.onBeforeRequest} or {@link WebNavigation.onBeforeNavigate} is processed.
 * In the most cases the onBeforeNavigate event is processed before onBeforeRequest.
 *
 * At {@link RequestEvents.onBeforeSendHeaders}, the request headers will be parsed to apply $cookie rules
 * based on the {@link MatchingResult} stored in {@link requestContextStorage}.
 * At {@link RequestEvents.onHeadersReceived}, the response headers are handled in the same way.
 *
 * At {@link RequestEvents.onErrorOccurred}, the blocked request url will be matched by {@link companiesDbService}
 * for collecting precise statistics of blocked requests.
 *
 * The specified {@link RequestContext} is removed from {@link requestContextStorage} on
 * {@link RequestEvents.onCompleted} or {@link RequestEvents.onErrorOccurred}.
 * Frame context {@link Frame} is removed from {@link TabContext} on
 * {@link WebNavigation.onCompleted} or {@link WebNavigation.onErrorOccurred}.
 *
 *
 * Web Request API Event Handling:
 *
 *                                       ┌─────────────────────────────┐
 * Create {@link TabContext}             │                             │
 * if it's not created before,           │       onBeforeRequest       ◄─┐
 * and matches {@link MatchingResult}    │                             │ │
 * for the request.                      └──────────────┬──────────────┘ │
 * If this is a frame request,                          │                │
 * also matches the                                     │                │
 * {@link CosmeticResult}.                              │                │
 * Also logs CSP report blocking events.                │                │
 *                                                      │                │
 *                                                      │                │
 *                                       ┌──────────────▼──────────────┐ │
 * Parses request headers and applies    │                             │ │
 * $cookie rules based on                │      onBeforeSendHeaders    ◄─┼─┐
 * {@link MatchingResult}.               │                             │ │ │
 *                                       └──────────────┬──────────────┘ │ │
 *                                                      │                │ │
 *                                       ┌──────────────▼──────────────┐ │ │
 *                                       │                             │ │ │
 *                                       │        onSendHeaders        │ │ │
 *                                       │                             │ │ │
 *                                       └──────────────┬──────────────┘ │ │
 *                                                      │                │ │
 *                                       ┌──────────────▼──────────────┐ │ │
 * Parses response headers and applies   │                             │ │ │
 * $cookie rules based on              ┌─┤      onHeadersReceived      │ │ │
 * {@link MatchingResult}.             │ │                             │ │ │
 *                                     │ └─────────────────────────────┘ │ │
 *                                     │                                 │ │
 *                                     │ ┌─────────────────────────────┐ │ │
 *                                     │ │                             │ │ │
 *                                     ├─►       onBeforeRedirect      ├─┘ │
 *                                     │ │                             │   │
 *                                     │ └─────────────────────────────┘   │
 *                                     │                                   │
 *                                     │ ┌─────────────────────────────┐   │
 *                                     │ │                             │   │
 *                                     ├─►        onAuthRequired       ├───┘
 *                                     │ │                             │
 *                                     │ └─────────────────────────────┘
 *                                     │
 *   On response started               │ ┌─────────────────────────────┐
 *   We try to inject js               │ │                             │
 *                                     └─►      onResponseStarted      │
 *                                       │                             │
 *                                       └──────────────┬──────────────┘
 *                                                      │
 *                                       ┌──────────────▼──────────────┐
 *                                       │                             │
 * Removes the request information       │         onCompleted         │
 * from {@link requestContextStorage}.   │                             │
 *                                       └─────────────────────────────┘.
 *
 *                                       ┌─────────────────────────────┐
 * Matches blocked request url           │                             │
 * by {@link companiesDbService}         │                             │
 * for collecting statistics.            │       onErrorOccurred       │
 * Also removes the request information  │                             │
 * from {@link requestContextStorage}.   │                             │
 *                                       └─────────────────────────────┘.
 *
 *
 * Web Navigation API Event Handling:
 *
 *                                       ┌─────────────────────────────┐
 *                                       │                             │
 *                                       │  onCreatedNavigationTarget  │
 *                                       │                             │
 *                                       └──────────────┬──────────────┘
 *                                                      │
 *                                       ┌──────────────▼──────────────┐
 * Create {@link TabContext}             │                             │
 * if it's not created before,           │       onBeforeNavigate      │
 * and update main frame data with       │                             │
 * {@link updateMainFrameData}           └──────────────┬──────────────┘
 * and matches {@link CosmeticResult}.                  │
 *                                                      │
 *                                                      │
 *                                       ┌──────────────▼──────────────┐
 * Try injecting js and css              │                             │
 * into the frame with source            │         onCommitted         │
 * based on {@link CosmeticRule}.        │                             │
 * and remove data from the              └──────────────┬──────────────┘
 * {@link RequestContextStorage}                        │
 *                                       ┌──────────────▼──────────────┐
 *                                       │                             │
 *                                       │      onDOMContentLoaded     ├─┐
 *                                       │                             │ │
 *                                       └──────────────┬──────────────┘ │
 *                                                      │                │
 *                                       ┌──────────────▼──────────────┐ │
 * Remove the frame data                 │                             │ │
 * from {@link TabContext}.            ┌─┤         onCompleted         │ │
 *                                     │ │                             │ │
 *                                     │ └─────────────────────────────┘ │
 *                                     │                                 │
 *                                     │ ┌─────────────────────────────┐ │
 *                                     │ │                             │ │
 *                                     ├─►    onHistoryStateUpdated    ◄─┤
 *                                     │ │                             │ │
 *                                     │ └─────────────────────────────┘ │
 *                                     │                                 │
 *                                     │ ┌─────────────────────────────┐ │
 *                                     │ │                             │ │
 *                                     └─►  onReferenceFragmentUpdated ◄─┘
 *                                       │                             │
 *                                       └─────────────────────────────┘.
 *
 *                                       ┌─────────────────────────────┐
 * Remove the frame data                 │                             │
 * from {@link TabContext}.              │       onErrorOccurred       │
 *                                       │                             │
 *                                       └─────────────────────────────┘.
 */
import browser, { type WebNavigation, type WebRequest } from 'webextension-polyfill';

import { NetworkRuleOption, RequestType } from '@adguard/tsurlfilter';

import { CommonAssistant, type CommonAssistantDetails } from '../../common/assistant';
import { companiesDbService } from '../../common/companies-db-service';
import { BACKGROUND_TAB_ID, FRAME_DELETION_TIMEOUT_MS, MAIN_FRAME_ID } from '../../common/constants';
import { defaultFilteringLog, FilteringEventType } from '../../common/filtering-log';
import { DocumentLifecycle } from '../../common/interfaces';
import { TabsApiCommon } from '../../common/tabs/tabs-api';
import { logger } from '../../common/utils/logger';
import { getRuleTexts } from '../../common/utils/rule-text-provider';
import { getDomain, isExtensionUrl, isHttpOrWsRequest } from '../../common/utils/url';
import { FrameMV3 } from '../tabs/frame';
import { tabsApi } from '../tabs/tabs-api';

import { CosmeticApi } from './cosmetic-api';
import { CosmeticFrameProcessor } from './cosmetic-frame-processor';
import { declarativeFilteringLog } from './declarative-filtering-log';
import { DocumentApi } from './document-api';
import { engineApi } from './engine-api';
import { type RequestData } from './request/events/request-event';
import {
    MAX_URL_LENGTH,
    type OnBeforeRequestDetailsType,
    type OnErrorOccurredDetailsType,
    RequestEvents,
} from './request/events/request-events';
import { RequestBlockingApi } from './request/request-blocking-api';
import { requestContextStorage } from './request/request-context-storage';
import { cookieFiltering } from './services/cookie-filtering/cookie-filtering';
import { CspService } from './services/csp-service';
import { documentBlockingService } from './services/document-blocking-service';
import { PermissionsPolicyService } from './services/permissions-policy-service';
import { removeParamInjectionService } from './services/remove-param-injection-service';
import { StealthService } from './services/stealth-service';

/**
 * Details of a committed document.
 */
type CommitDetails = Pick<
    chrome.webNavigation.WebNavigationFramedCallbackDetails,
    'tabId' | 'frameId' | 'documentId' | 'url' | 'timeStamp'
> & Partial<Pick<
    chrome.webNavigation.WebNavigationFramedCallbackDetails,
    'parentDocumentId' | 'documentLifecycle'
>> & {
    /**
     * Chrome passes the parent frame id to `onCommitted`, but its
     * typings narrow this event to the framed details without it.
     */
    parentFrameId?: number;
};

/**
 * Details of a document that reports its own commit.
 */
type UnreportedCommitDetails = Required<Pick<CommitDetails, 'tabId' | 'frameId' | 'documentId' | 'url'>>;

/**
 * How cosmetic rules get into a document that reports its own commit.
 */
type UnreportedCommitInjection = {
    /**
     * Document to inject scripts into.
     */
    documentId: string;

    /**
     * Whether the document was loaded before the current service worker
     * started.
     */
    preExistingDocument: boolean;
};

/**
 * API for applying rules from background service by handling
 * Web Request API and web navigation events.
 */
export class WebRequestApi {
    /**
     * Adds listeners to web request events.
     */
    public static start(): void {
        // browser.webRequest Events
        RequestEvents.onBeforeRequest.addListener(WebRequestApi.onBeforeRequest);
        RequestEvents.onResponseStarted.addListener(WebRequestApi.onResponseStarted);
        RequestEvents.onBeforeSendHeaders.addListener(WebRequestApi.onBeforeSendHeaders);
        RequestEvents.onHeadersReceived.addListener(WebRequestApi.onHeadersReceived);
        RequestEvents.onErrorOccurred.addListener(WebRequestApi.onErrorOccurred);
        RequestEvents.onCompleted.addListener(WebRequestApi.onCompleted);

        // browser.webNavigation Events
        // 'chrome' is used here because MV3 is mainly for Chrome,
        // and it provides better types compared to 'browser' from webextension-polyfill.
        chrome.webNavigation.onBeforeNavigate.addListener(WebRequestApi.onBeforeNavigate);
        chrome.webNavigation.onCommitted.addListener(WebRequestApi.onCommitted);
        browser.webNavigation.onErrorOccurred.addListener(WebRequestApi.deleteFrameContext);
        browser.webNavigation.onCompleted.addListener(WebRequestApi.deleteFrameContext);
    }

    /**
     * Removes web request event handlers.
     */
    public static stop(): void {
        // browser.webRequest Events
        RequestEvents.onBeforeRequest.removeListener(WebRequestApi.onBeforeRequest);
        RequestEvents.onResponseStarted.removeListener(WebRequestApi.onResponseStarted);
        RequestEvents.onBeforeSendHeaders.removeListener(WebRequestApi.onBeforeSendHeaders);
        RequestEvents.onHeadersReceived.removeListener(WebRequestApi.onHeadersReceived);
        RequestEvents.onErrorOccurred.removeListener(WebRequestApi.onErrorOccurred);
        RequestEvents.onCompleted.removeListener(WebRequestApi.onCompleted);

        // browser.webNavigation Events
        chrome.webNavigation.onBeforeNavigate.removeListener(WebRequestApi.onBeforeNavigate);
        chrome.webNavigation.onCommitted.removeListener(WebRequestApi.onCommitted);
        browser.webNavigation.onErrorOccurred.removeListener(WebRequestApi.deleteFrameContext);
        browser.webNavigation.onCompleted.removeListener(WebRequestApi.deleteFrameContext);
    }

    /**
     * Flush browser in-memory cache.
     *
     * This function is called after an engine update or filtering switch to ensure
     * that new rules are applied to requests that may have been cached by the browser.
     */
    public static async flushMemoryCache(): Promise<void> {
        try {
            await browser.webRequest.handlerBehaviorChanged();
        } catch (e) {
            logger.error('[tsweb.WebRequestApi.flushMemoryCache]: Cannot flush memory cache and call browser.handlerBehaviorChanged: ', e);
        }
    }

    /**
     * On before request event handler. This is the earliest event in the chain of the web request events.
     *
     * @param requestData Object containing request context and details.
     * @param requestData.context Request context.
     * @param requestData.details Event details.
     */
    private static onBeforeRequest(
        { context, details }: RequestData<OnBeforeRequestDetailsType>,
    ): void {
        if (!context) {
            return;
        }

        const {
            requestType,
            requestUrl,
            referrerUrl,
            requestId,
            method,
            tabId,
            frameId,
            eventId,
            contentType,
            timestamp,
            thirdParty,
            parentDocumentId,
            frameAncestors,
            isPrefetchRequest,
        } = context;

        const {
            parentFrameId,
            documentLifecycle,
        } = details;

        const isDocumentRequest = requestType === RequestType.Document;

        /**
         * In some cases `onBeforeRequest` might happen before Tabs API `onCreated`
         * event is fired or even not fired at all
         * (e.g. {@link https://github.com/microsoft/MicrosoftEdge-Extensions/issues/296 | Edge Split Screen Issue}),
         * in this cases we need to create tab context manually. This is needed
         * to ensure that we have tab context to be able to inject cosmetics and scripts.
         *
         * We create tab context only for document requests,
         * because other types of requests can't have tab context.
         */
        if (isDocumentRequest) {
            tabsApi.createTabContextIfNotExists(tabId, requestUrl);
        }

        const isDocumentOrSubDocumentRequest = isDocumentRequest || requestType === RequestType.SubDocument;

        /**
         * Speculative (prefetch/prerender) main-frame requests must not touch the
         * frame's cosmetic state, because cosmetic recalculation is skipped for
         * them in `CosmeticFrameProcessor.handleFrame`. Resetting the frame context
         * here would clear the already-prepared cosmetic result and refresh the
         * frame timestamp, so the subsequent real navigation would be wrongly
         * treated as a duplicate by `shouldSkipRecalculation` (within
         * `SAME_FRAME_THRESHOLD_MS`), leaving the frame without cosmetics.
         */
        const isPrerenderRequest = documentLifecycle === DocumentLifecycle.Prerender;
        const isSpeculativeMainFrame = frameId === MAIN_FRAME_ID && (isPrerenderRequest || !!isPrefetchRequest);

        let skipPrecalculation = true;
        if (isDocumentOrSubDocumentRequest && !isSpeculativeMainFrame) {
            skipPrecalculation = CosmeticFrameProcessor.shouldSkipRecalculation(
                tabId,
                frameId,
                requestUrl,
                timestamp,
            );

            if (!skipPrecalculation) {
                /**
                 * Set in the beginning to let other events know that cosmetic result
                 * will be calculated in this event to avoid double calculation.
                 */
                tabsApi.setFrameContext(tabId, frameId, new FrameMV3({
                    tabId,
                    frameId,
                    parentFrameId,
                    url: requestUrl,
                    timeStamp: timestamp,
                    documentId: details.documentId,
                    parentDocumentId: details.parentDocumentId,
                }));
            }

            tabsApi.updateFrameContext(tabId, frameId, { requestId });
        }

        if (!isHttpOrWsRequest(requestUrl)) {
            return;
        }

        /**
         * We use here referrerUrl as frameUrl for all type of requests, because
         * we have pre-process for this in {@link RequestEvents.handleOnBeforeRequest},
         * where we can set `referrerUrl` to `requestUrl` for prerender requests.
         */
        const frameUrl = referrerUrl;

        defaultFilteringLog.publishEvent({
            type: FilteringEventType.SendRequest,
            data: {
                tabId,
                eventId,
                requestUrl,
                requestDomain: getDomain(requestUrl),
                frameUrl,
                frameDomain: getDomain(referrerUrl),
                requestType: contentType,
                timestamp,
                requestThirdParty: thirdParty,
                method,
            },
        });

        // Note: Must be called after SendRequest event to ensure proper event ordering in logs
        CspService.onBeforeRequest(context);

        let frameRule;

        /**
         * For Document and SubDocument requests, we match frame, because
         * these requests are happening first in page's lifecycle (before other).
         *
         * For other requests we get the frame rule from tabsApi, assuming
         * the frame rule is already in the tab context.
         */
        if (isDocumentOrSubDocumentRequest) {
            frameRule = DocumentApi.matchFrame(frameUrl);
        } else {
            frameRule = tabsApi.getTabFrameRule(tabId);
        }

        const matchingResult = engineApi.matchRequest({
            requestUrl,
            frameUrl,
            requestType,
            frameRule,
            method,
        });

        if (!matchingResult) {
            return;
        }

        // Save matching result to the request context.
        requestContextStorage.update(requestId, { matchingResult });
        if (isDocumentOrSubDocumentRequest && !skipPrecalculation) {
            // Matching request
            CosmeticFrameProcessor.precalculateCosmetics({
                tabId,
                frameId,
                parentFrameId,
                url: requestUrl,
                timeStamp: timestamp,
                documentLifecycle,
                isPrefetchRequest,
            });
        }

        const response = RequestBlockingApi.getBlockingResponse({
            rule: matchingResult.getBasicResult(),
            popupRule: matchingResult.getPopupRule(),
            eventId,
            requestId,
            requestUrl,
            referrerUrl,
            requestType,
            contentType,
            tabId,
        });

        // redirects should be considered as blocked for the tab blocked request count
        // which is displayed on the extension badge
        // https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2443
        if (response?.cancel || response?.redirectUrl !== undefined) {
            tabsApi.incrementTabBlockedRequestCount({
                tabId,
                referrerUrl,
                parentDocumentId,
                frameAncestors,
            });
        }
    }

    /**
     * On response started event handler.
     *
     * @param event On response started event.
     * @param event.context Event context.
     * @param event.details Event details.
     */
    private static onResponseStarted(
        { context, details }: RequestData<WebRequest.OnResponseStartedDetailsType>,
    ): void {
        if (!context) {
            return;
        }

        const {
            requestType,
            requestId,
            tabId,
            frameId,
        } = context;

        if (requestType !== RequestType.Document
            && requestType !== RequestType.SubDocument) {
            return;
        }

        // Other document requests share the frame id with the navigation
        // request of the frame, e.g. prefetch ones, and their responses say
        // nothing about the document the frame is going to show.
        if (tabsApi.getFrameContext(tabId, frameId)?.requestId === requestId) {
            tabsApi.updateFrameContext(tabId, frameId, { responseUrl: details.url });
        }

        if (WebRequestApi.isAssistantFrame(tabId, details)) {
            logger.debug(`[tsweb.WebRequestApi.onResponseStarted]: assistant frame detected, skipping cosmetics injection for tabId ${tabId} and frameId ${frameId}`);
            return;
        }

        if (!CosmeticApi.shouldApplyCosmetics(tabId, details.url)) {
            logger.debug(`[tsweb.WebRequestApi.onResponseStarted]: skipping cosmetics injection for background or extension page with tabId ${tabId}, frameId ${frameId} and url ${details.url}`);
            return;
        }

        // Note: this is an async function, but we will not await it because
        // events do not support async listeners.
        CosmeticApi.applyCosmeticRules({ tabId, frameId, shouldApplyCss: false }).catch((e) => {
            logger.error(`[tsweb.WebRequestApi.onResponseStarted]: error applying cosmetic rules for tabId ${tabId} and frameId ${frameId}`, e);
        });
    }

    /**
     * On before send headers event handler.
     *
     * @param details On before send headers details.
     * @param details.context Details context.
     */
    private static onBeforeSendHeaders(
        { context }: RequestData<WebRequest.OnBeforeSendHeadersDetailsType>,
    ): void {
        if (!context) {
            return;
        }

        const {
            referrerUrl,
            tabId,
        } = context;

        /**
         * TODO: Remove Cookie header from requests initiated by the background
         * extension via Declarative Net Request to implement SanitizeApi
         * functionality from MV2.
         */
        if (tabId === BACKGROUND_TAB_ID && isExtensionUrl(referrerUrl)) {
            return;
        }

        // If the current request does not comply with any rules - we do not
        // need to call any other processing services (e.g. cookie, header)
        if (context?.matchingResult) {
            cookieFiltering.onBeforeSendHeaders(context);
        }

        StealthService.onBeforeSendHeaders(context);
    }

    /**
     * On headers received event handler.
     *
     * @param event On headers received event.
     * @param event.context Event context.
     * @param event.details On headers received details.
     */
    private static onHeadersReceived({
        context,
        details,
    }: RequestData<WebRequest.OnHeadersReceivedDetailsType>): void {
        if (!context) {
            return;
        }

        defaultFilteringLog.publishEvent({
            type: FilteringEventType.ReceiveResponse,
            data: {
                tabId: context.tabId,
                // It's important to use same eventId as onBeforeRequest to match
                // the request in the filtering log and update it's status.
                eventId: context.eventId,
                statusCode: details.statusCode,
            },
        });

        if (
            !context?.matchingResult
            || context.matchingResult.getBasicResult()?.isFilteringDisabled()
        ) {
            return;
        }

        // Check for header rules and log them
        // In MV3, we don't actually block in web request API (blocking is done via DNR),
        // but we need to log supposedly blocked requests for statistics and filtering log
        RequestBlockingApi.logHeaderRuleIfAny(context);

        const { requestUrl, requestType } = context;
        const isDocumentOrSubDocumentRequest = requestType === RequestType.Document
            || requestType === RequestType.SubDocument;

        if (requestUrl && isDocumentOrSubDocumentRequest) {
            CspService.onHeadersReceived(context);

            PermissionsPolicyService.onHeadersReceived(context);
        }

        cookieFiltering.onHeadersReceived(context);
    }

    /**
     * On before navigate web navigation event handler.
     *
     * @param details Event details.
     */
    private static onBeforeNavigate(
        details: chrome.webNavigation.WebNavigationParentedCallbackDetails,
    ): void {
        const {
            tabId,
            frameId,
            parentFrameId,
            url,
            parentDocumentId,
            timeStamp,
            documentLifecycle,
        } = details;

        const isPrerenderRequest = documentLifecycle === DocumentLifecycle.Prerender;

        /**
         * In some cases `onBeforeNavigate` might happen before Tabs API `onCreated`
         * event is fired or even not fired at all
         * (e.g. {@link https://github.com/microsoft/MicrosoftEdge-Extensions/issues/296 | Edge Split Screen Issue}),
         * in this cases we need to create tab context manually. This is needed
         * to ensure that we have tab context to be able to inject cosmetics and scripts.
         *
         * We create tab context only for document requests (outermost frame),
         * because other types of requests can't have tab context.
         *
         * Skip tab context creation for prerender requests, as the tabId may not
         * correspond to a real tab yet.
         */
        if (TabsApiCommon.isDocumentLevelFrame(parentFrameId) && !isPrerenderRequest) {
            tabsApi.createTabContextIfNotExists(tabId, url);
        }

        /**
         * Same reasoning as in `onBeforeRequest`: a speculative (prerender)
         * main-frame navigation must not touch the current page's state.
         * Cosmetic recalculation is skipped for prerenders in
         * `CosmeticFrameProcessor.handleFrame`, so resetting the frame context
         * here would clear the prepared cosmetic result and refresh the frame
         * timestamp, making the subsequent real navigation be wrongly skipped
         * by `shouldSkipRecalculation` (within `SAME_FRAME_THRESHOLD_MS`).
         * The `$removeparam` invalidation below must not run either, since
         * a prerender does not replace the current page context.
         *
         * Note: prefetch requests do not need a guard here because they are
         * plain network fetches and do not emit `webNavigation` events.
         */
        if (frameId === MAIN_FRAME_ID && isPrerenderRequest) {
            return;
        }

        if (CosmeticFrameProcessor.shouldSkipRecalculation(tabId, frameId, url, timeStamp)) {
            return;
        }

        // A new navigation invalidates any existing $removeparam injection
        // for this tab — the page context is being replaced.
        if (frameId === MAIN_FRAME_ID) {
            removeParamInjectionService.invalidateTab(tabId);
        }

        /**
         * Set in the beginning to let other events know that cosmetic result
         * will be calculated in this event to avoid double calculation.
         */
        tabsApi.setFrameContext(tabId, frameId, new FrameMV3({
            tabId,
            frameId,
            parentFrameId,
            url,
            timeStamp,
            documentId: details.documentId,
            parentDocumentId: details.parentDocumentId,
        }));

        // Matching request
        CosmeticFrameProcessor.precalculateCosmetics({
            tabId,
            frameId,
            parentFrameId,
            url,
            timeStamp,
            parentDocumentId,
            documentLifecycle,
        });
    }

    /**
     * Event handler for onErrorOccurred event. It fires when an error occurs, e.g. request is blocked.
     * So if the request is blocked by DNR rule,
     * we should log this event for collecting statistics due to {@link companiesDbService}.
     *
     * @param event On error occurred event.
     * @param event.details On error occurred event details.
     */
    private static onErrorOccurred({
        details,
    }: RequestData<OnErrorOccurredDetailsType>): void {
        const {
            tabId,
            requestId,
            url,
            type,
            error,
            documentLifecycle,
        } = details;

        /**
         * Error related to request blocking by DNR rule.
         */
        const CLIENT_BLOCKED_ERROR = 'net::ERR_BLOCKED_BY_CLIENT';

        const context = requestContextStorage.get(requestId);

        if (!context) {
            return;
        }

        // onErrorOccurred is the last event of the request, so its context
        // must be deleted on every path below, including the early returns.
        WebRequestApi.deleteRequestContext(requestId);

        // filter out non-related errors, e.g. 'net::ERR_ABORTED'
        if (error !== CLIENT_BLOCKED_ERROR) {
            return;
        }

        const {
            eventId,
            requestUrl,
            referrerUrl,
            contentType,
            matchingResult,
            isPrefetchRequest,
        } = context;

        // checking whether the matchingResult exists in the context guarantees
        // that the request was blocked by our extension
        if (!matchingResult) {
            return;
        }

        const companyCategoryName = companiesDbService.match(url);
        const appliedRule = matchingResult.getBasicResult();

        const { appliedRuleText, originalRuleText } = appliedRule
            ? getRuleTexts(appliedRule, engineApi)
            : { appliedRuleText: null, originalRuleText: null };

        defaultFilteringLog.publishEvent({
            type: FilteringEventType.ApplyBasicRule,
            data: {
                tabId,
                eventId,
                requestType: contentType,
                frameUrl: referrerUrl,
                requestId,
                requestUrl: url,
                filterId: appliedRule?.getFilterListId() ?? null,
                ruleIndex: appliedRule?.getIndex() ?? null,
                appliedRuleText,
                originalRuleText,
                isAllowlist: appliedRule?.isAllowlist() ?? false,
                isImportant: appliedRule?.isOptionEnabled(NetworkRuleOption.Important) ?? false,
                isDocumentLevel: appliedRule?.isDocumentLevelAllowlistRule() ?? false,
                isCsp: appliedRule?.isOptionEnabled(NetworkRuleOption.Csp) ?? false,
                isCookie: appliedRule?.isOptionEnabled(NetworkRuleOption.Cookie) ?? false,
                advancedModifier: appliedRule?.getAdvancedModifierValue() ?? null,
                companyCategoryName,
                isAssuredlyBlocked: true,
            },
        });

        /**
         * Top-level frame request type.
         *
         * @see {@link https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/ResourceType#main_frame}
         */
        const MAIN_FRAME_TYPE = 'main_frame';
        if (type !== MAIN_FRAME_TYPE) {
            return;
        }

        /**
         * When handling document blocking, we need to retrieve the rule responsible for the blocking.
         *
         * MatchingResult.getBasicResult() is not good enough: it answers "what decides this
         * request", which is not the same question as "what blocked this document". A matching
         * `$replace` rule makes it return `null` while the browser has already blocked the
         * document by DNR. `getDocumentBlockingResult()` answers the narrow question
         * instead: it returns the basic rule only when that rule is a document blocking rule
         * and the request is not covered by a document-level allowlist.
         *
         * This behaviour is expected, correct, and consistent with the CoreLibs apps:
         * https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3260.
         */
        const rule = matchingResult.getDocumentBlockingResult();
        if (!rule) {
            return;
        }

        const isPrerenderRequest = documentLifecycle === DocumentLifecycle.Prerender;

        documentBlockingService.handleDocumentBlocking({
            eventId,
            requestUrl,
            requestId,
            referrerUrl,
            rule,
            tabId,
            isPrerenderRequest,
            isPrefetchRequest,
        });
    }

    /**
     * Handler for the last event in the request lifecycle.
     *
     * @param event The event that occurred upon completion of the request.
     * @param event.context The context of the completed event.
     */
    private static onCompleted({
        context,
    }: RequestData<WebRequest.OnCompletedDetailsType>): void {
        if (!context) {
            return;
        }

        const {
            tabId,
            frameId,
            requestUrl,
            requestType,
            contentType,
            timestamp,
            isPrefetchRequest,
        } = context;

        const isDocumentOrSubDocumentRequest = requestType === RequestType.Document
            || requestType === RequestType.SubDocument;

        // A prefetch does not reset the frame context (see `onBeforeRequest`),
        // so the frame still holds the visible document's prepared result, and
        // logging it would attribute that document's script rules to the
        // prefetched URL.
        if (isDocumentOrSubDocumentRequest && !isPrefetchRequest) {
            const frameContext = tabsApi.getFrameContext(tabId, frameId);
            if (frameContext?.preparedCosmeticResult) {
                CosmeticApi.logScriptRules({
                    tabId,
                    preparedCosmeticResult: frameContext.preparedCosmeticResult,
                    url: requestUrl,
                    contentType,
                    timestamp,
                });
            } else {
                logger.debug(`[tsweb.WebRequestApi.onCompleted]: cannot log script rules due to not having prepared cosmetic result for tabId: ${tabId}, frameId: ${frameId}.`);
            }
        }

        WebRequestApi.deleteRequestContext(context.requestId);
    }

    /**
     * Deletes the request context immediately or after a timeout,
     * depending on whether declarativeFilteringLog is listening.
     *
     * @param requestId The ID of the request.
     */
    private static deleteRequestContext(requestId: string): void {
        // If declarativeFilteringLog is listening, wait for a specified timeout
        // before deleting the request context to extract the context event ID,
        // allowing the request to be linked with the matched declarative rule.
        if (declarativeFilteringLog.isListening) {
            setTimeout(() => {
                requestContextStorage.delete(requestId);
            }, FRAME_DELETION_TIMEOUT_MS);
        } else {
            requestContextStorage.delete(requestId);
        }
    }

    /**
     * Delete frame data from tab context when navigation is finished.
     *
     * @param details Navigation event details.
     */
    private static deleteFrameContext(
        details: WebNavigation.OnCompletedDetailsType | WebNavigation.OnErrorOccurredDetailsType,
    ): void {
        const { tabId, frameId } = details;

        setTimeout(() => {
            tabsApi.deleteFrameContext(tabId, frameId, FRAME_DELETION_TIMEOUT_MS);
        }, FRAME_DELETION_TIMEOUT_MS);
    }

    /**
     * Handles the commit of a document that the browser has not reported.
     *
     * Cosmetic rules get into a document on `webNavigation.onCommitted`. Some
     * browser surfaces load pages without sending web navigation events, e.g.
     * the Edge for Game Bar widget, so pages there were left without element
     * hiding styles. The content script still runs in such a document, and its
     * request for cosmetic data tells that the document has been committed.
     *
     * Does nothing if the commit has already been handled. In a regular tab
     * `webNavigation.onCommitted` comes before the content script request, so
     * there this method changes nothing.
     *
     * Also does nothing if the frame has no context or its context describes
     * another URL. The prepared cosmetic result of the context is matched for
     * the last navigation request of the frame. When a newer navigation has
     * already started in the frame, that result belongs to the next document
     * and must not get into this one.
     *
     * @see {@link https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3623}
     *
     * @param details Details of the document whose content script has started.
     */
    public static handleUnreportedCommit(details: UnreportedCommitDetails): void {
        const {
            tabId,
            frameId,
            documentId,
            url,
        } = details;

        const frameContext = tabsApi.getFrameContext(tabId, frameId);

        if (frameContext?.committedDocumentId === documentId) {
            return;
        }

        if (!frameContext) {
            logger.debug(`[tsweb.WebRequestApi.handleUnreportedCommit]: no frame context for tabId ${tabId} and frameId ${frameId}, skipping the document ${documentId} with url ${url}`);
            return;
        }

        const frameUrl = frameContext.responseUrl ?? frameContext.url;

        if (!WebRequestApi.isSameDocumentUrl(frameUrl, url)) {
            logger.debug(`[tsweb.WebRequestApi.handleUnreportedCommit]: frame context of tabId ${tabId} and frameId ${frameId} describes ${frameUrl}, skipping the document ${documentId} with url ${url}`);
            return;
        }

        WebRequestApi.onCommitted({ ...details, timeStamp: Date.now() }, {
            documentId,
            // The browser reports a commit while the document loads, so the
            // service worker that gets the event is the one the document has
            // loaded under. A content script can report the commit to a
            // service worker that started after that: such a service worker
            // has seen no navigation request of the frame.
            preExistingDocument: frameContext.requestId === undefined,
        });
    }

    /**
     * Checks whether two URLs point to the same document.
     *
     * The URLs are compared the way a navigation request shows them. The
     * fragment is not a part of the request, so it is dropped. A request URL
     * is cut to {@link MAX_URL_LENGTH}, while a document reports its full
     * URL, so both are cut.
     *
     * @param firstUrl First URL.
     * @param secondUrl Second URL.
     *
     * @returns True if the URLs point to the same document.
     */
    private static isSameDocumentUrl(firstUrl: string, secondUrl: string): boolean {
        const FRAGMENT_SEPARATOR = '#';

        const getRequestUrl = (url: string): string => {
            const [urlWithoutFragment = ''] = url.split(FRAGMENT_SEPARATOR, 1);

            return urlWithoutFragment.slice(0, MAX_URL_LENGTH);
        };

        return getRequestUrl(firstUrl) === getRequestUrl(secondUrl);
    }

    /**
     * On WebNavigation.onCommitted event we will try to inject scripts into tab.
     *
     * The commit of a document is also reported by its content script, see
     * {@link WebRequestApi.handleUnreportedCommit}. A document is handled
     * once: the report that comes second does nothing.
     *
     * @param details Navigation event details.
     * @param unreportedCommit Set when the content script reports the commit.
     * The browser passes only the event details, so for its event the scripts
     * are injected into the document the frame shows at the moment of
     * injection, which is the committed one.
     */
    private static onCommitted(details: CommitDetails, unreportedCommit?: UnreportedCommitInjection): void {
        const {
            tabId,
            frameId,
            documentId,
            url,
            timeStamp,
            documentLifecycle,
        } = details;

        /**
         * A prerendered main frame belongs to a hidden document: `handleFrame`
         * skips its cosmetic recalculation, so updating the frame context here
         * would drop the visible document's prepared state and leave it without
         * cosmetics if the prerender is discarded. Mirrors the prerender
         * guards in `onBeforeRequest` and `onBeforeNavigate`.
         *
         * Only the main frame is skipped: activation recommits the main frame
         * but not an iframe that already committed during the prerender, so a
         * skipped iframe would never receive its cosmetics.
         */
        if (frameId === MAIN_FRAME_ID && documentLifecycle === DocumentLifecycle.Prerender) {
            return;
        }

        const frameContext = tabsApi.getFrameContext(tabId, frameId);

        if (documentId && frameContext?.committedDocumentId === documentId) {
            return;
        }

        if (unreportedCommit) {
            logger.debug(`[tsweb.WebRequestApi.onCommitted]: the browser has not reported the commit of the document ${unreportedCommit.documentId} in tabId ${tabId} and frameId ${frameId}, handling it on the content script request`);
        }

        /**
         * A new document can be committed into a frame context that still
         * holds the previous document's data, so that data must be dropped and
         * the cosmetics recalculated for the committed document. Otherwise the
         * previous document's rules are injected into it.
         *
         * On a prerender activation Chrome fires `onBeforeNavigate` again in
         * frame 0 with the `active` lifecycle, so that path normally
         * precalculates the activated page. This branch covers the cases where
         * the precalculation was skipped: `onBeforeRequest` and
         * `onBeforeNavigate` skip a speculative main-frame request, and
         * `shouldSkipRecalculation` skips a navigation whose URL and timestamp
         * match the stored context.
         *
         * Keyed on the document only: a same-document navigation keeps the
         * document id, so the prepared result stays valid there, while a new
         * document whose URL equals the previous one is still detected.
         * Comparing the URLs would miss it, and the two values come from
         * different APIs (`webRequest` and `webNavigation`), so they are not
         * guaranteed to be equal anyway.
         *
         * Only a context that already belongs to a committed document can be
         * stale: `onBeforeNavigate` and a main-frame `onBeforeRequest` carry no
         * `documentId`, so an ordinary navigation must not count as a new
         * document here. Otherwise every frame precalculates a second time
         * right before the injection, and the main frame resets the tab's
         * blocked request counter again.
         */
        const isNewDocument = !!frameContext
            && frameContext.documentId !== undefined
            && frameContext.documentId !== documentId;

        /**
         * For a new document refresh the URL and the timestamp; for the same
         * document only the document id is updated.
         *
         * Nothing prepared for the previous document may survive into the new
         * one, so its prepared, matching and cosmetic results are dropped
         * here, even if the recalculation below bails out.
         */
        tabsApi.updateFrameContext(
            tabId,
            frameId,
            isNewDocument
                ? {
                    documentId,
                    committedDocumentId: documentId,
                    url,
                    timeStamp,
                    preparedCosmeticResult: undefined,
                    cosmeticResult: undefined,
                    matchingResult: undefined,
                }
                : { documentId, committedDocumentId: documentId },
        );

        if (WebRequestApi.isAssistantFrame(tabId, details)) {
            logger.debug(`[tsweb.WebRequestApi.onCommitted]: assistant frame detected, skipping cosmetics injection for tabId ${tabId} and frameId: ${frameId}`);
            return;
        }

        if (!CosmeticApi.shouldApplyCosmetics(tabId, details.url)) {
            logger.debug(`[tsweb.WebRequestApi.onCommitted]: Skipping cosmetics injection for background or extension page with tabId ${tabId}, frameId ${frameId} and url ${details.url}`);
            return;
        }

        // Cosmetics are never applied to assistant frames or extension pages,
        // so their frames must not be recalculated either: for the main frame
        // that would also reset the tab's blocked request counter.
        if (isNewDocument && frameContext) {
            CosmeticFrameProcessor.precalculateCosmetics({
                tabId,
                frameId,
                parentFrameId: details.parentFrameId ?? frameContext.parentFrameId,
                url,
                timeStamp,
                parentDocumentId: details.parentDocumentId,
                documentLifecycle: details.documentLifecycle,
            });
        }

        // Note: this is an async function, but we will not await it because
        // events do not support async listeners.
        CosmeticApi.applyCosmeticRules({
            tabId,
            frameId,
            shouldApplyCss: true,
            ...unreportedCommit,
        }).catch((e) => {
            logger.error('[tsweb.WebRequestApi.onCommitted]: error on cosmetics injection: ', e);
        });

        // A commit starts a new document even when `onBeforeNavigate` was
        // skipped: `shouldSkipRecalculation()` ignores a same-URL reload
        // within its threshold, and some browsers do not fire the event at
        // all (see the Edge Split Screen issue in `onBeforeNavigate`). Clear
        // the previous document's injection state, including the
        // failed-injection mark, before the injection for this document.
        if (frameId === MAIN_FRAME_ID) {
            removeParamInjectionService.invalidateTab(tabId);
        }

        removeParamInjectionService.injectRemoveParam(tabId, frameId, details.url)
            .catch((e: unknown) => {
                logger.error('[tsweb.WebRequestApi.onCommitted]: error after removeparam injection:', e);
            });
    }

    /**
     * Checks whether the frame is an assistant frame.
     *
     * Needed to prevent cosmetic rules injection into the assistant frame.
     *
     * @param tabId Tab id.
     * @param details Event details.
     *
     * @returns True if the frame is an assistant frame, false otherwise.
     */
    private static isAssistantFrame(
        tabId: number,
        details: CommonAssistantDetails,
    ): boolean {
        const tabContext = tabsApi.getTabContext(tabId);

        return CommonAssistant.isAssistantFrame(details, tabContext);
    }
}
