import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { type WebNavigation, type WebRequest } from 'webextension-polyfill';

import { RequestType } from '@adguard/tsurlfilter/es/request-type';

import { MAIN_FRAME_ID } from '../../../../src/lib/common/constants';
import {
    canvasInjection,
    cosmeticFrameProcessor,
    engineApi,
    tabsApi,
} from '../../../../src/lib/mv2/background/api';
import { CosmeticApi } from '../../../../src/lib/mv2/background/cosmetic-api';
import { type RequestContext } from '../../../../src/lib/mv2/background/request/request-context-storage';
import { FrameMV2 } from '../../../../src/lib/mv2/background/tabs/frame';
import { browserDetectorMV2 } from '../../../../src/lib/mv2/background/utils/browser-detector';
import { WebRequestApi } from '../../../../src/lib/mv2/background/web-request-api';

vi.mock('../../../../src/lib/mv2/background/api');

describe('web request api', () => {
    it('start', () => {
        WebRequestApi.start();
        expect(true).toBe(true);
    });

    it('stop', () => {
        WebRequestApi.stop();
        expect(true).toBe(true);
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
         */
        const emitDomContentLoaded = (documentUrl: string): void => {
            // @ts-ignore - accessing private method for testing
            WebRequestApi.onDomContentLoaded({
                tabId,
                frameId: MAIN_FRAME_ID,
                url: documentUrl,
                timeStamp: Date.now(),
            });
        };

        /**
         * Emits the committed event of the new document for the main frame.
         */
        const emitCommitted = (): void => {
            // @ts-ignore - accessing private method for testing
            WebRequestApi.onCommitted({
                tabId,
                frameId: MAIN_FRAME_ID,
                url,
                transitionType: 'link',
                transitionQualifiers: [],
                timeStamp: Date.now(),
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
            emitCommitted();
            emitDomContentLoaded(url);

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
});
