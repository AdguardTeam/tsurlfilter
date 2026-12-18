import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { MAIN_FRAME_ID } from '../../../../src/lib/common/constants';
import { DocumentLifecycle } from '../../../../src/lib/common/interfaces';
import { documentApi } from '../../../../src/lib/mv2/background/api';
import { appContext } from '../../../../src/lib/mv2/background/app-context';
import { CosmeticApi } from '../../../../src/lib/mv2/background/cosmetic-api';
import { CosmeticFrameProcessor } from '../../../../src/lib/mv2/background/cosmetic-frame-processor';
import { FrameMV2 } from '../../../../src/lib/mv2/background/tabs/frame';

vi.mock('../../../../src/lib/mv2/background/api', () => ({
    documentApi: {
        matchFrame: vi.fn(),
    },
    stealthApi: {
        getStealthScript: vi.fn().mockReturnValue(''),
    },
    tabsApi: {},
    engineApi: {},
    cosmeticFrameProcessor: {},
    documentBlockingService: {},
}));

vi.mock('../../../../src/lib/mv2/background/app-context', () => ({
    appContext: {
        configuration: {
            settings: {
                collectStats: false,
            },
        },
    },
}));

vi.mock('../../../../src/lib/mv2/background/cosmetic-api', () => ({
    CosmeticApi: {
        getCssText: vi.fn().mockReturnValue(''),
        getScriptsAndScriptletsData: vi.fn().mockReturnValue({ scriptText: '' }),
        getExtCssRules: vi.fn(),
    },
}));

describe('CosmeticFrameProcessor', () => {
    let cosmeticFrameProcessor: CosmeticFrameProcessor;
    let mockTabsApi: any;
    let mockEngineApi: any;

    beforeEach(() => {
        vi.clearAllMocks();

        mockTabsApi = {
            resetBlockedRequestsCount: vi.fn(),
            setMainFrameRule: vi.fn(),
            updateFrameContext: vi.fn(),
            getFrameContext: vi.fn(),
            getByDocumentId: vi.fn(),
        };

        mockEngineApi = {
            matchRequest: vi.fn(),
            getCosmeticResult: vi.fn(),
        };

        vi.mocked(documentApi.matchFrame).mockReturnValue(null);

        cosmeticFrameProcessor = new CosmeticFrameProcessor(mockEngineApi, mockTabsApi);
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    describe('handleFrame with prerender requests', () => {
        it('should NOT process main frame for prerender requests', () => {
            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://example.com/',
                timeStamp: Date.now(),
                documentLifecycle: DocumentLifecycle.Prerender,
            });

            // For prerender requests, should NOT call any of these methods
            expect(mockTabsApi.resetBlockedRequestsCount).not.toHaveBeenCalled();
            expect(mockTabsApi.setMainFrameRule).not.toHaveBeenCalled();
            expect(mockEngineApi.matchRequest).not.toHaveBeenCalled();
        });

        it('should process main frame for active requests', () => {
            mockEngineApi.matchRequest.mockReturnValue({
                getCosmeticOption: vi.fn().mockReturnValue(0),
            });
            mockEngineApi.getCosmeticResult.mockReturnValue({
                elementHiding: { generic: [], specific: [] },
                CSS: { generic: [], specific: [] },
                getScriptRules: vi.fn().mockReturnValue([]),
            });

            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://example.com/',
                timeStamp: Date.now(),
                documentLifecycle: DocumentLifecycle.Active,
            });

            // For active requests, should call these methods
            expect(mockTabsApi.resetBlockedRequestsCount).toHaveBeenCalledWith(1);
            expect(mockTabsApi.setMainFrameRule).toHaveBeenCalled();
            expect(mockEngineApi.matchRequest).toHaveBeenCalled();
        });

        it('should process main frame when documentLifecycle is undefined (older browsers)', () => {
            mockEngineApi.matchRequest.mockReturnValue({
                getCosmeticOption: vi.fn().mockReturnValue(0),
            });
            mockEngineApi.getCosmeticResult.mockReturnValue({
                elementHiding: { generic: [], specific: [] },
                CSS: { generic: [], specific: [] },
                getScriptRules: vi.fn().mockReturnValue([]),
            });

            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://example.com/',
                timeStamp: Date.now(),
                // documentLifecycle is undefined (older browser)
            });

            // For undefined documentLifecycle (backward compatibility), should process normally
            expect(mockTabsApi.resetBlockedRequestsCount).toHaveBeenCalledWith(1);
            expect(mockTabsApi.setMainFrameRule).toHaveBeenCalled();
            expect(mockEngineApi.matchRequest).toHaveBeenCalled();
        });

        it('should NOT reset blocked count or update frame for prerender main frame', () => {
            // Simulate a prerender request that would be detected as main frame
            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://prerender-target.com/',
                timeStamp: Date.now(),
                documentLifecycle: DocumentLifecycle.Prerender,
            });

            // Verify no state changes happened that would affect the active tab
            expect(mockTabsApi.resetBlockedRequestsCount).not.toHaveBeenCalled();
            expect(mockTabsApi.setMainFrameRule).not.toHaveBeenCalled();
            expect(mockTabsApi.updateFrameContext).not.toHaveBeenCalled();
        });
    });

    describe('handleFrame with sub-frames', () => {
        it('should process sub-frames normally regardless of documentLifecycle', () => {
            mockTabsApi.getFrameContext.mockReturnValue({
                frameRule: null,
                url: 'https://example.com/',
            });
            mockEngineApi.matchRequest.mockReturnValue({
                getCosmeticOption: vi.fn().mockReturnValue(0),
            });
            mockEngineApi.getCosmeticResult.mockReturnValue({
                elementHiding: { generic: [], specific: [] },
                CSS: { generic: [], specific: [] },
                getScriptRules: vi.fn().mockReturnValue([]),
            });

            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: 1, // sub-frame
                parentFrameId: MAIN_FRAME_ID,
                url: 'https://sub.example.com/',
                timeStamp: Date.now(),
                documentLifecycle: DocumentLifecycle.Active,
            });

            // Sub-frames should be processed
            expect(mockEngineApi.matchRequest).toHaveBeenCalled();
        });
    });

    describe('handleFrame resets blocked count for non-HTTP pages', () => {
        it('should reset blocked request count for non-HTTP main frame URLs (e.g. chrome://newtab)', () => {
            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'chrome://newtab/',
                timeStamp: Date.now(),
            });

            expect(mockTabsApi.resetBlockedRequestsCount).toHaveBeenCalledWith(1);
            // Should not proceed with matching since it's not an HTTP request
            expect(mockEngineApi.matchRequest).not.toHaveBeenCalled();
        });
    });

    describe('extractCosmeticRules ExtCSS preparation', () => {
        beforeEach(() => {
            vi.mocked(CosmeticApi.getExtCssRules).mockReset();
            vi.mocked(CosmeticApi.getExtCssRules).mockReturnValue(null);
            appContext.configuration!.settings.collectStats = false;
        });

        afterEach(() => {
            appContext.configuration!.settings.collectStats = false;
        });

        /**
         * Drives the main-frame path with a matching result.
         */
        const handleMainFrame = (): void => {
            mockEngineApi.matchRequest.mockReturnValue({
                getCosmeticOption: vi.fn().mockReturnValue(0),
            });
            mockEngineApi.getCosmeticResult.mockReturnValue({
                elementHiding: { generic: [], specific: [] },
                CSS: { generic: [], specific: [] },
                getScriptRules: vi.fn().mockReturnValue([]),
            });

            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://example.com/',
                timeStamp: Date.now(),
                documentLifecycle: DocumentLifecycle.Active,
            });
        };

        it('stores extCssRules and areHitsStatsCollected on the prepared result', () => {
            const rules = ['.ad:has(.child) { display: none !important; }'];
            appContext.configuration!.settings.collectStats = true;
            vi.mocked(CosmeticApi.getExtCssRules).mockReturnValue(rules);

            handleMainFrame();

            expect(mockTabsApi.updateFrameContext).toHaveBeenCalledWith(
                1,
                MAIN_FRAME_ID,
                expect.objectContaining({
                    preparedCosmeticResult: expect.objectContaining({
                        extCssRules: rules,
                        areHitsStatsCollected: true,
                    }),
                }),
            );
        });

        it('stores null extCssRules when no extended rules match', () => {
            vi.mocked(CosmeticApi.getExtCssRules).mockReturnValue(null);

            handleMainFrame();

            expect(mockTabsApi.updateFrameContext).toHaveBeenCalledWith(
                1,
                MAIN_FRAME_ID,
                expect.objectContaining({
                    preparedCosmeticResult: expect.objectContaining({
                        extCssRules: null,
                        areHitsStatsCollected: false,
                    }),
                }),
            );
        });

        it('passes the hits flag and native :has support to getExtCssRules', () => {
            appContext.configuration!.settings.collectStats = true;

            handleMainFrame();

            expect(CosmeticApi.getExtCssRules).toHaveBeenCalledWith(
                expect.anything(),
                expect.objectContaining({
                    areHitsStatsCollected: true,
                    isNativeHasSupported: expect.any(Boolean),
                }),
            );
        });
    });

    describe('handleFrame with prefetch requests', () => {
        it('should NOT process main frame for prefetch requests', () => {
            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://prefetch-target.com/',
                timeStamp: Date.now(),
                documentLifecycle: DocumentLifecycle.Active,
                isPrefetchRequest: true,
            });

            // For prefetch requests, should NOT call any of these methods
            expect(mockTabsApi.resetBlockedRequestsCount).not.toHaveBeenCalled();
            expect(mockTabsApi.setMainFrameRule).not.toHaveBeenCalled();
            expect(mockEngineApi.matchRequest).not.toHaveBeenCalled();
            expect(mockTabsApi.updateFrameContext).not.toHaveBeenCalled();
        });

        it('should process main frame when isPrefetchRequest is false', () => {
            mockEngineApi.matchRequest.mockReturnValue({
                getCosmeticOption: vi.fn().mockReturnValue(0),
            });
            mockEngineApi.getCosmeticResult.mockReturnValue({
                elementHiding: { generic: [], specific: [] },
                CSS: { generic: [], specific: [] },
                getScriptRules: vi.fn().mockReturnValue([]),
            });

            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                parentFrameId: -1,
                url: 'https://example.com/',
                timeStamp: Date.now(),
                documentLifecycle: DocumentLifecycle.Active,
                isPrefetchRequest: false,
            });

            expect(mockTabsApi.resetBlockedRequestsCount).toHaveBeenCalledWith(1);
            expect(mockTabsApi.setMainFrameRule).toHaveBeenCalled();
            expect(mockEngineApi.matchRequest).toHaveBeenCalled();
        });

        it('should not apply isPrefetchRequest guard to sub-frames', () => {
            mockTabsApi.getFrameContext.mockReturnValue({
                frameRule: null,
                url: 'https://example.com/',
            });
            mockEngineApi.matchRequest.mockReturnValue({
                getCosmeticOption: vi.fn().mockReturnValue(0),
            });
            mockEngineApi.getCosmeticResult.mockReturnValue({
                elementHiding: { generic: [], specific: [] },
                CSS: { generic: [], specific: [] },
                getScriptRules: vi.fn().mockReturnValue([]),
            });

            cosmeticFrameProcessor.handleFrame({
                tabId: 1,
                frameId: 1, // sub-frame
                parentFrameId: MAIN_FRAME_ID,
                url: 'https://sub.example.com/',
                timeStamp: Date.now(),
                isPrefetchRequest: true,
            });

            // The prefetch early-return only applies to main frames,
            // so sub-frames should be processed regardless of the flag.
            expect(mockEngineApi.matchRequest).toHaveBeenCalled();
        });
    });

    describe('resetInjectionFlagsIfDocumentChanged', () => {
        const createFrame = (documentId?: string): FrameMV2 => {
            const frame = new FrameMV2({
                url: 'https://example.com/',
                tabId: 1,
                frameId: 1,
                parentFrameId: MAIN_FRAME_ID,
                timeStamp: 1000,
                documentId,
            });
            frame.isCssInjected = true;
            frame.isJsInjected = true;
            return frame;
        };

        it('should reset injection flags when the document id has changed', () => {
            const frame = createFrame('document-1');
            mockTabsApi.getFrameContext.mockReturnValue(frame);

            cosmeticFrameProcessor.resetInjectionFlagsIfDocumentChanged(1, 1, 'document-2');

            expect(frame.isCssInjected).toBe(false);
            expect(frame.isJsInjected).toBe(false);
        });

        it('should reset injection flags when document ids are unavailable', () => {
            const frame = createFrame();
            mockTabsApi.getFrameContext.mockReturnValue(frame);

            cosmeticFrameProcessor.resetInjectionFlagsIfDocumentChanged(1, 1);

            expect(frame.isCssInjected).toBe(false);
            expect(frame.isJsInjected).toBe(false);
        });

        it('should keep injection flags when the document id matches', () => {
            const frame = createFrame('document-1');
            mockTabsApi.getFrameContext.mockReturnValue(frame);

            cosmeticFrameProcessor.resetInjectionFlagsIfDocumentChanged(1, 1, 'document-1');

            expect(frame.isCssInjected).toBe(true);
            expect(frame.isJsInjected).toBe(true);
        });
    });
});
