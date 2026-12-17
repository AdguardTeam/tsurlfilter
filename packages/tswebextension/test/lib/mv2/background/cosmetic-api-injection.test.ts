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
});
