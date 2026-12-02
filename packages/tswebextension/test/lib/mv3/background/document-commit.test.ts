import sinonChrome from 'sinon-chrome';
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CosmeticResult, type ScriptletData } from '@adguard/tsurlfilter';

import { MAIN_FRAME_ID } from '../../../../src/lib/common/constants';
import { MESSAGE_HANDLER_NAME, MessageType } from '../../../../src/lib/common/message-constants';
import { MessagesApi } from '../../../../src/lib/mv3/background/messages-api';
import { MAX_URL_LENGTH, RequestEvents } from '../../../../src/lib/mv3/background/request/events/request-events';
import {
    removeParamInjectionService,
} from '../../../../src/lib/mv3/background/services/remove-param-injection-service';
import { WebRequestApi } from '../../../../src/lib/mv3/background/web-request-api';
import { FrameMV3, type PreparedCosmeticResultMV3 } from '../../../../src/lib/mv3/tabs/frame';
import { tabsApi } from '../../../../src/lib/mv3/tabs/tabs-api';
import { TabsCosmeticInjector } from '../../../../src/lib/mv3/tabs/tabs-cosmetic-injector';
import { createCosmeticRule } from '../../../helpers/rule-creator';

const { appContextMock, engineApiMock } = vi.hoisted(() => ({
    appContextMock: {
        isStorageInitialized: true,
        isAppStarted: true,
        startTimeMs: 1,
        cosmeticsInjectedOnStartup: false,
        configuration: {
            settings: {
                collectStats: false,
                debugScriptlets: false,
            },
        },
    },
    engineApiMock: {
        matchCosmetic: vi.fn(),
        matchRequest: vi.fn(),
        getCosmeticResult: vi.fn(),
        isLocalFilter: vi.fn(() => true),
        isUserRulesFilter: vi.fn(() => false),
    },
}));

vi.mock('../../../../src/lib/mv3/background/app-context', () => ({
    appContext: appContextMock,
}));

vi.mock('../../../../src/lib/mv3/background/engine-api', () => ({
    engineApi: engineApiMock,
}));

vi.mock('../../../../src/lib/mv3/background/document-api', () => ({
    DocumentApi: {
        matchFrame: vi.fn(() => null),
    },
}));

vi.mock('../../../../src/lib/mv3/background/services/remove-param-injection-service', () => ({
    removeParamInjectionService: {
        invalidateTab: vi.fn(),
        injectRemoveParam: vi.fn(),
    },
}));

const TAB_ID = 1;
const PAGE_URL = 'https://example.org/page';
const OTHER_PAGE_URL = 'https://example.org/other';
const SUBFRAME_ID = 5;
const SUBFRAME_URL = 'https://frame.example.org/widget';
const ASSISTANT_FRAME_ID = 7;
const ASSISTANT_FRAME_URL = 'about:blank';
const NAVIGATION_REQUEST_ID = 'navigation-request';
const PREFETCH_REQUEST_ID = 'prefetch-request';
const FIRST_DOCUMENT_ID = 'DOCUMENT-1';
const SECOND_DOCUMENT_ID = 'DOCUMENT-2';
const CSS_TEXT = 'h1 { display: none !important; }';

const scriptletData: ScriptletData = {
    func: (): void => {},
    params: {
        name: 'log',
        args: [],
        engine: 'test',
        version: '1.0.0',
        verbose: false,
    },
};

/**
 * Creates the cosmetic result which is prepared for a frame when its
 * navigation request starts.
 *
 * @returns Prepared cosmetic result with a stylesheet and a scriptlet.
 */
const createPreparedCosmeticResult = (): PreparedCosmeticResultMV3 => ({
    cssText: CSS_TEXT,
    areHitsStatsCollected: false,
    localRules: {
        scriptTexts: [],
        scriptletDataList: [scriptletData],
        rawRules: [],
    },
    remoteRules: {
        scriptText: '',
        rawRules: [],
    },
});

/**
 * Puts the tab into the state it has after a navigation request has started
 * in the frame: the frame context exists and its cosmetic result is prepared.
 *
 * @param url Url of the navigation request.
 * @param frameId Frame id.
 */
const startNavigation = (url: string, frameId = MAIN_FRAME_ID): void => {
    tabsApi.createTabContextIfNotExists(TAB_ID, PAGE_URL);

    const frame = new FrameMV3({
        tabId: TAB_ID,
        frameId,
        parentFrameId: frameId === MAIN_FRAME_ID ? -1 : MAIN_FRAME_ID,
        url,
        timeStamp: Date.now(),
    });
    frame.preparedCosmeticResult = createPreparedCosmeticResult();

    tabsApi.setFrameContext(TAB_ID, frameId, frame);
};

/**
 * Makes the browser send the navigation request of the main frame, and no web
 * navigation events. The cosmetic result of the frame is prepared by the
 * request handler from the rules the engine returns.
 *
 * @param url Url of the navigation request.
 */
const sendNavigationRequest = (url: string): void => {
    const cosmeticResult = new CosmeticResult();
    cosmeticResult.CSS.append(createCosmeticRule('example.org#$#h1 { color: red !important; }', 1));
    engineApiMock.matchRequest.mockReturnValue({
        getCosmeticOption: vi.fn(),
        getBasicResult: vi.fn(() => null),
        getPopupRule: vi.fn(() => null),
    });
    engineApiMock.getCosmeticResult.mockReturnValue(cosmeticResult);

    sinonChrome.webRequest.onBeforeRequest.dispatch({
        requestId: NAVIGATION_REQUEST_ID,
        tabId: TAB_ID,
        frameId: MAIN_FRAME_ID,
        parentFrameId: -1,
        type: 'main_frame',
        method: 'GET',
        url,
        timeStamp: Date.now(),
    });
};

/**
 * Makes the browser prefetch a page for the document which the main frame
 * shows, and receive the response.
 *
 * @param url Url of the prefetched page.
 */
const prefetchPage = (url: string): void => {
    const details = {
        requestId: PREFETCH_REQUEST_ID,
        tabId: TAB_ID,
        frameId: MAIN_FRAME_ID,
        parentFrameId: -1,
        // Only prefetch requests of the main frame have a document id.
        documentId: FIRST_DOCUMENT_ID,
        type: 'main_frame',
        method: 'GET',
        url,
        timeStamp: Date.now(),
    };

    sinonChrome.webRequest.onBeforeRequest.dispatch(details);
    sinonChrome.webRequest.onResponseStarted.dispatch({ ...details, statusCode: 200 });
};

/**
 * Makes the browser receive the response to the navigation request of the
 * main frame.
 *
 * @param url Url the response came from.
 */
const startResponse = (url: string): void => {
    sinonChrome.webRequest.onResponseStarted.dispatch({
        requestId: NAVIGATION_REQUEST_ID,
        tabId: TAB_ID,
        frameId: MAIN_FRAME_ID,
        parentFrameId: -1,
        type: 'main_frame',
        method: 'GET',
        statusCode: 200,
        url,
        timeStamp: Date.now(),
    });
};

/**
 * Makes the browser report the commit of a document.
 *
 * @param documentId Document id.
 * @param url Document url.
 * @param frameId Frame id.
 */
const reportCommit = (documentId: string, url = PAGE_URL, frameId = MAIN_FRAME_ID): void => {
    sinonChrome.webNavigation.onCommitted.dispatch({
        tabId: TAB_ID,
        frameId,
        documentId,
        url,
        timeStamp: Date.now(),
    });
};

/**
 * Makes the content script of a document ask for cosmetic data.
 *
 * @param documentId Document id.
 * @param documentUrl Document url.
 * @param frameId Frame id.
 * @param reapplyHits Whether the document asks to re-apply hits, which it
 * does long after its start.
 *
 * @returns Promise that resolves when the request is answered.
 */
const startContentScript = async (
    documentId: string,
    documentUrl = PAGE_URL,
    frameId = MAIN_FRAME_ID,
    reapplyHits = false,
): Promise<void> => {
    const messagesApi = new MessagesApi(
        { isStarted: true } as any,
        tabsApi,
        {} as any,
    );

    await messagesApi.handleMessage({
        handlerName: MESSAGE_HANDLER_NAME,
        type: MessageType.GetCosmeticData,
        payload: reapplyHits ? { documentUrl, reapplyHits } : { documentUrl },
    }, {
        tab: { id: TAB_ID, url: PAGE_URL },
        frameId,
        documentId,
    } as any);
};

const frameTarget = { tabId: TAB_ID, frameIds: [MAIN_FRAME_ID] };
const firstDocumentTarget = { tabId: TAB_ID, documentIds: [FIRST_DOCUMENT_ID] };
const secondDocumentTarget = { tabId: TAB_ID, documentIds: [SECOND_DOCUMENT_ID] };

/**
 * Returns the targets of all stylesheets inserted so far.
 *
 * @returns Injection targets in the order of insertion.
 */
const getCssTargets = (): unknown[] => {
    return vi.mocked(chrome.scripting.insertCSS).mock.calls.map(([injection]) => injection.target);
};

/**
 * Returns the targets of all scripts executed so far.
 *
 * @returns Injection targets in the order of execution.
 */
const getScriptTargets = (): unknown[] => {
    return vi.mocked(chrome.scripting.executeScript).mock.calls.map(([injection]) => injection.target);
};

describe('Cosmetic rules injection on document commit', () => {
    beforeAll(() => {
        RequestEvents.init();
    });

    beforeEach(() => {
        vi.mocked(chrome.scripting.insertCSS).mockReset();
        vi.mocked(chrome.scripting.executeScript).mockReset();
        vi.mocked(removeParamInjectionService.injectRemoveParam).mockReset();
        engineApiMock.matchCosmetic.mockReturnValue(new CosmeticResult());
        appContextMock.cosmeticsInjectedOnStartup = false;

        WebRequestApi.start();
    });

    afterEach(() => {
        WebRequestApi.stop();
        tabsApi.context.clear();
    });

    it('injects into the frame when the browser reports the commit', async () => {
        startNavigation(PAGE_URL);

        reportCommit(FIRST_DOCUMENT_ID);

        expect(chrome.scripting.insertCSS).toHaveBeenCalledWith({
            css: CSS_TEXT,
            origin: 'USER',
            target: frameTarget,
        });
        await vi.waitFor(() => expect(getScriptTargets()).toEqual([frameTarget]));
        expect(removeParamInjectionService.injectRemoveParam).toHaveBeenCalledWith(TAB_ID, MAIN_FRAME_ID, PAGE_URL);
    });

    it('does not inject again when the content script starts after the reported commit', async () => {
        startNavigation(PAGE_URL);

        reportCommit(FIRST_DOCUMENT_ID);
        await startContentScript(FIRST_DOCUMENT_ID);

        await vi.waitFor(() => expect(getScriptTargets()).toEqual([frameTarget]));
        expect(getCssTargets()).toEqual([frameTarget]);
        expect(removeParamInjectionService.injectRemoveParam).toHaveBeenCalledTimes(1);
    });

    it('injects into the document when the browser does not report the commit', async () => {
        startNavigation(PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID);

        expect(chrome.scripting.insertCSS).toHaveBeenCalledWith({
            css: CSS_TEXT,
            origin: 'USER',
            target: firstDocumentTarget,
        });
        await vi.waitFor(() => expect(getScriptTargets()).toEqual([firstDocumentTarget]));
        expect(getCssTargets()).toEqual([firstDocumentTarget]);
        expect(removeParamInjectionService.injectRemoveParam).toHaveBeenCalledWith(TAB_ID, MAIN_FRAME_ID, PAGE_URL);
        expect(tabsApi.getByDocumentId(TAB_ID, FIRST_DOCUMENT_ID)).toBe(tabsApi.getFrameContext(TAB_ID, MAIN_FRAME_ID));
    });

    it('does not inject again when the commit is reported after the content script has started', async () => {
        startNavigation(PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID);
        reportCommit(FIRST_DOCUMENT_ID);

        await vi.waitFor(() => expect(getScriptTargets()).toEqual([firstDocumentTarget]));
        expect(getCssTargets()).toEqual([firstDocumentTarget]);
        expect(removeParamInjectionService.injectRemoveParam).toHaveBeenCalledTimes(1);
    });

    it('does not inject again when the content script repeats its request', async () => {
        startNavigation(PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID);
        await startContentScript(FIRST_DOCUMENT_ID);

        await vi.waitFor(() => expect(getScriptTargets()).toEqual([firstDocumentTarget]));
        expect(getCssTargets()).toEqual([firstDocumentTarget]);
    });

    it('injects into every next document whose commit is not reported', async () => {
        startNavigation(PAGE_URL);
        await startContentScript(FIRST_DOCUMENT_ID);

        // The page is reloaded.
        startNavigation(PAGE_URL);
        await startContentScript(SECOND_DOCUMENT_ID);

        expect(getCssTargets()).toEqual([firstDocumentTarget, secondDocumentTarget]);
    });

    it('injects into a document whose url differs from the request url in the fragment only', async () => {
        startNavigation(PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID, `${PAGE_URL}#section`);

        expect(getCssTargets()).toEqual([firstDocumentTarget]);
    });

    it('injects into a document of which the browser has sent the navigation request only', async () => {
        sendNavigationRequest(PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID);

        expect(getCssTargets()).toEqual([firstDocumentTarget]);
    });

    it('injects into a document whose url is longer than a request url can be', async () => {
        const longUrl = `${PAGE_URL}?query=${'a'.repeat(MAX_URL_LENGTH)}`;
        sendNavigationRequest(longUrl);

        await startContentScript(FIRST_DOCUMENT_ID, longUrl);

        expect(getCssTargets()).toEqual([firstDocumentTarget]);
    });

    it('injects into a document whose url the browser has sent with the response only', async () => {
        // From the second DNR redirect in a row the browser does not send
        // `onBeforeRequest` for the new url, e.g. when several `$removeparam`
        // rules apply to one url.
        sendNavigationRequest(`${PAGE_URL}?first=1&second=2`);
        sendNavigationRequest(`${PAGE_URL}?second=2`);
        startResponse(PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID);

        expect(getCssTargets()).toEqual([firstDocumentTarget]);
    });

    it('injects into a document that has prefetched another page before its content script started', async () => {
        sendNavigationRequest(PAGE_URL);
        startResponse(PAGE_URL);
        prefetchPage(OTHER_PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID);

        expect(getCssTargets()).toEqual([firstDocumentTarget]);
    });

    it('does not inject rules prepared for the next navigation into the current document', async () => {
        // The frame is already navigating to another page when the content
        // script of the current document asks for cosmetic data.
        startNavigation(OTHER_PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID, PAGE_URL);

        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();
        expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
        expect(removeParamInjectionService.injectRemoveParam).not.toHaveBeenCalled();

        // The commit of the next document is still handled.
        reportCommit(SECOND_DOCUMENT_ID, OTHER_PAGE_URL);

        expect(getCssTargets()).toEqual([frameTarget]);
    });

    it('does not inject into a frame that has no context', async () => {
        startNavigation(PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID, SUBFRAME_URL, SUBFRAME_ID);

        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();
        expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
        expect(removeParamInjectionService.injectRemoveParam).not.toHaveBeenCalled();
    });

    it('does not inject into the assistant frame when its content script starts', async () => {
        startNavigation(PAGE_URL);
        startNavigation(ASSISTANT_FRAME_URL, ASSISTANT_FRAME_ID);
        tabsApi.setAssistantInitTimestamp(TAB_ID);

        reportCommit(FIRST_DOCUMENT_ID, ASSISTANT_FRAME_URL, ASSISTANT_FRAME_ID);
        await startContentScript(FIRST_DOCUMENT_ID, ASSISTANT_FRAME_URL, ASSISTANT_FRAME_ID);

        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();
        expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
    });

    it('does not take a request to re-apply hits for a commit', async () => {
        startNavigation(PAGE_URL);

        await startContentScript(FIRST_DOCUMENT_ID, PAGE_URL, MAIN_FRAME_ID, true);

        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();
        expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
        expect(removeParamInjectionService.injectRemoveParam).not.toHaveBeenCalled();
    });

    it('injects on the reported commit of a document that was skipped on startup', async () => {
        const cosmeticResult = new CosmeticResult();
        cosmeticResult.CSS.append(createCosmeticRule('example.org#$#h1 { color: red !important; }', 1));
        engineApiMock.matchRequest.mockReturnValue({ getCosmeticOption: vi.fn() });
        engineApiMock.getCosmeticResult.mockReturnValue(cosmeticResult);
        sinonChrome.tabs.query.resolves([{ id: TAB_ID, url: PAGE_URL }]);
        sinonChrome.webNavigation.getAllFrames.resolves([{
            frameId: MAIN_FRAME_ID,
            parentFrameId: -1,
            url: PAGE_URL,
            documentId: FIRST_DOCUMENT_ID,
        }]);
        // The background has been restarted: open tabs are not injected again.
        appContextMock.cosmeticsInjectedOnStartup = true;

        await TabsCosmeticInjector.processOpenTabs();

        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();

        // The document was committed while the background was starting, and
        // its commit is reported after the open tabs have been processed.
        reportCommit(FIRST_DOCUMENT_ID);

        expect(getCssTargets()).toEqual([frameTarget]);
    });
});
