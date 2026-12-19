import browser from 'sinon-chrome';
import {
    afterAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import polyfillBrowser from 'webextension-polyfill';

import {
    HTTPMethod,
    MatchingResult,
    type NetworkRule,
    RequestType,
} from '@adguard/tsurlfilter';

import {
    engineApi,
    type RequestContext,
    RequestContextState,
    requestContextStorage,
    tabsApi,
} from '../../../../../../src/lib';
import { BrowserCookieApi } from '../../../../../../src/lib/common/cookie-filtering/browser-cookie-api';
import { FilteringEventType } from '../../../../../../src/lib/common/filtering-log';
import { ContentType } from '../../../../../../src/lib/common/request-type';
import { CookieFiltering } from '../../../../../../src/lib/mv2/background/services/cookie-filtering/cookie-filtering';
import { restoreBrowserStubs, stubBrowserTabsGet } from '../../../../../helpers/browser-stubs';
import { createNetworkRule } from '../../../../../helpers/rule-creator';
import { MockFilteringLog } from '../../../../common/mocks/mock-filtering-log';
import { getNetworkRuleFields } from '../../helpers/rule-fields';

import HttpHeaders = polyfillBrowser.WebRequest.HttpHeaders;

vi.mock('../../../../../../src/lib/common/utils/logger');
vi.mock('../../../../../../src/lib/common/cookie-filtering/browser-cookie-api');
vi.mock('../../../../../../src/lib/mv2/background/engine-api');

BrowserCookieApi.prototype.removeCookie = vi.fn().mockImplementation(() => true);
BrowserCookieApi.prototype.modifyCookie = vi.fn().mockImplementation(() => true);

type SimulatedHeader = {
    name: string;
    value: string;
};

const createTestHeaders = (headers: SimulatedHeader[]): SimulatedHeader[] => [
    { name: 'Header One', value: 'Header Value One' },
    ...headers,
];

afterAll(restoreBrowserStubs);

describe('Cookie filtering', () => {
    let cookieFiltering: CookieFiltering;
    let mockFilteringLog: MockFilteringLog;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let requestId: string;
    let context: RequestContext;

    beforeEach(() => {
        mockFilteringLog = new MockFilteringLog();
        cookieFiltering = new CookieFiltering(mockFilteringLog, engineApi, tabsApi);

        // The store scope resolver asks the browser for the tab state when the
        // tab context is unknown; default to a regular tab.
        stubBrowserTabsGet(vi.fn(async () => ({ incognito: false })));

        requestId = '1';

        context = {
            eventId: '1',
            state: RequestContextState.HeadersReceived,
            requestId,
            requestUrl: 'https://example.org',
            referrerUrl: 'https://example.org',
            requestType: RequestType.Document,
            contentType: ContentType.Document,
            statusCode: 200,
            tabId: 0,
            frameId: 0,
            requestFrameId: 0,
            timestamp: Date.now(),
            thirdParty: false,
            matchingResult: new MatchingResult([], null),
            cookies: undefined,
            contentTypeHeader: undefined,
            method: HTTPMethod.GET,
        };
    });

    /**
     * Passes a request through the cookie filtering handlers.
     *
     * @param rules Rules matching the request.
     * @param requestHeaders Request headers.
     * @param responseHeaders Response headers.
     *
     * @returns True if the response headers were modified.
     */
    const runCase = async (
        rules: NetworkRule[],
        requestHeaders: HttpHeaders,
        responseHeaders?: HttpHeaders,
    ): Promise<boolean> => {
        context.matchingResult = new MatchingResult(rules, null);
        context.requestHeaders = requestHeaders;
        context.responseHeaders = responseHeaders;

        requestContextStorage.set(requestId, context);

        cookieFiltering.onBeforeSendHeaders(context);

        const responseHeadersModified = cookieFiltering.onHeadersReceived(context);

        // Wait for the fire-and-forget `applyRules` promise chain to settle,
        // since it is async and is not awaited by the handlers.
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        requestContextStorage.delete(requestId);

        return responseHeadersModified;
    };

    it('checks empty', async () => {
        const cookieRule = createNetworkRule('||example.org^$cookie=c_user', 1);
        const rules = [
            cookieRule,
        ];

        const requestHeaders = createTestHeaders([]);

        await runCase(rules, requestHeaders);

        expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();
    });

    it('checks remove rule', async () => {
        const cookieRule = createNetworkRule('||example.org^$cookie=c_user', 1);
        const rules = [
            cookieRule,
        ];

        const requestHeaders = createTestHeaders([{
            name: 'Cookie',
            value: 'c_user=test_value',
        }]);

        await runCase(rules, requestHeaders);

        expect(mockFilteringLog.publishEvent).toHaveBeenLastCalledWith({
            type: FilteringEventType.Cookie,
            data: expect.objectContaining({
                frameDomain: 'example.org',
                cookieName: 'c_user',
                isModifyingCookieRule: false,
                requestThirdParty: false,
                ...getNetworkRuleFields(cookieRule),
            }),
        });
    });

    it('checks cookie specific allowlist rule', async () => {
        const cookieRule = createNetworkRule('$cookie=/pick|other/,domain=example.org|other.com', 1);
        const allowlistRule = createNetworkRule('@@||example.org^$cookie=pick', 1);
        const rules = [
            cookieRule,
            allowlistRule,
        ];

        const requestHeaders = createTestHeaders([{
            name: 'Cookie',
            value: 'pick=test_value',
        }]);

        await runCase(rules, requestHeaders);
        expect(mockFilteringLog.publishEvent).toHaveBeenLastCalledWith({
            type: FilteringEventType.Cookie,
            data: expect.objectContaining({
                frameDomain: 'example.org',
                cookieName: 'pick',
                isModifyingCookieRule: false,
                requestThirdParty: false,
                ...getNetworkRuleFields(allowlistRule),
            }),
        });
    });

    // TODO: Add more edge-cases

    it('does not attempt to apply rules if there are no modifying ones', async () => {
        const allowlistRule = createNetworkRule('@@||example.org^$cookie=pick', 1);
        const rules = [allowlistRule];

        const responseHeaders = createTestHeaders([{
            name: 'set-cookie',
            value: 'pick=updated_value',
        }]);

        await runCase(rules, [], responseHeaders);

        expect(mockFilteringLog.publishEvent).toHaveBeenCalledTimes(2);
        expect(mockFilteringLog.publishEvent).toHaveBeenLastCalledWith({
            type: FilteringEventType.Cookie,
            data: expect.objectContaining({
                frameDomain: 'example.org',
                cookieName: 'pick',
                isModifyingCookieRule: false,
                requestThirdParty: false,
                ...getNetworkRuleFields(allowlistRule),
            }),
        });
    });

    it('checks cookie specific allowlist regex rule', async () => {
        const cookieRule = createNetworkRule('||example.org^$cookie=/pick|other/,domain=example.org|other.com', 1);
        const allowlistRule = createNetworkRule('@@||example.org^$cookie=/pick|one_more/', 1);
        const rules = [
            cookieRule,
            allowlistRule,
        ];

        const requestHeaders = createTestHeaders([{
            name: 'Cookie',
            value: 'pick=test_value',
        }]);

        const responseHeaders = createTestHeaders([{
            name: 'Cookie',
            value: 'pick=updated_value',
        }]);

        await runCase(rules, requestHeaders, responseHeaders);
        expect(mockFilteringLog.publishEvent).toHaveBeenLastCalledWith({
            type: FilteringEventType.Cookie,
            data: expect.objectContaining({
                frameDomain: 'example.org',
                cookieName: 'pick',
                isModifyingCookieRule: false,
                requestThirdParty: false,
                ...getNetworkRuleFields(allowlistRule),
            }),
        });
    });

    it('checks modifying rule - max age', async () => {
        const cookieRule = createNetworkRule('||example.org^$cookie=c_user;maxAge=15', 1);
        const rules = [
            cookieRule,
        ];

        const requestHeaders = createTestHeaders([{
            name: 'Cookie',
            value: 'c_user=test_value',
        }]);

        const responseHeaders = createTestHeaders([{
            name: 'Set-Cookie',
            value: 'c_user=new_value',
        }]);

        await runCase(rules, requestHeaders, responseHeaders);

        expect(mockFilteringLog.publishEvent).toHaveBeenLastCalledWith({
            type: FilteringEventType.Cookie,
            data: expect.objectContaining({
                frameDomain: 'example.org',
                cookieName: 'c_user',
                cookieValue: 'new_value',
                isModifyingCookieRule: true,
                requestThirdParty: false,
                ...getNetworkRuleFields(cookieRule),
            }),
        });
    });

    it('checks modifying rule - sameSite', async () => {
        const cookieRule = createNetworkRule('||example.org^$cookie=c_user;sameSite=lax', 1);
        const rules = [
            cookieRule,
        ];

        const requestHeaders = createTestHeaders([{
            name: 'Cookie',
            value: 'c_user=test_value',
        }]);

        await runCase(rules, requestHeaders);

        expect(mockFilteringLog.publishEvent).toHaveBeenLastCalledWith({
            type: FilteringEventType.Cookie,
            data: expect.objectContaining({
                frameDomain: 'example.org',
                cookieName: 'c_user',
                cookieValue: 'test_value',
                isModifyingCookieRule: true,
                requestThirdParty: false,
                ...getNetworkRuleFields(cookieRule),
            }),
        });
    });

    it('applies a modifying rule to a cookie with a space after its SameSite value', async () => {
        const rules = [
            createNetworkRule('||example.org^$cookie=c_user;maxAge=15', 1),
        ];

        const responseHeaders = createTestHeaders([{
            name: 'Set-Cookie',
            value: 'c_user=new_value; Path=/; SameSite=None ; Secure',
        }]);

        const responseHeadersModified = await runCase(rules, createTestHeaders([]), responseHeaders);

        expect(responseHeadersModified).toBe(true);
        expect(responseHeaders).toHaveLength(2);
        expect(responseHeaders[0]).toStrictEqual({ name: 'Header One', value: 'Header Value One' });
        expect(responseHeaders[1].value!.split('; ')).toStrictEqual(expect.arrayContaining([
            'c_user=new_value',
            'Max-Age=15',
            'Secure',
            'SameSite=None',
        ]));
    });

    it('keeps the attributes followed by a space when a rule modifies the cookie', async () => {
        const rules = [
            createNetworkRule('||example.org^$cookie=c_user;maxAge=15', 1),
        ];

        const responseHeaders = createTestHeaders([{
            name: 'Set-Cookie',
            value: 'c_user=new_value ; Path=/ ; HttpOnly ; Secure ; SameSite=None',
        }]);

        const responseHeadersModified = await runCase(rules, createTestHeaders([]), responseHeaders);

        expect(responseHeadersModified).toBe(true);
        expect(responseHeaders).toHaveLength(2);
        expect(responseHeaders[1].value!.split('; ')).toStrictEqual(expect.arrayContaining([
            'Max-Age=15',
            'HttpOnly',
            'Secure',
            'SameSite=None',
        ]));
    });

    it('keeps the other header changes when a modified cookie cannot be written back', async () => {
        const rules = [
            createNetworkRule('||example.org^$cookie=c_blocked', 1),
            createNetworkRule('||example.org^$cookie=c_unwritable;maxAge=15', 1),
            createNetworkRule('||example.org^$cookie=c_user;maxAge=15', 1),
        ];

        // A header value outside of Latin-1 cannot be put into a `Set-Cookie` header.
        const unwritableHeader = { name: 'Set-Cookie', value: 'c_unwritable=10€; Path=/' };
        const responseHeaders = createTestHeaders([
            { name: 'Set-Cookie', value: 'c_blocked=value; Path=/' },
            unwritableHeader,
            { name: 'Set-Cookie', value: 'c_user=new_value; Path=/' },
        ]);

        const responseHeadersModified = await runCase(rules, createTestHeaders([]), responseHeaders);

        expect(responseHeadersModified).toBe(true);
        expect(responseHeaders).toHaveLength(3);
        expect(responseHeaders[0]).toStrictEqual({ name: 'Header One', value: 'Header Value One' });
        expect(responseHeaders[1]).toStrictEqual(unwritableHeader);
        expect(responseHeaders[2].value!.split('; ')).toStrictEqual(expect.arrayContaining([
            'c_user=new_value',
            'Max-Age=15',
        ]));
    });

    it('checks remove rule - third-party cases', async () => {
        context.thirdParty = true;

        const thirdPartyCookieRule = createNetworkRule('||example.org^$third-party,cookie=third_party_user', 1);
        const rules = [
            createNetworkRule('||example.org^$cookie=c_user', 1),
            thirdPartyCookieRule,
        ];

        const requestHeaders = createTestHeaders([{
            name: 'Cookie',
            value: 'smth=test_value',
        }]);

        const setCookieHeader = { name: 'set-cookie', value: 'third_party_user=test;' };
        const responseHeaders = [setCookieHeader];

        await runCase(rules, requestHeaders, responseHeaders);

        expect(mockFilteringLog.publishEvent).toHaveBeenLastCalledWith(
            expect.objectContaining({
                type: FilteringEventType.Cookie,
                data: expect.objectContaining({
                    frameDomain: 'example.org',
                    cookieName: 'third_party_user',
                    isModifyingCookieRule: false,
                    requestThirdParty: true,
                    ...getNetworkRuleFields(thirdPartyCookieRule),
                }),
            }),
        );
    });

    it('filters blocking rules', async () => {
        const rules = [
            createNetworkRule('||example.org^$cookie=c_user', 1),
            createNetworkRule('||example.org^$third-party,cookie=third_party_user', 1),
            createNetworkRule('||example.org^$cookie=m_user;sameSite=lax', 1),
        ];

        await tabsApi.start();

        browser.tabs.onCreated.dispatch({ id: 0, url: 'https://example.org' });

        vi.spyOn(engineApi, 'matchRequest').mockImplementationOnce(() => new MatchingResult(rules, null));

        expect(cookieFiltering.getBlockingRules(context.referrerUrl, context.tabId, context.frameId)).toHaveLength(2);

        requestContextStorage.delete(requestId);

        tabsApi.stop();
    });

    it('checks invalids', async () => {
        const rules: NetworkRule[] = [];

        context.matchingResult = new MatchingResult(rules, null);
        requestContextStorage.set(requestId, context);

        cookieFiltering.onBeforeSendHeaders(context);

        cookieFiltering.onHeadersReceived(context);

        expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();

        requestContextStorage.delete(requestId);

        requestId += 1;
        requestContextStorage.set(requestId, context);

        cookieFiltering.onBeforeSendHeaders(context);

        cookieFiltering.onHeadersReceived(context);

        expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();

        requestContextStorage.delete(requestId);
    });
});
