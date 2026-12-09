import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { ExtCssMarkersState } from '../../../../src/lib/common/cosmetic-api';
import { FilteringEventType } from '../../../../src/lib/common/filtering-log';
import { FrameType } from '../../../../src/lib/common/interfaces';
import { MESSAGE_HANDLER_NAME, MessageType } from '../../../../src/lib/common/message-constants';
import { appContext } from '../../../../src/lib/mv3/background/app-context';
import { CosmeticApi } from '../../../../src/lib/mv3/background/cosmetic-api';
import { DocumentApi } from '../../../../src/lib/mv3/background/document-api';
import { MessagesApi } from '../../../../src/lib/mv3/background/messages-api';
import { CookieFiltering } from '../../../../src/lib/mv3/background/services/cookie-filtering/cookie-filtering';

vi.mock('../../../../src/lib/mv3/background/engine-api', () => ({
    engineApi: {
        retrieveRuleText: vi.fn().mockReturnValue(null),
        retrieveOriginalRuleText: vi.fn().mockReturnValue(null),
    },
}));

vi.mock('../../../../src/lib/mv3/background/app-context', () => ({
    appContext: {
        isStorageInitialized: true,
        configuration: {
            settings: {
                collectStats: true,
            },
        },
    },
}));

vi.mock('../../../../src/lib/mv3/background/assistant', () => ({
    Assistant: {
        onCreateRule: { dispatch: vi.fn() },
    },
}));

vi.mock('../../../../src/lib/mv3/background/cosmetic-api', () => ({
    CosmeticApi: {
        getContentScriptData: vi.fn(),
        reapplyMarkedCosmeticData: vi.fn(),
        waitForPendingCssInjection: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../../src/lib/mv3/background/document-api', () => ({
    DocumentApi: {
        matchFrame: vi.fn(),
    },
}));

vi.mock('../../../../src/lib/mv3/background/services/cookie-filtering/cookie-filtering', () => ({
    CookieFiltering: {
        getBlockingRules: vi.fn().mockReturnValue([]),
    },
}));

const TAB_ID = 1;
const TAB_URL = 'https://example.com/page';
const FRAME_ID = 100;
const FRAME_URL = 'https://ads.example.org/widget';
const SENDER_URL = 'https://cdn.example.net/frame.html';

const PAYLOAD = [
    {
        filterId: 1,
        ruleIndex: 100,
        element: 'div[id^="div-gpt-ad"]',
    },
];

const DOCUMENT_ID = 'doc-1';

/**
 * Replaces the global chrome webNavigation frame lookup with a fresh mock.
 *
 * Sinon-chrome exposes the API members as getter-only (but configurable)
 * properties, so the property is redefined.
 *
 * @returns The getFrame mock.
 */
const resetGetFrame = (): ReturnType<typeof vi.fn> => {
    const getFrame = vi.fn();
    Object.defineProperty(chrome.webNavigation, 'getFrame', {
        configurable: true,
        value: getFrame,
    });
    return getFrame;
};

/**
 * Stubs the global chrome webNavigation frame lookup.
 *
 * @param frameType Frame type to resolve, or undefined to reject.
 *
 * @returns The getFrame mock.
 */
const stubGetFrame = (frameType?: string): ReturnType<typeof vi.fn> => {
    const getFrame = resetGetFrame();

    if (frameType === undefined) {
        getFrame.mockRejectedValue(new Error('cannot resolve frame'));
    } else {
        getFrame.mockResolvedValue({
            documentId: DOCUMENT_ID,
            documentLifecycle: 'active',
            frameType,
        });
    }

    return getFrame;
};

/**
 * Creates a minimal sender object for the css hits stats message.
 *
 * @param frameId Frame id of the sender.
 * @param url Url of the sender document.
 *
 * @returns Message sender mock.
 */
const createSender = (frameId?: number, url?: string): any => ({
    tab: { id: TAB_ID },
    frameId,
    url,
});

describe('MessagesApi', () => {
    describe('handleGetCollectHitStats', () => {
        it('returns the configured collectStats value', async () => {
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
                getTabContext: vi.fn().mockReturnValue({
                    info: { url: TAB_URL },
                    mainFrameRule: { isFilteringDisabled: () => false },
                }),
            };
            const messagesApi = new MessagesApi({} as any, tabsApi as any, {} as any);

            const result = await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCollectHitStats,
                payload: null,
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
            } as any);

            expect(tabsApi.createTabContextIfNotExists).toHaveBeenCalledWith(TAB_ID, TAB_URL);
            // The navigation handler owns mainFrameRule. Rematching it from
            // the tab URL can restore a stale allowlist rule.
            expect(tabsApi.updateTabMainFrameRule).not.toHaveBeenCalled();
            expect(result).toBe(true);
        });

        it('returns null when the tab context is unknown', async () => {
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
                getTabContext: vi.fn().mockReturnValue(undefined),
            };
            const messagesApi = new MessagesApi({} as any, tabsApi as any, {} as any);

            const result = await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCollectHitStats,
                payload: null,
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
            } as any);

            expect(result).toBeNull();
        });

        it('returns false for an allowlisted tab', async () => {
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
                getTabContext: vi.fn().mockReturnValue({
                    info: { url: TAB_URL },
                    mainFrameRule: { isFilteringDisabled: () => true },
                }),
            };
            const messagesApi = new MessagesApi({} as any, tabsApi as any, {} as any);

            const result = await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCollectHitStats,
                payload: null,
            }, createSender(0));

            expect(result).toBe(false);
        });
    });

    describe('handleGetCosmeticData', () => {
        beforeEach(() => {
            vi.mocked(CosmeticApi.getContentScriptData).mockReset();
            vi.mocked(CosmeticApi.reapplyMarkedCosmeticData).mockReset();
            vi.mocked(CosmeticApi.waitForPendingCssInjection).mockReset();
        });

        it('does not rematch the main frame rule from the stale tab url', async () => {
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
            };
            const data = {
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: null,
                nativeCssSelectors: null,
            };
            vi.mocked(CosmeticApi.getContentScriptData).mockReturnValue(data);
            let resolveWait!: () => void;
            const waitPromise = new Promise<void>((resolve) => {
                resolveWait = resolve;
            });
            vi.mocked(CosmeticApi.waitForPendingCssInjection).mockReturnValue(waitPromise);
            const messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                {} as any,
            );

            const resultPromise = messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCosmeticData,
                payload: { documentUrl: TAB_URL },
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
                frameId: 0,
            } as any);

            await Promise.resolve();

            expect(CosmeticApi.getContentScriptData).not.toHaveBeenCalled();
            expect(CosmeticApi.waitForPendingCssInjection).toHaveBeenCalledWith(
                TAB_ID,
                0,
                undefined,
            );

            resolveWait();
            const result = await resultPromise;

            expect(result).toBe(data);
            expect(tabsApi.createTabContextIfNotExists).toHaveBeenCalledWith(TAB_ID, TAB_URL);
            expect(tabsApi.updateTabMainFrameRule).not.toHaveBeenCalled();
            expect(CosmeticApi.getContentScriptData).toHaveBeenCalledWith(TAB_URL, TAB_ID, 0, undefined);
        });

        it('waits for the pending injection before reapply', async () => {
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
            };
            const data = {
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: null,
                nativeCssSelectors: null,
            };
            vi.mocked(CosmeticApi.reapplyMarkedCosmeticData).mockResolvedValue(data);
            let resolveWait!: () => void;
            const waitPromise = new Promise<void>((resolve) => {
                resolveWait = resolve;
            });
            vi.mocked(CosmeticApi.waitForPendingCssInjection).mockReturnValue(waitPromise);
            const messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                {} as any,
            );

            const resultPromise = messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCosmeticData,
                payload: {
                    documentUrl: TAB_URL,
                    reapplyHits: true,
                },
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
                frameId: 0,
                documentId: 'document-1',
            } as any);

            await Promise.resolve();

            expect(CosmeticApi.reapplyMarkedCosmeticData).not.toHaveBeenCalled();
            // The wait must look for the injection of the document the request
            // came from, not the one the frame context holds now.
            expect(CosmeticApi.waitForPendingCssInjection).toHaveBeenCalledWith(
                TAB_ID,
                0,
                'document-1',
            );

            resolveWait();
            const result = await resultPromise;

            expect(result).toBe(data);
            // The re-apply is bound to the document the request came from, so
            // a navigation that already replaced the frame context cannot
            // redirect the marked rules.
            expect(CosmeticApi.reapplyMarkedCosmeticData).toHaveBeenCalledWith(
                TAB_URL,
                TAB_ID,
                0,
                undefined,
                'document-1',
            );
            expect(tabsApi.updateTabMainFrameRule).not.toHaveBeenCalled();
        });

        it('passes the outermost frame sender context for document-level queries', async () => {
            stubGetFrame('outermost_frame');
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
            };
            vi.mocked(CosmeticApi.getContentScriptData).mockReturnValue({
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: null,
                nativeCssSelectors: null,
            });
            vi.mocked(CosmeticApi.waitForPendingCssInjection).mockResolvedValue(undefined);
            const messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                {} as any,
            );

            await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCosmeticData,
                payload: { documentUrl: TAB_URL },
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
                // A prerendered main frame can have a non-zero frame id.
                frameId: 1234,
                documentId: DOCUMENT_ID,
            } as any);

            expect(chrome.webNavigation.getFrame).toHaveBeenCalledWith({
                tabId: TAB_ID,
                documentId: DOCUMENT_ID,
            });
            expect(CosmeticApi.getContentScriptData).toHaveBeenCalledWith(
                TAB_URL,
                TAB_ID,
                1234,
                expect.objectContaining({
                    frameType: FrameType.OutermostFrame,
                    matchFrameRule: expect.any(Function),
                }),
            );

            // The resolved rule matcher must delegate to the document API.
            const options = vi.mocked(CosmeticApi.getContentScriptData).mock.calls[0][3];
            options?.matchFrameRule?.(TAB_URL);
            expect(DocumentApi.matchFrame).toHaveBeenCalledWith(TAB_URL);
        });

        it('passes the outermost frame sender context for a reapply query', async () => {
            stubGetFrame('outermost_frame');
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
            };
            vi.mocked(CosmeticApi.reapplyMarkedCosmeticData).mockReturnValue(Promise.resolve({
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: null,
                nativeCssSelectors: null,
            }));
            vi.mocked(CosmeticApi.waitForPendingCssInjection).mockResolvedValue(undefined);
            const messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                {} as any,
            );

            await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCosmeticData,
                payload: {
                    documentUrl: TAB_URL,
                    reapplyHits: true,
                },
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
                frameId: 0,
                documentId: DOCUMENT_ID,
            } as any);

            expect(CosmeticApi.reapplyMarkedCosmeticData).toHaveBeenCalledWith(
                TAB_URL,
                TAB_ID,
                0,
                expect.objectContaining({
                    frameType: FrameType.OutermostFrame,
                    matchFrameRule: expect.any(Function),
                }),
                DOCUMENT_ID,
            );
        });

        it('omits the sender context for a sub-frame sender', async () => {
            stubGetFrame('sub_frame');
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
            };
            vi.mocked(CosmeticApi.getContentScriptData).mockReturnValue({
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: null,
                nativeCssSelectors: null,
            });
            vi.mocked(CosmeticApi.waitForPendingCssInjection).mockResolvedValue(undefined);
            const messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                {} as any,
            );

            await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCosmeticData,
                payload: { documentUrl: SENDER_URL },
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
                frameId: FRAME_ID,
                documentId: DOCUMENT_ID,
            } as any);

            expect(CosmeticApi.getContentScriptData).toHaveBeenCalledWith(
                SENDER_URL,
                TAB_ID,
                FRAME_ID,
                undefined,
            );
        });

        it('omits the sender context when the document id is unknown', async () => {
            resetGetFrame();
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
            };
            vi.mocked(CosmeticApi.getContentScriptData).mockReturnValue({
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: null,
                nativeCssSelectors: null,
            });
            vi.mocked(CosmeticApi.waitForPendingCssInjection).mockResolvedValue(undefined);
            const messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                {} as any,
            );

            await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCosmeticData,
                payload: { documentUrl: TAB_URL },
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
                frameId: 0,
            } as any);

            expect(chrome.webNavigation.getFrame).not.toHaveBeenCalled();
            expect(CosmeticApi.getContentScriptData).toHaveBeenCalledWith(
                TAB_URL,
                TAB_ID,
                0,
                undefined,
            );
        });

        it('omits the sender context when the frame cannot be resolved', async () => {
            stubGetFrame(undefined);
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
            };
            vi.mocked(CosmeticApi.getContentScriptData).mockReturnValue({
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: null,
                nativeCssSelectors: null,
            });
            vi.mocked(CosmeticApi.waitForPendingCssInjection).mockResolvedValue(undefined);
            const messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                {} as any,
            );

            await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCosmeticData,
                payload: { documentUrl: TAB_URL },
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
                frameId: 0,
                documentId: DOCUMENT_ID,
            } as any);

            expect(CosmeticApi.getContentScriptData).toHaveBeenCalledWith(
                TAB_URL,
                TAB_ID,
                0,
                undefined,
            );
        });

        it('resolves the cookie rules with the document-level sender context', async () => {
            stubGetFrame('outermost_frame');
            const tabsApi = {
                createTabContextIfNotExists: vi.fn(),
                updateTabMainFrameRule: vi.fn(),
            };
            const messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                {} as any,
            );

            await messagesApi.handleMessage({
                handlerName: MESSAGE_HANDLER_NAME,
                type: MessageType.GetCookieRules,
                payload: { documentUrl: TAB_URL },
            }, {
                tab: { id: TAB_ID, url: TAB_URL },
                frameId: 0,
                documentId: DOCUMENT_ID,
            } as any);

            expect(CookieFiltering.getBlockingRules).toHaveBeenCalledWith(
                TAB_URL,
                TAB_ID,
                0,
                expect.objectContaining({
                    frameType: FrameType.OutermostFrame,
                    matchFrameRule: expect.any(Function),
                }),
            );
        });
    });

    describe('handleSaveCssHitsStats', () => {
        let publishEvent: ReturnType<typeof vi.fn>;
        let getTabFrame: ReturnType<typeof vi.fn>;
        let tabContext: {
            info: { url: string };
            mainFrameRule?: { isFilteringDisabled: () => boolean };
        };
        let messagesApi: MessagesApi;

        const createMessage = (): {
            handlerName: string;
            type: MessageType;
            payload: typeof PAYLOAD;
        } => ({
            handlerName: MESSAGE_HANDLER_NAME,
            type: MessageType.SaveCssHitsStats,
            payload: PAYLOAD,
        });

        beforeEach(() => {
            publishEvent = vi.fn();
            getTabFrame = vi.fn();
            tabContext = { info: { url: TAB_URL } };

            const tabsApi = {
                getTabContext: vi.fn((): typeof tabContext => tabContext),
                getTabFrame,
            };

            const filteringLog = { publishEvent };

            messagesApi = new MessagesApi(
                { isStarted: true } as any,
                tabsApi as any,
                filteringLog as any,
            );
        });

        it('uses tab url for hits from the main frame', async () => {
            const result = await messagesApi.handleMessage(
                createMessage() as any,
                createSender(0),
            );

            expect(result).toBe(true);
            expect(getTabFrame).not.toHaveBeenCalled();
            expect(publishEvent).toHaveBeenCalledWith(expect.objectContaining({
                type: FilteringEventType.ApplyCosmeticRule,
                data: expect.objectContaining({
                    frameUrl: TAB_URL,
                    frameDomain: 'example.com',
                }),
            }));
        });

        it('uses frame url for hits from a subframe', async () => {
            getTabFrame.mockReturnValue({ url: FRAME_URL });

            const result = await messagesApi.handleMessage(
                createMessage() as any,
                createSender(FRAME_ID),
            );

            expect(result).toBe(true);
            expect(getTabFrame).toHaveBeenCalledWith(TAB_ID, FRAME_ID);
            expect(publishEvent).toHaveBeenCalledWith(expect.objectContaining({
                type: FilteringEventType.ApplyCosmeticRule,
                data: expect.objectContaining({
                    frameUrl: FRAME_URL,
                    // tldts getDomain returns the registrable domain
                    frameDomain: 'example.org',
                }),
            }));
        });

        it('falls back to sender url when frame data is missing', async () => {
            getTabFrame.mockReturnValue(null);

            const result = await messagesApi.handleMessage(
                createMessage() as any,
                createSender(FRAME_ID, SENDER_URL),
            );

            expect(result).toBe(true);
            expect(publishEvent).toHaveBeenCalledWith(expect.objectContaining({
                type: FilteringEventType.ApplyCosmeticRule,
                data: expect.objectContaining({
                    frameUrl: SENDER_URL,
                    frameDomain: 'example.net',
                }),
            }));
        });

        it('falls back to tab url when frame data and sender url are missing', async () => {
            getTabFrame.mockReturnValue(null);

            const result = await messagesApi.handleMessage(
                createMessage() as any,
                createSender(FRAME_ID),
            );

            expect(result).toBe(true);
            expect(publishEvent).toHaveBeenCalledWith(expect.objectContaining({
                type: FilteringEventType.ApplyCosmeticRule,
                data: expect.objectContaining({
                    frameUrl: TAB_URL,
                    frameDomain: 'example.com',
                }),
            }));
        });

        it('drops hits after collection is disabled', async () => {
            // The marked ExtendedCss rules stay in the page, so the injected
            // function keeps reporting after the setting changes.
            appContext.configuration!.settings.collectStats = false;

            try {
                const result = await messagesApi.handleMessage(
                    createMessage() as any,
                    createSender(0),
                );

                expect(result).toBe(false);
                expect(publishEvent).not.toHaveBeenCalled();
            } finally {
                appContext.configuration!.settings.collectStats = true;
            }
        });

        it('drops hits for an allowlisted document', async () => {
            tabContext.mainFrameRule = { isFilteringDisabled: (): boolean => true };

            const result = await messagesApi.handleMessage(
                createMessage() as any,
                createSender(0),
            );

            expect(result).toBe(false);
            expect(publishEvent).not.toHaveBeenCalled();
        });

        it('keeps hits when the configuration is not available yet', async () => {
            const { configuration } = appContext;
            appContext.configuration = undefined;

            try {
                const result = await messagesApi.handleMessage(
                    createMessage() as any,
                    createSender(0),
                );

                // Startup hits must not be lost while the configuration loads.
                expect(result).toBe(true);
                expect(publishEvent).toHaveBeenCalledTimes(PAYLOAD.length);
            } finally {
                appContext.configuration = configuration;
            }
        });

        it('uses sender url for hits from a prerendered main document', async () => {
            stubGetFrame('outermost_frame');
            getTabFrame.mockReturnValue({ url: FRAME_URL });

            const result = await messagesApi.handleMessage(
                createMessage() as any,
                {
                    ...createSender(1234, SENDER_URL),
                    documentId: DOCUMENT_ID,
                },
            );

            expect(result).toBe(true);
            // A prerendered main document can report a non-zero frame id
            // that even has a tracked frame record of the previous page.
            // Its hits must be attributed to the document's own url.
            expect(getTabFrame).not.toHaveBeenCalled();
            expect(publishEvent).toHaveBeenCalledWith(expect.objectContaining({
                type: FilteringEventType.ApplyCosmeticRule,
                data: expect.objectContaining({
                    frameUrl: SENDER_URL,
                    frameDomain: 'example.net',
                }),
            }));
        });
    });
});
