import browser from 'sinon-chrome';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { type WebNavigation, type WebRequest } from 'webextension-polyfill';

import { HTTPMethod, MatchingResult } from '@adguard/tsurlfilter';
import { RequestType } from '@adguard/tsurlfilter/es/request-type';

import { MAIN_FRAME_ID, NO_PARENT_FRAME_ID } from '../../../../src/lib/common/constants';
import { DocumentLifecycle } from '../../../../src/lib/common/interfaces';
import { ContentType } from '../../../../src/lib/common/request-type';
import { logger } from '../../../../src/lib/common/utils/logger';
import {
    canvasInjection,
    cosmeticFrameProcessor,
    engineApi,
    removeHeadersService,
    removeParamInjectionService,
    tabsApi,
} from '../../../../src/lib/mv2/background/api';
import { CosmeticApi } from '../../../../src/lib/mv2/background/cosmetic-api';
import {
    type OnBeforeRequestDetailsType,
    RequestEvents,
} from '../../../../src/lib/mv2/background/request/events/request-events';
import {
    type RequestContext,
    RequestContextState,
    requestContextStorage,
} from '../../../../src/lib/mv2/background/request/request-context-storage';
import { FrameMV2 } from '../../../../src/lib/mv2/background/tabs/frame';
import { browserDetectorMV2 } from '../../../../src/lib/mv2/background/utils/browser-detector';
import { WebRequestApi } from '../../../../src/lib/mv2/background/web-request-api';
import { createNetworkRule } from '../../../helpers/rule-creator';

vi.mock('../../../../src/lib/mv2/background/api');

describe('web request api', () => {
    beforeEach(() => {
        // The automock returns `undefined`, while the real injection service
        // always returns a promise that `onCommitted` attaches a catch to.
        vi.mocked(removeParamInjectionService.injectRemoveParam).mockResolvedValue(undefined);
        // The call-order assertion below needs a fresh order per test.
        vi.mocked(removeParamInjectionService.injectRemoveParam).mockClear();
        vi.mocked(removeParamInjectionService.invalidateTab).mockClear();
    });

    describe('onBeforeRequest', () => {
        it('marks a replaced document context as awaiting its commit', () => {
            const context = {
                requestType: RequestType.Document,
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                requestUrl: 'https://example.com/file.zip',
                referrerUrl: 'https://example.com/',
                eventId: 'event-id',
                requestId: 'request-id',
                state: RequestContextState.BeforeRequest,
                contentType: ContentType.Document,
                timestamp: Date.now(),
                thirdParty: false,
                method: HTTPMethod.GET,
                requestFrameId: MAIN_FRAME_ID,
            } as RequestContext;

            const details = {
                parentFrameId: NO_PARENT_FRAME_ID,
                documentId: 'document-id',
                documentLifecycle: DocumentLifecycle.Active,
            } as OnBeforeRequestDetailsType;

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onBeforeRequest({ context, details });

            expect(tabsApi.setFrameContext).toHaveBeenCalledWith(
                1,
                MAIN_FRAME_ID,
                expect.objectContaining({ extCssAwaitingCommit: true }),
            );
        });
    });

    describe('onBeforeNavigate', () => {
        it('marks the replaced context as awaiting its commit', () => {
            // @ts-ignore - accessing private method for testing
            WebRequestApi.onBeforeNavigate({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: NO_PARENT_FRAME_ID,
                url: 'https://example.com/file.zip',
                timeStamp: Date.now(),
                documentId: 'document-id',
                documentLifecycle: DocumentLifecycle.Active,
            });

            expect(tabsApi.setFrameContext).toHaveBeenCalledWith(
                1,
                MAIN_FRAME_ID,
                expect.objectContaining({ extCssAwaitingCommit: true }),
            );
        });
    });

    describe('onCommitted', () => {
        it('resets the ExtendedCSS applied state of the committed document', () => {
            vi.mocked(tabsApi.getFrameContext).mockReturnValue({
                extCssAppliedData: ['rule'],
                extCssHitsMarkersApplied: true,
                extCssInstanceMayExist: true,
                extCssDocumentVersion: 3,
            } as ReturnType<typeof tabsApi.getFrameContext>);

            const mockDetails: WebNavigation.OnCommittedDetailsType = {
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                url: 'https://example.com/',
                transitionType: 'link',
                transitionQualifiers: [],
                timeStamp: Date.now(),
                documentId: 'new-document-id',
            };

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCommitted(mockDetails);

            expect(removeParamInjectionService.invalidateTab).toHaveBeenCalledWith(1);
            expect(tabsApi.updateFrameContext).toHaveBeenCalledWith(1, MAIN_FRAME_ID, {
                documentId: 'new-document-id',
                extCssAppliedData: undefined,
                extCssHitsMarkersApplied: false,
                // The previous document's instance cannot describe the
                // committed one, so the context must not claim it may hold one.
                extCssInstanceMayExist: false,
                extCssAwaitingCommit: false,
                extCssDocumentVersion: 4,
            });
        });

        it('keeps the ExtendedCSS state waiting for a Firefox subframe commit', () => {
            const isFirefoxSpy = vi.spyOn(browserDetectorMV2, 'isFirefox').mockReturnValue(true);
            vi.mocked(tabsApi.updateFrameContext).mockClear();

            try {
                const mockDetails: WebNavigation.OnCommittedDetailsType = {
                    tabId: 1,
                    frameId: 5,
                    url: 'https://example.com/frame',
                    transitionType: 'link',
                    transitionQualifiers: [],
                    timeStamp: Date.now(),
                    documentId: 'frame-document-id',
                };

                // @ts-ignore - accessing private method for testing
                WebRequestApi.onCommitted(mockDetails);

                expect(tabsApi.updateFrameContext).toHaveBeenCalledWith(1, 5, {
                    documentId: 'frame-document-id',
                    extCssAwaitingCommit: true,
                });
            } finally {
                isFirefoxSpy.mockRestore();
                vi.mocked(tabsApi.updateFrameContext).mockClear();
            }
        });

        it('clears the previous document injection state before the commit injection', () => {
            const mockDetails: WebNavigation.OnCommittedDetailsType = {
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                url: 'https://example.com/',
                transitionType: 'link',
                transitionQualifiers: [],
                timeStamp: Date.now(),
                documentId: 'new-document-id',
            };

            // No `onBeforeNavigate` for this document: the commit is the only
            // event, as after a same-URL reload within the recalculation
            // threshold.
            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCommitted(mockDetails);

            // `injectRemoveParam()` checks the tab's failure mark before its
            // first `await`, so the reset must run first. With the reversed
            // order a document whose injection failed would keep the next
            // document of the same tab without the patch.
            expect(vi.mocked(removeParamInjectionService.invalidateTab).mock.invocationCallOrder[0])
                .toBeLessThan(
                    vi.mocked(removeParamInjectionService.injectRemoveParam).mock.invocationCallOrder[0],
                );
            expect(removeParamInjectionService.injectRemoveParam)
                .toHaveBeenCalledWith(1, MAIN_FRAME_ID, 'https://example.com/');
        });
    });

    describe('onDomContentLoaded', () => {
        it('commits the ExtendedCSS state of a Firefox subframe', () => {
            const isFirefoxSpy = vi.spyOn(browserDetectorMV2, 'isFirefox').mockReturnValue(true);
            vi.mocked(tabsApi.updateFrameContext).mockClear();
            vi.mocked(tabsApi.getFrameContext).mockReturnValue({
                extCssAppliedData: ['rule'],
                extCssHitsMarkersApplied: true,
                extCssInstanceMayExist: true,
                extCssAwaitingCommit: true,
                extCssDocumentVersion: 2,
            } as ReturnType<typeof tabsApi.getFrameContext>);

            try {
                const mockDetails = {
                    tabId: 1,
                    frameId: 5,
                    url: 'https://example.com/frame',
                    timeStamp: Date.now(),
                    documentId: 'frame-document-id',
                } as WebNavigation.OnDOMContentLoadedDetailsType;

                // @ts-ignore - accessing private method for testing
                WebRequestApi.onDomContentLoaded(mockDetails);

                expect(tabsApi.updateFrameContext).toHaveBeenCalledWith(1, 5, {
                    documentId: 'frame-document-id',
                    extCssAppliedData: undefined,
                    extCssHitsMarkersApplied: false,
                    extCssInstanceMayExist: false,
                    extCssAwaitingCommit: false,
                    extCssDocumentVersion: 3,
                });
            } finally {
                isFirefoxSpy.mockRestore();
                vi.mocked(tabsApi.getFrameContext).mockReset();
                vi.mocked(tabsApi.updateFrameContext).mockClear();
            }
        });

        it('commits a Firefox subframe when the documentId changes without the waiting flag', () => {
            const isFirefoxSpy = vi.spyOn(browserDetectorMV2, 'isFirefox').mockReturnValue(true);
            vi.mocked(tabsApi.updateFrameContext).mockClear();
            vi.mocked(tabsApi.getFrameContext).mockReturnValue({
                documentId: 'old-document-id',
                extCssAppliedData: ['rule'],
                extCssHitsMarkersApplied: true,
                extCssInstanceMayExist: true,
                extCssAwaitingCommit: false,
                extCssDocumentVersion: 4,
            } as ReturnType<typeof tabsApi.getFrameContext>);

            try {
                const mockDetails = {
                    tabId: 1,
                    frameId: 5,
                    url: 'https://example.com/frame',
                    timeStamp: Date.now(),
                    documentId: 'new-document-id',
                } as WebNavigation.OnDOMContentLoadedDetailsType;

                // @ts-ignore - accessing private method for testing
                WebRequestApi.onDomContentLoaded(mockDetails);

                expect(tabsApi.updateFrameContext).toHaveBeenCalledWith(1, 5, {
                    documentId: 'new-document-id',
                    extCssAppliedData: undefined,
                    extCssHitsMarkersApplied: false,
                    extCssInstanceMayExist: false,
                    extCssAwaitingCommit: false,
                    extCssDocumentVersion: 5,
                });
            } finally {
                isFirefoxSpy.mockRestore();
                vi.mocked(tabsApi.getFrameContext).mockReset();
                vi.mocked(tabsApi.updateFrameContext).mockClear();
            }
        });

        it('commits a repeated Firefox subframe navigation to the same URL after skipped request events', () => {
            const isFirefoxSpy = vi.spyOn(browserDetectorMV2, 'isFirefox').mockReturnValue(true);
            vi.mocked(tabsApi.updateFrameContext).mockClear();

            const oldContext = {
                url: 'https://example.com/frame',
                documentId: '1-5',
                extCssAppliedData: ['rule'],
                extCssHitsMarkersApplied: true,
                extCssInstanceMayExist: true,
                extCssAwaitingCommit: false,
                extCssDocumentVersion: 2,
            } as NonNullable<ReturnType<typeof tabsApi.getFrameContext>>;
            vi.mocked(tabsApi.getFrameContext).mockReturnValue(oldContext);

            try {
                const committedDetails: WebNavigation.OnCommittedDetailsType = {
                    tabId: 1,
                    frameId: 5,
                    url: oldContext.url,
                    transitionType: 'link',
                    transitionQualifiers: [],
                    timeStamp: Date.now(),
                    documentId: '1-5',
                };

                // The same-URL reload skipped onBeforeNavigate and
                // onBeforeRequest, so the old context with its applied data
                // survives until onCommitted marks it as awaiting the commit.
                // @ts-ignore - accessing private method for testing
                WebRequestApi.onCommitted(committedDetails);

                expect(tabsApi.updateFrameContext).toHaveBeenCalledWith(1, 5, {
                    documentId: '1-5',
                    extCssAwaitingCommit: true,
                });
                expect(oldContext.extCssAppliedData).toEqual(['rule']);

                vi.mocked(tabsApi.updateFrameContext).mockClear();
                vi.mocked(tabsApi.getFrameContext).mockReturnValue({
                    ...oldContext,
                    extCssAwaitingCommit: true,
                });

                // Firefox below 153 generates the same documentId for both
                // events, so the waiting flag is the only commit signal here.
                // @ts-ignore - accessing private method for testing
                WebRequestApi.onDomContentLoaded({
                    tabId: 1,
                    frameId: 5,
                    url: oldContext.url,
                    timeStamp: Date.now(),
                    documentId: '1-5',
                } as WebNavigation.OnDOMContentLoadedDetailsType);

                expect(tabsApi.updateFrameContext).toHaveBeenCalledWith(1, 5, {
                    documentId: '1-5',
                    extCssAppliedData: undefined,
                    extCssHitsMarkersApplied: false,
                    extCssInstanceMayExist: false,
                    extCssAwaitingCommit: false,
                    extCssDocumentVersion: 3,
                });
            } finally {
                isFirefoxSpy.mockRestore();
                vi.mocked(tabsApi.getFrameContext).mockReset();
                vi.mocked(tabsApi.updateFrameContext).mockClear();
            }
        });
    });

    describe('onCommittedOperaHook', () => {
        it('should return early if url is not HTTP or WS request', () => {
            const mockDetails: WebNavigation.OnCommittedDetailsType = {
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                url: 'chrome-extension://abcdef/page.html',
                transitionType: 'link',
                transitionQualifiers: [],
                timeStamp: Date.now(),
                documentId: 'document-id',
            };

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCommittedOperaHook(mockDetails);

            expect(tabsApi.getTabContext).not.toHaveBeenCalled();
            expect(engineApi.matchRequest).not.toHaveBeenCalled();
        });
    });

    describe('onCompleted', () => {
        it('injects cosmetics in Firefox only for subdocument requests', () => {
            const isFirefoxSpy = vi.spyOn(browserDetectorMV2, 'isFirefox').mockReturnValue(true);
            const injectCosmeticSpy = vi.spyOn(CosmeticApi, 'injectCosmetic').mockImplementation(() => {});

            const details = {
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                url: 'https://example.org/image.png',
            };

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCompleted({
                context: {
                    requestType: RequestType.Image,
                    tabId: 1,
                    frameId: MAIN_FRAME_ID,
                    requestUrl: details.url,
                    timestamp: Date.now(),
                    contentType: 'image',
                    requestId: 'image-request',
                } as unknown as RequestContext,
                details: details as unknown as WebRequest.OnCompletedDetailsType,
            });

            expect(injectCosmeticSpy).not.toHaveBeenCalled();

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCompleted({
                context: {
                    requestType: RequestType.SubDocument,
                    tabId: 1,
                    frameId: 2,
                    requestUrl: 'https://example.org/frame.html',
                    timestamp: Date.now(),
                    contentType: 'sub_frame',
                    requestId: 'subdocument-request',
                } as unknown as RequestContext,
                details: {
                    tabId: 1,
                    frameId: 2,
                    url: 'https://example.org/frame.html',
                } as unknown as WebRequest.OnCompletedDetailsType,
            });

            expect(injectCosmeticSpy).toHaveBeenCalledOnce();

            injectCosmeticSpy.mockRestore();
            isFirefoxSpy.mockRestore();
        });

        it('does not inject cosmetics for subdocument requests outside Firefox', () => {
            const isFirefoxSpy = vi.spyOn(browserDetectorMV2, 'isFirefox').mockReturnValue(false);
            const injectCosmeticSpy = vi.spyOn(CosmeticApi, 'injectCosmetic').mockImplementation(() => {});

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCompleted({
                context: {
                    requestType: RequestType.SubDocument,
                    tabId: 1,
                    frameId: 2,
                    requestUrl: 'https://example.org/frame.html',
                    timestamp: Date.now(),
                    contentType: 'sub_frame',
                    requestId: 'subdocument-request',
                } as unknown as RequestContext,
                details: {
                    tabId: 1,
                    frameId: 2,
                    url: 'https://example.org/frame.html',
                } as unknown as WebRequest.OnCompletedDetailsType,
            });

            expect(injectCosmeticSpy).not.toHaveBeenCalled();

            injectCosmeticSpy.mockRestore();
            isFirefoxSpy.mockRestore();
        });
    });

    describe('onBeforeRequest', () => {
        it('resets injection flags when precalculation is skipped for a reused frame', () => {
            vi.mocked(cosmeticFrameProcessor.shouldSkipRecalculation).mockReturnValueOnce(true);

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onBeforeRequest({
                context: {
                    requestType: RequestType.SubDocument,
                    tabId: 1,
                    frameId: 2,
                    requestUrl: 'https://example.org/frame.html',
                    referrerUrl: 'https://example.org/',
                    eventId: 1,
                    requestId: 'request-1',
                    contentType: 'sub_frame',
                    timestamp: 1050,
                    thirdParty: false,
                    method: 'GET',
                    requestFrameId: MAIN_FRAME_ID,
                } as unknown as RequestContext,
                details: {
                    parentFrameId: MAIN_FRAME_ID,
                } as unknown as WebRequest.OnBeforeRequestDetailsType,
            });

            expect(cosmeticFrameProcessor.shouldSkipRecalculation)
                .toHaveBeenCalledWith(1, 2, 'https://example.org/frame.html', 1050);
            expect(cosmeticFrameProcessor.resetInjectionFlagsIfDocumentChanged)
                .toHaveBeenCalledWith(1, 2, undefined);
        });
    });

    describe('onBeforeNavigate', () => {
        it('resets injection flags when recalculation is skipped for a reused frame', () => {
            const timeStamp = 1000;
            const frame = new FrameMV2({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://example.org/',
                timeStamp,
            });

            vi.mocked(tabsApi.getFrameContext).mockReturnValue(frame);
            vi.mocked(cosmeticFrameProcessor.shouldSkipRecalculation).mockReturnValueOnce(true);

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onBeforeNavigate({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://example.org/',
                timeStamp: timeStamp + 50,
            });

            expect(cosmeticFrameProcessor.shouldSkipRecalculation)
                .toHaveBeenCalledWith(1, MAIN_FRAME_ID, 'https://example.org/', timeStamp + 50);
            expect(cosmeticFrameProcessor.resetInjectionFlagsIfDocumentChanged)
                .toHaveBeenCalledWith(1, MAIN_FRAME_ID, undefined);
        });
    });

    describe('cosmetic injection on document change', () => {
        const tabId = 1;
        const url = 'https://example.org/';

        /**
         * Emits the DOM content loaded event for the main frame.
         *
         * @param documentUrl URL of the loaded document.
         * @param documentId Document id, if the browser provides it.
         */
        const emitDomContentLoaded = (documentUrl: string, documentId?: string): void => {
            // @ts-ignore - accessing private method for testing
            WebRequestApi.onDomContentLoaded({
                tabId,
                frameId: MAIN_FRAME_ID,
                url: documentUrl,
                timeStamp: Date.now(),
                ...(documentId && { documentId }),
            });
        };

        /**
         * Emits the committed event of the new document for the main frame.
         *
         * @param documentId Document id, if the browser provides it.
         */
        const emitCommitted = (documentId?: string): void => {
            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCommitted({
                tabId,
                frameId: MAIN_FRAME_ID,
                url,
                transitionType: 'link',
                transitionQualifiers: [],
                timeStamp: Date.now(),
                ...(documentId && { documentId }),
            });
        };

        beforeEach(() => {
            const frame = new FrameMV2({
                tabId,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url,
                timeStamp: Date.now(),
            });
            frame.preparedCosmeticResult = {
                cssText: 'p { display: none !important; }',
                scriptText: 'console.log("test");',
                extCssRules: null,
                areHitsStatsCollected: false,
            };

            vi.mocked(tabsApi.getFrameContext).mockReturnValue(frame);
            vi.mocked(tabsApi.updateFrameContext).mockImplementation((_tabId, _frameId, partialFrameContext) => {
                Object.assign(frame, partialFrameContext);
            });
            vi.spyOn(CosmeticApi, 'injectCss').mockResolvedValue(undefined);
            vi.spyOn(CosmeticApi, 'injectScript').mockResolvedValue(undefined);
        });

        afterEach(() => {
            vi.mocked(CosmeticApi.injectCss).mockRestore();
            vi.mocked(CosmeticApi.injectScript).mockRestore();
            vi.mocked(tabsApi.getFrameContext).mockReset();
            vi.mocked(tabsApi.updateFrameContext).mockReset();
        });

        it('injects CSS and JS into the new document after a late event of the previous one', () => {
            // The frame context already belongs to the new navigation,
            // but the tab still shows the previous document.
            emitDomContentLoaded('about:blank');
            vi.mocked(CosmeticApi.injectCss).mockClear();
            vi.mocked(CosmeticApi.injectScript).mockClear();

            emitCommitted();

            expect(CosmeticApi.injectCss).toHaveBeenCalledOnce();
            expect(CosmeticApi.injectScript).toHaveBeenCalledOnce();
        });

        it('injects JS into the new document after an injection on response start', () => {
            // @ts-ignore - accessing private method for testing
            WebRequestApi.onResponseStarted({
                context: {
                    tabId,
                    frameId: MAIN_FRAME_ID,
                    requestType: RequestType.Document,
                    requestUrl: url,
                } as RequestContext,
            });
            vi.mocked(CosmeticApi.injectScript).mockClear();

            emitCommitted();

            expect(CosmeticApi.injectScript).toHaveBeenCalledOnce();
        });

        it('does not repeat the injection when the committed document is loaded', () => {
            // Without a real document id the injection is requested again.
            emitCommitted('document-id');
            emitDomContentLoaded(url, 'document-id');

            expect(CosmeticApi.injectCss).toHaveBeenCalledOnce();
            expect(CosmeticApi.injectScript).toHaveBeenCalledOnce();
        });
    });

    describe('canvas protection', () => {
        beforeEach(() => {
            vi.mocked(canvasInjection.inject).mockClear();
        });

        it('does not inject canvas protection when a document response starts', () => {
            const applyJs = vi.spyOn(CosmeticApi, 'applyJs').mockResolvedValue(undefined);

            [MAIN_FRAME_ID, 2].forEach((frameId) => {
                // @ts-ignore - accessing private method for testing
                WebRequestApi.onResponseStarted({
                    context: {
                        tabId: 1,
                        frameId,
                        requestType: frameId === MAIN_FRAME_ID ? RequestType.Document : RequestType.SubDocument,
                        requestUrl: 'https://example.org/',
                    } as RequestContext,
                });
            });

            expect(canvasInjection.inject).not.toHaveBeenCalled();
            expect(applyJs).toHaveBeenCalledTimes(2);
            expect(applyJs).toHaveBeenNthCalledWith(1, 1, MAIN_FRAME_ID);
            expect(applyJs).toHaveBeenNthCalledWith(2, 1, 2);

            applyJs.mockRestore();
        });

        it('injects canvas protection when a document commits', () => {
            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCommitted({
                tabId: 1,
                frameId: 2,
                url: 'https://example.org/',
                transitionType: 'link',
                transitionQualifiers: [],
                timeStamp: Date.now(),
                documentId: 'document-id',
            });

            expect(canvasInjection.inject).toHaveBeenCalledExactlyOnceWith(1, 2, 'https://example.org/');
        });
    });

    describe('onHeadersReceived', () => {
        const getContext = (matchingResult?: MatchingResult): RequestContext => ({
            requestId: 'request_1',
            eventId: 'event_1',
            state: RequestContextState.HeadersReceived,
            method: HTTPMethod.GET,
            requestUrl: 'https://example.org/',
            referrerUrl: 'https://example.org/',
            requestType: RequestType.Document,
            contentType: ContentType.Document,
            tabId: 1,
            frameId: MAIN_FRAME_ID,
            requestFrameId: MAIN_FRAME_ID,
            timestamp: Date.now(),
            thirdParty: false,
            matchingResult,
            requestHeaders: [],
            responseHeaders: [{
                name: 'resp_header_name',
                value: 'resp_header_value',
            }],
        });

        const runOnHeadersReceived = (context: RequestContext): WebRequest.BlockingResponseOrPromiseOrVoid => {
            // @ts-ignore - accessing private method for testing
            return WebRequestApi.onHeadersReceived({
                context,
                details: { statusCode: 200 } as WebRequest.OnHeadersReceivedDetailsType,
            });
        };

        beforeEach(() => {
            vi.mocked(removeHeadersService.onHeadersReceived).mockClear();
            vi.mocked(removeHeadersService.onHeadersReceived).mockReturnValue(false);
        });

        it('applies $removeheader rules that outrank a document-wide allowlist', () => {
            const matchingResult = new MatchingResult([
                createNetworkRule('@@||example.org^$document', 0),
                createNetworkRule('||example.org^$removeheader=ordinary_header', 0),
                createNetworkRule('||example.org^$important,removeheader=resp_header_name', 0),
            ], null);
            const context = getContext(matchingResult);

            expect(context.matchingResult!.getBasicResult()?.isFilteringDisabled()).toBeTruthy();
            expect(matchingResult.getRemoveHeaderRules().map((rule) => rule.getAdvancedModifierValue()))
                .toEqual(['resp_header_name']);

            vi.mocked(removeHeadersService.onHeadersReceived).mockReturnValueOnce(true);

            const response = runOnHeadersReceived(context);

            expect(removeHeadersService.onHeadersReceived).toHaveBeenCalledExactlyOnceWith(context);
            expect(response).toEqual({ responseHeaders: context.responseHeaders });
        });

        it('does not modify headers if there is no matching result', () => {
            const response = runOnHeadersReceived(getContext());

            expect(removeHeadersService.onHeadersReceived).not.toHaveBeenCalled();
            expect(response).toBeUndefined();
        });
    });

    describe('onCompleted', () => {
        const createSubDocumentContext = (): RequestContext => ({
            requestType: RequestType.SubDocument,
            tabId: 1,
            frameId: 2,
            requestUrl: 'https://example.com/frame.html',
            referrerUrl: 'https://example.com/',
            eventId: 'event-id',
            requestId: 'request-id',
            state: RequestContextState.Completed,
            contentType: ContentType.Subdocument,
            timestamp: 123,
            thirdParty: false,
            method: HTTPMethod.GET,
            requestFrameId: 2,
        } as RequestContext);

        const runOnCompleted = (context: RequestContext): void => {
            requestContextStorage.set(context.requestId, context);

            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCompleted({
                context,
                details: { tabId: 1, frameId: 2 } as WebRequest.OnCompletedDetailsType,
            });
        };

        beforeEach(() => {
            vi.spyOn(CosmeticApi, 'injectCosmetic').mockImplementation(() => {});
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('deletes the request context of a subdocument without a cosmetic result', () => {
            const logScriptRules = vi.spyOn(CosmeticApi, 'logScriptRules').mockImplementation(() => {});
            vi.mocked(tabsApi.getFrameContext).mockReturnValue(undefined);

            const context = createSubDocumentContext();
            runOnCompleted(context);

            expect(logScriptRules).not.toHaveBeenCalled();
            expect(requestContextStorage.has(context.requestId)).toBe(false);
        });

        it('logs script rules and deletes the request context of a subdocument with a cosmetic result', () => {
            const logScriptRules = vi.spyOn(CosmeticApi, 'logScriptRules').mockImplementation(() => {});
            const cosmeticResult = {};
            vi.mocked(tabsApi.getFrameContext).mockReturnValue(
                { cosmeticResult } as ReturnType<typeof tabsApi.getFrameContext>,
            );

            const context = createSubDocumentContext();
            runOnCompleted(context);

            expect(logScriptRules).toHaveBeenCalledWith({
                tabId: 1,
                cosmeticResult,
                url: 'https://example.com/frame.html',
                contentType: ContentType.Subdocument,
                timestamp: 123,
            });
            expect(requestContextStorage.has(context.requestId)).toBe(false);
        });

        it('commits the ExtendedCSS state of a Firefox subdocument when its request completes', () => {
            const isFirefoxSpy = vi.spyOn(browserDetectorMV2, 'isFirefox').mockReturnValue(true);
            vi.mocked(tabsApi.updateFrameContext).mockClear();

            try {
                const context = {
                    ...createSubDocumentContext(),
                    contentTypeHeader: 'text/html; charset=utf-8',
                };
                vi.mocked(tabsApi.getFrameContext).mockReturnValue({
                    url: context.requestUrl,
                    extCssAppliedData: ['rule'],
                    extCssHitsMarkersApplied: true,
                    extCssInstanceMayExist: true,
                    extCssAwaitingCommit: true,
                    extCssDocumentVersion: 1,
                } as ReturnType<typeof tabsApi.getFrameContext>);
                requestContextStorage.set(context.requestId, context);

                // @ts-ignore - accessing private method for testing
                WebRequestApi.onCompleted({
                    context,
                    details: {
                        tabId: 1,
                        frameId: 2,
                        statusCode: 200,
                        documentId: 'frame-document-id',
                    } as WebRequest.OnCompletedDetailsType,
                });

                expect(tabsApi.updateFrameContext).toHaveBeenCalledWith(1, 2, {
                    documentId: 'frame-document-id',
                    extCssAppliedData: undefined,
                    extCssHitsMarkersApplied: false,
                    extCssInstanceMayExist: false,
                    extCssAwaitingCommit: false,
                    extCssDocumentVersion: 2,
                });
            } finally {
                isFirefoxSpy.mockRestore();
                vi.mocked(tabsApi.getFrameContext).mockReset();
                vi.mocked(tabsApi.updateFrameContext).mockClear();
            }
        });

        it('keeps the ExtendedCSS state waiting for a non-HTML Firefox subdocument response', () => {
            const isFirefoxSpy = vi.spyOn(browserDetectorMV2, 'isFirefox').mockReturnValue(true);
            vi.mocked(tabsApi.updateFrameContext).mockClear();

            try {
                const context = {
                    ...createSubDocumentContext(),
                    contentTypeHeader: 'application/octet-stream',
                };
                vi.mocked(tabsApi.getFrameContext).mockReturnValue({
                    url: context.requestUrl,
                    extCssAwaitingCommit: true,
                } as ReturnType<typeof tabsApi.getFrameContext>);
                requestContextStorage.set(context.requestId, context);

                // @ts-ignore - accessing private method for testing
                WebRequestApi.onCompleted({
                    context,
                    details: {
                        tabId: 1,
                        frameId: 2,
                        statusCode: 200,
                    } as WebRequest.OnCompletedDetailsType,
                });

                expect(tabsApi.updateFrameContext).not.toHaveBeenCalled();
            } finally {
                isFirefoxSpy.mockRestore();
                vi.mocked(tabsApi.getFrameContext).mockReset();
                vi.mocked(tabsApi.updateFrameContext).mockClear();
            }
        });
    });

    describe('onErrorOccurred', () => {
        const requestId = 'error-request-id';

        const commonDetails = {
            requestId,
            url: 'https://example.com/',
            method: 'GET',
            type: 'main_frame',
            tabId: 1,
            frameId: MAIN_FRAME_ID,
            parentFrameId: NO_PARENT_FRAME_ID,
            timeStamp: 123,
        };

        beforeEach(() => {
            RequestEvents.init();
            WebRequestApi.start();

            requestContextStorage.set(requestId, {
                requestType: RequestType.Document,
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                requestUrl: 'https://example.com/',
                referrerUrl: 'https://example.com/',
                eventId: 'event-id',
                requestId,
                state: RequestContextState.HeadersReceived,
                contentType: ContentType.Document,
                timestamp: 123,
                thirdParty: false,
                method: HTTPMethod.GET,
                requestFrameId: MAIN_FRAME_ID,
            });
        });

        afterEach(() => {
            WebRequestApi.stop();
            browser.webRequest.onErrorOccurred.removeListeners();
            browser.webRequest.onCompleted.removeListeners();
            requestContextStorage.delete(requestId);
            vi.mocked(tabsApi.getFrameContext).mockReset();
            vi.restoreAllMocks();
        });

        it('keeps the request context until completion after NS_ERROR_NET_ON_TLS_HANDSHAKE_STARTING', () => {
            const loggerError = vi.spyOn(logger, 'error').mockImplementation(() => {});
            const logScriptRules = vi.spyOn(CosmeticApi, 'logScriptRules').mockImplementation(() => {});
            const cosmeticResult = {};
            vi.mocked(tabsApi.getFrameContext).mockReturnValue(
                { cosmeticResult } as ReturnType<typeof tabsApi.getFrameContext>,
            );

            browser.webRequest.onErrorOccurred.dispatch({
                ...commonDetails,
                error: 'NS_ERROR_NET_ON_TLS_HANDSHAKE_STARTING',
            });

            expect(requestContextStorage.has(requestId)).toBe(true);

            browser.webRequest.onCompleted.dispatch({
                ...commonDetails,
                statusCode: 200,
            });

            expect(loggerError).not.toHaveBeenCalled();
            expect(logScriptRules).toHaveBeenCalledWith({
                tabId: 1,
                cosmeticResult,
                url: 'https://example.com/',
                contentType: ContentType.Document,
                timestamp: 123,
            });
            expect(requestContextStorage.has(requestId)).toBe(false);
        });

        it('keeps the request context until completion after NS_ERROR_NET_ON_RECEIVING_FROM', () => {
            browser.webRequest.onErrorOccurred.dispatch({
                ...commonDetails,
                error: 'NS_ERROR_NET_ON_RECEIVING_FROM',
            });

            expect(requestContextStorage.has(requestId)).toBe(true);

            browser.webRequest.onCompleted.dispatch({
                ...commonDetails,
                statusCode: 200,
            });

            expect(requestContextStorage.has(requestId)).toBe(false);
        });

        it('deletes the request context when Firefox aborts the request', () => {
            browser.webRequest.onErrorOccurred.dispatch({
                ...commonDetails,
                error: 'NS_ERROR_ABORT',
            });

            expect(requestContextStorage.has(requestId)).toBe(false);
        });

        it('deletes the request context when Firefox reports a network failure', () => {
            browser.webRequest.onErrorOccurred.dispatch({
                ...commonDetails,
                error: 'NS_ERROR_NET_RESET',
            });

            expect(requestContextStorage.has(requestId)).toBe(false);
        });

        it('deletes the request context when Chromium aborts the request', () => {
            browser.webRequest.onErrorOccurred.dispatch({
                ...commonDetails,
                error: 'net::ERR_ABORTED',
            });

            expect(requestContextStorage.has(requestId)).toBe(false);
        });
    });
});
