import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import browser from 'webextension-polyfill';

import { RemoveParamModifier } from '@adguard/tsurlfilter';

import { MAIN_FRAME_ID } from '../../../../../src/lib/common/constants';
import { REMOVE_PARAM_READY_MESSAGE_TYPE } from '../../../../../src/lib/common/message-constants';
import { logger } from '../../../../../src/lib/common/utils/logger';
import { getRemoveParamDescriptors } from '../../../../../src/lib/common/utils/remove-param-rules';
import {
    RemoveParamInjectionService,
} from '../../../../../src/lib/mv2/background/services/remove-param-injection-service';
import { TabsApi } from '../../../../../src/lib/mv2/background/tabs';

// Mock dependencies
vi.mock('webextension-polyfill', () => {
    const addListener = vi.fn();
    const removeListener = vi.fn();
    return {
        default: {
            webNavigation: {
                onHistoryStateUpdated: { addListener, removeListener },
                onReferenceFragmentUpdated: {
                    addListener: vi.fn(),
                    removeListener: vi.fn(),
                },
            },
            tabs: {
                onRemoved: {
                    addListener: vi.fn(),
                    removeListener: vi.fn(),
                },
                sendMessage: vi.fn().mockResolvedValue(undefined),
                executeScript: vi.fn().mockResolvedValue(undefined),
            },
            runtime: {
                onMessage: {
                    addListener: vi.fn(),
                    removeListener: vi.fn(),
                },
            },
        },
    };
});

vi.mock('../../../../../src/lib/mv2/background/tabs', () => ({
    TabsApi: {
        injectScript: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../../../src/lib/common/utils/remove-param-rules', async (importOriginal) => {
    const actual = await importOriginal() as Record<string, unknown>;
    return {
        ...actual,
        getRemoveParamDescriptors: vi.fn(() => null),
    };
});

vi.mock('../../../../../src/lib/common/content-script/remove-param-main-world', () => ({
    patchHistoryForRemoveParam: vi.fn(),
}));

vi.mock('../../../../../src/lib/common/utils/rule-text-provider', () => ({
    getRuleTexts: vi.fn(() => ({ appliedRuleText: 'rule-text', originalRuleText: null })),
}));

vi.mock('../../../../../src/lib/common/utils/nanoid', () => ({
    nanoid: vi.fn(() => 'mock-event-id'),
}));

vi.mock('../../../../../src/lib/common/utils/url', () => ({
    getDomain: vi.fn(() => 'example.com'),
}));

describe('RemoveParamInjectionService (MV2)', () => {
    let service: RemoveParamInjectionService;
    let mockTabsApi: any;
    let mockEngineApi: any;
    let mockFilteringLog: any;
    let errorSpy: ReturnType<typeof vi.spyOn>;

    /**
     * Creates descriptors and matching rules for a `$removeparam=utm_source`
     * rule.
     *
     * @returns Descriptors and rules returned by the descriptor resolver.
     */
    const createRemoveParamData = (): any => {
        const modifier = new RemoveParamModifier('utm_source');
        return {
            descriptors: [{
                value: 'utm_source',
                isAllowlist: false,
                isImportant: false,
                isPathIndependent: true,
                filterId: 1,
                ruleIndex: 0,
                ruleText: '||example.com^$removeparam=utm_source',
            }],
            rules: [
                {
                    isAllowlist: (): boolean => false,
                    isOptionEnabled: (): boolean => false,
                    getFilterListId: (): number => 1,
                    getIndex: (): number => 0,
                    getAdvancedModifier: (): any => modifier,
                    getAdvancedModifierValue: (): string => 'utm_source',
                },
            ],
        };
    };

    /**
     * Sets up tab context and descriptor resolution for a matching rule.
     */
    const mockMatchingDescriptors = (): void => {
        const data = createRemoveParamData();
        mockTabsApi.getTabContext.mockReturnValue({
            info: { url: 'https://example.com/' },
            mainFrameRule: null,
        });
        vi.mocked(getRemoveParamDescriptors).mockReturnValue(data);
    };

    /**
     * Sends the readiness handshake for the pending injection.
     *
     * @param appliedInitial Whether the patch reported the initial pass.
     */
    const confirmPendingInjection = (appliedInitial = true): void => {
        const nonces = Array.from((service as any).pendingConfirmations.keys()) as string[];
        const nonce = nonces[nonces.length - 1];

        (service as any).onRuntimeMessageHandler({
            type: REMOVE_PARAM_READY_MESSAGE_TYPE,
            nonce,
            appliedInitial,
        });
    };

    beforeEach(() => {
        mockTabsApi = {
            getTabContext: vi.fn(),
        };
        mockEngineApi = {};
        mockFilteringLog = {
            publishEvent: vi.fn(),
        };
        service = new RemoveParamInjectionService(
            mockTabsApi,
            mockEngineApi,
            mockFilteringLog,
        );
        vi.clearAllMocks();
        errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        service.stop();
        vi.useRealTimers();
        errorSpy.mockRestore();
    });

    describe('start/stop', () => {
        it('registers event listeners on start', () => {
            service.start();
            expect(browser.webNavigation.onHistoryStateUpdated.addListener)
                .toHaveBeenCalledOnce();
            expect(browser.webNavigation.onReferenceFragmentUpdated.addListener)
                .toHaveBeenCalledOnce();
            expect(browser.tabs.onRemoved.addListener)
                .toHaveBeenCalledOnce();
            expect(browser.runtime.onMessage.addListener)
                .toHaveBeenCalledOnce();
        });

        it('removes event listeners and clears state on stop', () => {
            service.start();
            service.stop();
            expect(browser.webNavigation.onHistoryStateUpdated.removeListener)
                .toHaveBeenCalledOnce();
            expect(browser.webNavigation.onReferenceFragmentUpdated.removeListener)
                .toHaveBeenCalledOnce();
            expect(browser.tabs.onRemoved.removeListener)
                .toHaveBeenCalledOnce();
            expect(browser.runtime.onMessage.removeListener)
                .toHaveBeenCalledOnce();
        });
    });

    describe('invalidateTab', () => {
        it('removes tab from injection tracking', () => {
            // Access private map via any cast for testing
            (service as any).removeParamInjections.set(1, { nonce: 'nonce-1', secret: 'secret-1' });
            service.invalidateTab(1);
            expect((service as any).removeParamInjections.has(1)).toBe(false);
        });

        it('does nothing for untracked tab', () => {
            expect(() => service.invalidateTab(999)).not.toThrow();
        });
    });

    describe('injectRemoveParam', () => {
        it('skips non-http URLs', () => {
            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'chrome-extension://abc/page.html',
            );
            expect(mockTabsApi.getTabContext).not.toHaveBeenCalled();
        });

        it('skips non-main-frame requests', () => {
            service.injectRemoveParam(
                1,
                1,
                'https://example.com',
            );
            expect(mockTabsApi.getTabContext).not.toHaveBeenCalled();
        });

        it('skips when no tab context', () => {
            mockTabsApi.getTabContext.mockReturnValue(null);
            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com',
            );
            expect(mockTabsApi.getTabContext).toHaveBeenCalledWith(1);
        });

        it('stores and logs only after the main-world patch confirms', async () => {
            mockMatchingDescriptors();

            const promise = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            // Should inject the main-world patch script via <script> element bridge
            expect(browser.tabs.executeScript).toHaveBeenCalledWith(
                1,
                expect.objectContaining({
                    frameId: MAIN_FRAME_ID,
                    runAt: 'document_start',
                    matchAboutBlank: true,
                    code: expect.stringContaining('createElement'),
                }),
            );

            // Neither the store nor the filtering log is updated before the
            // readiness confirmation arrives.
            expect(
                (service as any).removeParamInjections.has(1),
            ).toBe(false);
            expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();

            confirmPendingInjection();
            await promise;

            expect(
                (service as any).removeParamInjections.has(1),
            ).toBe(true);
            expect(mockFilteringLog.publishEvent).toHaveBeenCalledOnce();
        });

        it('logs the injection URL when the page replaces it before the confirmation', async () => {
            mockMatchingDescriptors();

            const injection = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            // The patch's initial pass cleaned the URL through `replaceState`
            // before the readiness message arrived, so the newest URL already
            // differs from the injection URL.
            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/');

            confirmPendingInjection();
            await injection;

            // The removal that happened on install is logged for the URL the
            // descriptors were matched for, not for the cleaned URL.
            expect(mockFilteringLog.publishEvent).toHaveBeenCalledOnce();
            expect(mockFilteringLog.publishEvent.mock.calls[0][0].data.requestUrl).toBe(
                'https://example.com/?utm_source=test',
            );
        });

        it('does not log the injection URL when the page left it before the patch installed', async () => {
            mockMatchingDescriptors();

            const injection = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            // The page navigated to another route before the patch installed,
            // so the patch skipped its initial pass on the injection URL.
            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/next');

            confirmPendingInjection(false);
            await injection;

            // The update for the new URL logs no removal, because the
            // parameter is absent there. The skipped initial pass must not be
            // reported either.
            expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();
        });

        it('does nothing when the page CSP blocks the patch', async () => {
            vi.useFakeTimers();
            mockMatchingDescriptors();

            const promise = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            // The bridge script runs, but the blocked inline script never
            // sends the readiness handshake. The confirmation times out.
            await vi.advanceTimersByTimeAsync(1000);
            await promise;

            expect(
                (service as any).removeParamInjections.has(1),
            ).toBe(false);
            expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledOnce();
            expect(errorSpy.mock.calls[0][0]).toContain(
                '[tsweb.RemoveParamInjectionService.executeInjection]',
            );
            expect(errorSpy.mock.calls[0][0]).toContain('tab 1, frame 0');
        });

        it('does nothing when executeScript rejects', async () => {
            mockMatchingDescriptors();
            vi.mocked(browser.tabs.executeScript).mockRejectedValueOnce(new Error('no tab'));

            await service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            expect(
                (service as any).removeParamInjections.has(1),
            ).toBe(false);
            expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledOnce();
        });

        it('does not retry an injection that failed for the same document', async () => {
            vi.useFakeTimers();
            mockMatchingDescriptors();

            const failed = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            await vi.advanceTimersByTimeAsync(1000);
            await failed;
            expect(errorSpy).toHaveBeenCalledOnce();
            vi.mocked(browser.tabs.executeScript).mockClear();

            // A route change in the same document resolves the same rules and
            // would fail again after the same timeout.
            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/next?utm_source=test');
            await vi.advanceTimersByTimeAsync(1000);

            expect(browser.tabs.executeScript).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledOnce();
        });

        it('retries the injection after a new document invalidates the tab', async () => {
            vi.useFakeTimers();
            mockMatchingDescriptors();

            const failed = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            await vi.advanceTimersByTimeAsync(1000);
            await failed;
            vi.mocked(browser.tabs.executeScript).mockClear();

            service.invalidateTab(1);
            const retry = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            expect(browser.tabs.executeScript).toHaveBeenCalledOnce();

            confirmPendingInjection();
            await retry;
        });

        it('passes the matched URL and the shared readiness message type to the main-world patch', () => {
            mockMatchingDescriptors();

            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            // Pin the wire value once. A change to the constant without a
            // change to the handshake then fails the assertions below.
            expect(REMOVE_PARAM_READY_MESSAGE_TYPE).toBe('adguard:removeparam:ready');

            const call: any = vi.mocked(browser.tabs.executeScript).mock.calls[0];
            const { code } = call[1] as { code: string };
            const escapedReadyType = JSON.stringify(
                JSON.stringify(REMOVE_PARAM_READY_MESSAGE_TYPE),
            ).slice(1, -1);

            // The matched URL and the type are the last two arguments of the
            // serialized patch call. A hardcoded literal with an old value
            // fails after the constant changes, unlike a plain substring check
            // over the whole bridge.
            const escapedUrl = JSON.stringify(
                JSON.stringify('https://example.com/?utm_source=test'),
            ).slice(1, -1);
            expect(code).toContain(`, ${escapedUrl}, ${escapedReadyType});`);

            // The bridge forwards only the same type for the same nonce, so a
            // readiness signal from another source cannot confirm the patch,
            // and it passes the initial-pass flag to the background.
            expect(code).toContain('event.data.type !== readyType');
            expect(code).toContain('event.data.nonce !== nonce');
            expect(code).toContain('appliedInitial: event.data.appliedInitial === true');
        });

        it('does not inject scripts when descriptors are null', () => {
            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue(null);

            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/',
            );

            expect(browser.tabs.executeScript).not.toHaveBeenCalled();
        });
    });

    describe('onTabRemoved', () => {
        it('cleans up injection tracking when a tab is closed', () => {
            (service as any).removeParamInjections.set(42, { nonce: 'nonce-42', secret: 'secret-42' });

            // Call the private method via the bound handler
            (service as any).onTabRemoved(42);

            expect(
                (service as any).removeParamInjections.has(42),
            ).toBe(false);
        });

        it('cancels a pending injection confirmation when a tab is closed', async () => {
            mockMatchingDescriptors();

            const promise = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            expect(
                (service as any).pendingConfirmations.size,
            ).toBe(1);

            (service as any).onTabRemoved(1);
            await promise;

            expect(
                (service as any).pendingConfirmations.size,
            ).toBe(0);
            expect(
                (service as any).removeParamInjections.has(1),
            ).toBe(false);
            expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();
        });
    });

    describe('onUrlUpdated', () => {
        it('calls injectRemoveParam for tabs without existing injection', () => {
            mockTabsApi.getTabContext.mockReturnValue(null);

            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/new-page');

            // Should attempt injection (will fail at getTabContext, but proves the path)
            expect(mockTabsApi.getTabContext).toHaveBeenCalledWith(1);
        });

        it('logs an unexpected rejection from injectRemoveParam', async () => {
            mockTabsApi.getTabContext.mockReturnValue(null);
            const injectionSpy = vi.spyOn(service, 'injectRemoveParam')
                .mockRejectedValueOnce(new Error('unexpected failure'));

            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/new-page');

            await vi.waitFor(() => {
                expect(errorSpy).toHaveBeenCalledOnce();
            });
            expect(errorSpy.mock.calls[0][0]).toContain(
                '[tsweb.AbstractRemoveParamInjectionService.onUrlUpdated]',
            );
            expect(errorSpy.mock.calls[0][1]).toBeInstanceOf(Error);

            injectionSpy.mockRestore();
        });

        it('sends descriptor update for tabs with existing injection', () => {
            (service as any).removeParamInjections.set(1, { nonce: 'existing-nonce', secret: 'existing-secret' });

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [],
                rules: [],
            });

            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/spa-page');

            // Should use browser.tabs.executeScript for descriptor update
            // instead of TabsApi.injectScript (full re-injection)
            expect(TabsApi.injectScript).not.toHaveBeenCalled();

            // The URL must be the last argument. With any other order the
            // page drops every update as stale, so the assertion pins the
            // whole main-world call.
            const expectedMainWorldCode = [
                'if(typeof window["existing-nonce"]=="function"){',
                'window["existing-nonce"]("existing-secret",[],"https://example.com/spa-page")}',
            ].join('');

            expect(browser.tabs.executeScript).toHaveBeenCalledWith(
                1,
                expect.objectContaining({
                    frameId: MAIN_FRAME_ID,
                    code: expect.stringContaining(JSON.stringify(expectedMainWorldCode)),
                }),
            );
        });

        it('sends descriptor updates after a confirmed injection', async () => {
            mockMatchingDescriptors();

            const injection = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            confirmPendingInjection();
            await injection;

            vi.mocked(browser.tabs.executeScript).mockClear();
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [],
                rules: [],
            });

            (service as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/spa-page',
            );

            expect(browser.tabs.executeScript).toHaveBeenCalledOnce();
            expect(TabsApi.injectScript).not.toHaveBeenCalled();
        });

        it('defers the update to a pending injection instead of injecting twice', async () => {
            mockMatchingDescriptors();

            const injection = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=initial',
            );
            expect(browser.tabs.executeScript).toHaveBeenCalledOnce();
            vi.mocked(browser.tabs.executeScript).mockClear();

            (service as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?utm_source=spa',
            );

            // The dispatched patch cannot be cancelled, so no second
            // injection may start while the first one is unconfirmed.
            expect(browser.tabs.executeScript).not.toHaveBeenCalled();
            expect(
                (service as any).pendingInjections.get(1).latestUrl,
            ).toBe('https://example.com/page?utm_source=spa');

            confirmPendingInjection();
            await injection;

            // After the confirmation the deferred URL gets one descriptor
            // update, so the installed patch sees the SPA URL rules.
            expect(browser.tabs.executeScript).toHaveBeenCalledOnce();

            // Both removals reach the filtering log: the initial pass on the
            // injection URL and the deferred update on the SPA URL.
            expect(mockFilteringLog.publishEvent).toHaveBeenCalledTimes(2);
            expect(
                mockFilteringLog.publishEvent.mock.calls.map(
                    (call: any[]) => call[0].data.requestUrl,
                ),
            ).toEqual([
                'https://example.com/?utm_source=initial',
                'https://example.com/page?utm_source=spa',
            ]);
        });

        it('re-matches the URL when the fragment changes', () => {
            (service as any).removeParamInjections.set(1, { nonce: 'existing-nonce', secret: 'existing-secret' });

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [],
                rules: [],
            });

            service.start();

            // The registered fragment listener must go through the same
            // re-match path, because a rule pattern can match the fragment.
            const listener = vi.mocked(browser.webNavigation.onReferenceFragmentUpdated.addListener)
                .mock.calls[0]?.[0] as (details: unknown) => void;
            listener({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                url: 'https://example.com/page#section',
            });

            const expectedMainWorldCode = [
                'if(typeof window["existing-nonce"]=="function"){',
                'window["existing-nonce"]("existing-secret",[],"https://example.com/page#section")}',
            ].join('');

            expect(browser.tabs.executeScript).toHaveBeenCalledWith(
                1,
                expect.objectContaining({
                    frameId: MAIN_FRAME_ID,
                    code: expect.stringContaining(JSON.stringify(expectedMainWorldCode)),
                }),
            );
        });

        it('skips non-main-frame history updates', () => {
            (service as any).onUrlUpdated(1, 1, 'https://example.com/iframe');

            expect(mockTabsApi.getTabContext).not.toHaveBeenCalled();
            expect(TabsApi.injectScript).not.toHaveBeenCalled();
        });
    });

    describe('no-duplicate logging', () => {
        it('does not log rules whose param is not present in the URL', async () => {
            mockMatchingDescriptors();

            const promise = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?legit=1',
            );
            confirmPendingInjection();
            await promise;

            expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();
        });

        it('logs rules only when their param IS present in the URL', async () => {
            mockMatchingDescriptors();

            const promise = service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?utm_source=test',
            );
            confirmPendingInjection();
            await promise;

            expect(mockFilteringLog.publishEvent).toHaveBeenCalledOnce();
        });
    });
});
