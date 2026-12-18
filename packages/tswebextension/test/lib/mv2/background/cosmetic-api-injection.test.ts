import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import browser from 'webextension-polyfill';

import { MAIN_FRAME_ID } from '../../../../src/lib/common/constants';
import { tabsApi } from '../../../../src/lib/mv2/background/api';
import { CosmeticApi } from '../../../../src/lib/mv2/background/cosmetic-api';
import { FrameMV2 } from '../../../../src/lib/mv2/background/tabs/frame';

vi.mock('../../../../src/lib/mv2/background/api', () => ({
    engineApi: {},
    tabsApi: {
        getFrameContext: vi.fn(),
    },
}));

vi.mock('../../../../src/lib/mv2/background/app-context', async () => {
    const { MockAppContext } = await import('./mocks/mock-app-context');
    return {
        appContext: vi.fn(() => new MockAppContext()),
    };
});

describe('CosmeticApi injection', () => {
    const tabId = 1;
    const frameId = 2;
    let frame: FrameMV2;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();

        frame = new FrameMV2({
            url: 'https://example.org/',
            tabId,
            frameId,
            parentFrameId: MAIN_FRAME_ID,
            timeStamp: Date.now(),
            documentId: 'document-id',
        });
        frame.preparedCosmeticResult = {
            cssText: 'div { display: none !important; }',
            scriptText: 'console.log("test");',
            extCssRules: null,
            areHitsStatsCollected: false,
        };

        vi.mocked(tabsApi.getFrameContext).mockReturnValue(frame);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        // @ts-ignore - sinon-chrome stub
        browser.webNavigation.getAllFrames.reset();
    });

    it('injects CSS and JS only once for the same frame document', async () => {
        const injectCssSpy = vi.spyOn(CosmeticApi, 'injectCss').mockResolvedValue(undefined);
        const injectScriptSpy = vi.spyOn(CosmeticApi, 'injectScript').mockResolvedValue(undefined);

        await CosmeticApi.applyCss(tabId, frameId);
        await CosmeticApi.applyCss(tabId, frameId);
        await CosmeticApi.applyJs(tabId, frameId);
        await CosmeticApi.applyJs(tabId, frameId);

        expect(injectCssSpy).toHaveBeenCalledOnce();
        expect(injectScriptSpy).toHaveBeenCalledOnce();
    });

    it('stops retrying injection when the frame no longer exists', async () => {
        const injectCssSpy = vi.spyOn(CosmeticApi, 'injectCss')
            .mockRejectedValue(new Error(`Invalid frame IDs: [${frameId}].`));
        // @ts-ignore - sinon-chrome stub
        browser.webNavigation.getAllFrames.resolves([
            { frameId: MAIN_FRAME_ID, url: 'https://example.org/' },
        ]);

        await CosmeticApi.applyCss(tabId, frameId);
        await vi.advanceTimersByTimeAsync(1000);

        expect(injectCssSpy).toHaveBeenCalledOnce();
    });

    it('does not retry injection in a replaced frame context', async () => {
        const injectCssSpy = vi.spyOn(CosmeticApi, 'injectCss')
            .mockRejectedValue(new Error(`Invalid frame IDs: [${frameId}].`));
        // @ts-ignore - sinon-chrome stub
        browser.webNavigation.getAllFrames.resolves([
            { frameId, url: 'https://example.org/' },
        ]);

        const oldFrame = frame;
        const newFrame = new FrameMV2({
            url: oldFrame.url,
            tabId,
            frameId,
            parentFrameId: MAIN_FRAME_ID,
            timeStamp: oldFrame.timeStamp + 50,
            documentId: 'new-document-id',
        });
        newFrame.preparedCosmeticResult = oldFrame.preparedCosmeticResult;
        vi.mocked(tabsApi.getFrameContext)
            .mockReturnValueOnce(oldFrame)
            .mockReturnValue(newFrame);

        await CosmeticApi.applyCss(tabId, frameId);
        await vi.advanceTimersByTimeAsync(1000);

        expect(injectCssSpy).toHaveBeenCalledOnce();
    });

    it('retries injection while the frame context is unchanged', async () => {
        const injectCssSpy = vi.spyOn(CosmeticApi, 'injectCss')
            .mockRejectedValueOnce(new Error('Temporary injection error.'))
            .mockResolvedValueOnce(undefined);
        // @ts-ignore - sinon-chrome stub
        browser.webNavigation.getAllFrames.resolves([
            { frameId, url: 'https://example.org/' },
        ]);

        await CosmeticApi.applyCss(tabId, frameId);
        await vi.advanceTimersByTimeAsync(1000);

        expect(injectCssSpy).toHaveBeenCalledTimes(2);
    });

    it('retries injection when getAllFrames fails', async () => {
        const injectCssSpy = vi.spyOn(CosmeticApi, 'injectCss')
            .mockRejectedValueOnce(new Error('Temporary injection error.'))
            .mockResolvedValueOnce(undefined);
        // @ts-ignore - sinon-chrome stub
        browser.webNavigation.getAllFrames.rejects(new Error('No tab with id'));

        await CosmeticApi.applyCss(tabId, frameId);
        await vi.advanceTimersByTimeAsync(1000);

        expect(injectCssSpy).toHaveBeenCalledTimes(2);
    });
});
