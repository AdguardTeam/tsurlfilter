import { getDomain } from 'tldts';
import type browser from 'webextension-polyfill';

import { isCollectStatsEnabledForDocument } from '../../common/collect-hit-stats';
import { MAIN_FRAME_ID } from '../../common/constants';
import { type CookieRule } from '../../common/content-script/cookie-controller';
import { type ContentScriptCosmeticData } from '../../common/cosmetic-api';
import { defaultFilteringLog, FilteringEventType, type FilteringLog } from '../../common/filtering-log';
import { FrameType, type MatchQuery } from '../../common/interfaces';
import {
    getAssistantCreateRulePayloadValidator,
    getCookieRulesPayloadValidator,
    getCosmeticDataPayloadValidator,
    getSaveCookieLogEventPayloadValidator,
    type Message,
    messageValidator,
} from '../../common/message';
import { MessageType } from '../../common/message-constants';
import { ContentType } from '../../common/request-type';
import { type CreateFrameMatchQueryOptions } from '../../common/utils/create-frame-match-query';
import { getSenderFrameId } from '../../common/utils/get-sender-frame-id';
import { isEmptySrcFrame } from '../../common/utils/is-empty-src-frame';
import { logger } from '../../common/utils/logger';
import { nanoid } from '../../common/utils/nanoid';
import { getRuleTextsByIndex } from '../../common/utils/rule-text-provider';
import { toCookieRule } from '../../common/utils/to-cookie-rule';
import { type TabsApi } from '../tabs/tabs-api';

import { type TsWebExtension } from './app';
import { appContext } from './app-context';
import { Assistant } from './assistant';
import { CosmeticApi } from './cosmetic-api';
import { DocumentApi } from './document-api';
import { engineApi } from './engine-api';
import { CookieFiltering } from './services/cookie-filtering/cookie-filtering';
import { WebNavigationApi } from './web-navigation-api';
import { WebRequestApi } from './web-request-api';

export type ContentScriptCookieRulesData = {
    /**
     * Is app started.
     */
    isAppStarted: boolean;

    /**
     * Cookie rules to apply.
     */
    cookieRules: CookieRule[] | undefined;
};

/**
 * MessageApi knows how to handle {@link Message}.
 * It is used to communicate with content scripts.
 *
 * TODO: Move to common folder.
 */
export class MessagesApi {
    /**
     * Creates new {@link MessagesApi}.
     *
     * @param tsWebExtension Current {@link TsWebExtension} app.
     * @param tabsApi Tabs API.
     * @param filteringLog Filtering log.
     *
     * @returns New {@link MessagesApi} handler.
     */
    constructor(
        private readonly tsWebExtension: TsWebExtension,
        private readonly tabsApi: TabsApi,
        private readonly filteringLog: FilteringLog,

    ) {
        this.handleMessage = this.handleMessage.bind(this);
    }

    /**
     * Handles message with {@link MessageType}.
     *
     * @param message Message.
     * @param sender Sender of message.
     *
     * @returns Data according to the received message.
     */
    public async handleMessage(
        message: Message,
        sender: browser.Runtime.MessageSender,
    ): Promise<unknown> {
        logger.trace('[tsweb.MessagesApi.handleMessage]: received: ', message);

        try {
            message = messageValidator.parse(message);
        } catch (e) {
            logger.error('[tsweb.MessagesApi.handleMessage]: cannot parse message: ', message);
            // Ignore this message
            return undefined;
        }

        const { type } = message;
        switch (type) {
            case MessageType.GetCosmeticData: {
                return this.handleGetCosmeticData(sender, message.payload);
            }
            case MessageType.AssistantCreateRule: {
                return this.handleAssistantCreateRuleMessage(
                    sender,
                    message.payload,
                );
            }
            case MessageType.GetCookieRules: {
                return this.getCookieRules(
                    sender,
                    message.payload,
                );
            }
            case MessageType.SaveCookieLogEvent: {
                return MessagesApi.handleSaveCookieLogEvent(
                    sender,
                    message.payload,
                );
            }
            case MessageType.SaveCssHitsStats: {
                return this.handleSaveCssHitsStats(sender, message.payload);
            }
            case MessageType.GetCollectHitStats: {
                return this.handleGetCollectHitStats(sender);
            }
            default: {
                logger.error('[tsweb.MessagesApi.handleMessage]: did not found handler for message');
            }
        }

        return undefined;
    }

    /**
     * Handles a request for the current hit stats collection state.
     *
     * @param sender Message sender.
     *
     * @returns Whether CSS hits must be collected for the sender frame, or
     * `null` if the app is not configured yet.
     */
    private handleGetCollectHitStats(
        sender: browser.Runtime.MessageSender,
    ): boolean | null {
        const collectStats = appContext.configuration?.settings.collectStats;
        if (collectStats === undefined) {
            return null;
        }

        const tabId = sender.tab?.id;
        if (typeof tabId !== 'number') {
            return null;
        }

        if (sender.tab?.url) {
            this.tabsApi.createTabContextIfNotExists(tabId, sender.tab.url);
        }

        const tabContext = this.tabsApi.getTabContext(tabId);
        if (!tabContext) {
            return null;
        }

        return isCollectStatsEnabledForDocument(collectStats, tabContext.mainFrameRule);
    }

    /**
     * Resolves options for {@link createFrameMatchQuery} from a
     * content-script message sender.
     *
     * `Runtime.MessageSender` does not carry the frame type, so it is looked
     * up from `webNavigation.getFrame` by the sender document ID
     * (Chrome 106+). A document-level sender — the outermost frame of its
     * document tree — must be classified by its own document URL: the tab
     * context still describes the tab's active main frame while a
     * speculative (prerendered) document loads in the same tab, which
     * otherwise pairs the query with a stale frame rule and hides the
     * document-level allowlist.
     *
     * When the frame cannot be resolved, the options are omitted and the
     * match query keeps the legacy tab-context-based classification.
     *
     * @param tabId Tab ID of the sender.
     * @param sender Content-script message sender.
     *
     * @returns Match query options, or undefined when the frame type cannot
     * be resolved or is not the outermost frame.
     */
    // eslint-disable-next-line class-methods-use-this
    private async getFrameMatchQueryOptions(
        tabId: number,
        sender: browser.Runtime.MessageSender,
    ): Promise<CreateFrameMatchQueryOptions | undefined> {
        const { documentId } = sender;

        if (!documentId) {
            return undefined;
        }

        let frameType: string | undefined;

        try {
            // The document ID alone identifies the document: a prerendered
            // main frame can report a non-zero frame ID while prerendering
            // and become frame 0 on activation, and `getFrame` validates a
            // provided frame ID against the document's current frame ID.
            const frame = await WebNavigationApi.getFrame({
                tabId,
                documentId,
            });

            frameType = frame?.frameType;
        } catch (e) {
            logger.debug('[tsweb.MessagesApi.getFrameMatchQueryOptions]: cannot resolve the sender frame: ', e);
            return undefined;
        }

        if (frameType !== FrameType.OutermostFrame) {
            return undefined;
        }

        return {
            frameType: FrameType.OutermostFrame,
            matchFrameRule: (frameUrl) => DocumentApi.matchFrame(frameUrl),
        };
    }

    /**
     * Handles get cosmetic message.
     *
     * @param sender Tab which sent message.
     * @param payload Message payload.
     *
     * @returns Content script data for applying cosmetic rules or null if no data.
     */
    private async handleGetCosmeticData(
        sender: browser.Runtime.MessageSender,
        payload?: unknown,
    ): Promise<ContentScriptCosmeticData | undefined> {
        logger.trace('[tsweb.MessagesApi.handleGetCosmeticData]: received call: ', payload);
        if (!payload || !sender?.tab?.id) {
            return undefined;
        }

        if (!this.tsWebExtension.isStarted) {
            logger.debug('[tsweb.MessagesApi.handleGetCosmeticData]: tswebextension is not started.');
            return undefined;
        }

        const res = getCosmeticDataPayloadValidator.safeParse(payload);
        if (!res.success) {
            logger.error('[tsweb.MessagesApi.handleGetCosmeticData]: cannot parse payload: ', payload, res.error);
            return undefined;
        }

        const tabId = sender.tab?.id;
        const frameId = getSenderFrameId(sender);

        if (sender.tab.url) {
            this.tabsApi.createTabContextIfNotExists(tabId, sender.tab.url);
        }

        // The content script runs in a committed document. If the browser has
        // not reported this commit, cosmetic rules are injected from here.
        // It goes before the wait below: when hit stats are collected, the
        // wait covers this injection too.
        // A request to re-apply hits comes from a document that has been
        // running for a while, so it does not report a commit.
        if (sender.documentId && !res.data.reapplyHits) {
            WebRequestApi.handleUnreportedCommit({
                tabId,
                frameId,
                documentId: sender.documentId,
                url: res.data.documentUrl,
            });
        }

        await CosmeticApi.waitForPendingCssInjection(tabId, frameId, sender.documentId);

        const options = await this.getFrameMatchQueryOptions(tabId, sender);

        if (res.data.reapplyHits) {
            return CosmeticApi.reapplyMarkedCosmeticData(
                res.data.documentUrl,
                tabId,
                frameId,
                options,
                sender.documentId,
            );
        }

        return CosmeticApi.getContentScriptData(res.data.documentUrl, tabId, frameId, options);
    }

    /**
     * Handles message with new rule from assistant content script.
     *
     * @param sender An object containing information about the script context
     * that sent a message or request.
     * @param payload Object with rules text.
     *
     * @returns False if it cannot process the created rule,
     * or true for successful processing.
     */
    // eslint-disable-next-line class-methods-use-this
    private handleAssistantCreateRuleMessage(
        sender: browser.Runtime.MessageSender,
        payload?: unknown,
    ): boolean {
        if (!payload || !sender?.tab?.id) {
            return false;
        }

        const res = getAssistantCreateRulePayloadValidator.safeParse(payload);
        if (!res.success) {
            return false;
        }

        const { ruleText } = res.data;

        Assistant.onCreateRule.dispatch(ruleText);

        return true;
    }

    /**
     * Returns cookie rules data for content script.
     *
     * @param sender Tab, which sent message.
     * @param payload Message payload.
     *
     * @returns Cookie rules data.
     */
    private async getCookieRules(
        sender: browser.Runtime.MessageSender,
        payload?: unknown,
    ): Promise<ContentScriptCookieRulesData | undefined> {
        logger.trace('[tsweb.MessagesApi.getCookieRules]: received call: ', payload);

        const { isStorageInitialized } = appContext;

        const data: ContentScriptCookieRulesData = {
            isAppStarted: false,
            cookieRules: [],
        };

        // if storage is not initialized, then app is not ready yet.
        if (!isStorageInitialized || !this.tsWebExtension.isStarted) {
            return data;
        }

        const res = getCookieRulesPayloadValidator.safeParse(payload);
        if (!res.success) {
            // this log message is added here as error for faster identification of the issue
            logger.error('[tsweb.MessagesApi.getCookieRules]: cannot parse payload: ', payload, res.error);
            return undefined;
        }

        const { documentUrl } = res.data;

        if (isEmptySrcFrame(documentUrl)) {
            logger.debug('[tsweb.MessagesApi.getCookieRules]: frame has empty src');
            return undefined;
        }

        const tabId = sender.tab?.id;
        if (tabId === undefined) {
            logger.debug('[tsweb.MessagesApi.getCookieRules]: tabId is undefined');
            return undefined;
        }

        data.isAppStarted = true;

        const frameId = getSenderFrameId(sender);

        const cookieRules = CookieFiltering.getBlockingRules(
            documentUrl,
            tabId,
            frameId,
            await this.getFrameMatchQueryOptions(tabId, sender),
        );

        data.cookieRules = cookieRules.map(toCookieRule);

        return data;
    }

    /**
     * Handle message about saving css hits stats.
     *
     * @param sender Tab, which sent message.
     * @param payload Message payload.
     *
     * @returns True if stats was saved.
     */
    private async handleSaveCssHitsStats(
        sender: browser.Runtime.MessageSender,
        // TODO add payload type
        payload?: any,
    ): Promise<boolean> {
        if (!payload || !sender?.tab?.id) {
            return false;
        }

        const tabId = sender.tab.id;

        const tabContext = this.tabsApi.getTabContext(tabId);

        if (!tabContext?.info.url) {
            return false;
        }

        /**
         * The marked ExtendedCss rules stay in the page after collection is
         * disabled: the injected function has no pause channel, so it keeps
         * reporting. Drop its hits here instead of publishing them.
         *
         * A hit dropped here stays counted in the page payload: the injected
         * function already marked the element-and-rule pair, so it is not
         * replayed when collection is enabled later. Collection off means not
         * collected.
         */
        const collectStats = appContext.configuration?.settings.collectStats;
        if (collectStats === false) {
            return false;
        }

        const frameId = getSenderFrameId(sender);

        let { url } = tabContext.info;
        let frameRule: MatchQuery['frameRule'] = tabContext.mainFrameRule;

        const options = await this.getFrameMatchQueryOptions(tabId, sender);

        if (options?.frameType === FrameType.OutermostFrame) {
            // A prerendered main document is not the tab context main frame
            // yet: the tab context still describes the previous page.
            // Attribute the hits of such a document to its own URL and rule.
            if (sender.url) {
                url = sender.url;
            }
            frameRule = options.matchFrameRule(url);
        } else if (frameId !== MAIN_FRAME_ID) {
            const frameUrl = this.tabsApi.getTabFrame(tabId, frameId)?.url ?? sender.url;

            if (frameUrl) {
                url = frameUrl;
            }
        }

        if (collectStats !== undefined
            && !isCollectStatsEnabledForDocument(collectStats, frameRule)
        ) {
            return false;
        }

        let published = false;

        for (let i = 0; i < payload.length; i += 1) {
            const stat = payload[i];

            // Retrieve rule texts for content script cosmetic events
            const { appliedRuleText, originalRuleText } = getRuleTextsByIndex(
                stat.filterId,
                stat.ruleIndex,
                engineApi,
            );

            this.filteringLog.publishEvent({
                type: FilteringEventType.ApplyCosmeticRule,
                data: {
                    tabId,
                    eventId: nanoid(),
                    filterId: stat.filterId,
                    ruleIndex: stat.ruleIndex,
                    appliedRuleText,
                    originalRuleText,
                    element: stat.element,
                    frameUrl: url,
                    frameDomain: getDomain(url) as string,
                    requestType: ContentType.Document,
                    timestamp: Date.now(),
                    cssRule: true,
                    scriptRule: false,
                    contentRule: false,
                },
            });
            published = true;
        }

        return published;
    }

    /**
     * Calls filtering to add an event from cookie-controller content-script.
     *
     * @param sender Tab which sent the message.
     * @param payload Message payload.
     *
     * @returns True if event was published to filtering log.
     */
    private static handleSaveCookieLogEvent(
        sender: browser.Runtime.MessageSender,
        payload?: unknown,
    ): boolean {
        if (!payload || !sender?.tab?.id) {
            return false;
        }

        const res = getSaveCookieLogEventPayloadValidator.safeParse(payload);
        if (!res.success) {
            return false;
        }

        const { data } = res;

        // For content script events, retrieve rule texts from engine if rule has valid index
        const { appliedRuleText, originalRuleText } = getRuleTextsByIndex(
            data.filterId,
            data.ruleIndex,
            engineApi,
        );

        defaultFilteringLog.publishEvent({
            type: FilteringEventType.Cookie,
            data: {
                eventId: nanoid(),
                tabId: sender.tab.id,
                cookieName: data.cookieName,
                frameDomain: data.cookieDomain,
                cookieValue: data.cookieValue,
                filterId: data.filterId,
                ruleIndex: data.ruleIndex,
                appliedRuleText,
                originalRuleText,
                isModifyingCookieRule: false,
                requestThirdParty: data.thirdParty,
                timestamp: Date.now(),
                requestType: ContentType.Cookie,
                isAllowlist: data.isAllowlist,
                isImportant: data.isImportant,
                isDocumentLevel: data.isDocumentLevel,
                isCsp: data.isCsp,
                isCookie: data.isCookie,
                advancedModifier: data.advancedModifier,
            },
        });

        return true;
    }
}
