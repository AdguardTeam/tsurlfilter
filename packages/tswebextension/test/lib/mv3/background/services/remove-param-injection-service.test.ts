import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { RemoveParamModifier } from '@adguard/tsurlfilter';

import { MAIN_FRAME_ID } from '../../../../../src/lib/common/constants';
import { patchHistoryForRemoveParam } from '../../../../../src/lib/common/content-script/remove-param-main-world';
import { defaultFilteringLog } from '../../../../../src/lib/common/filtering-log';
import { logger } from '../../../../../src/lib/common/utils/logger';
import { getRemoveParamDescriptors } from '../../../../../src/lib/common/utils/remove-param-rules';
import { ScriptingApi } from '../../../../../src/lib/mv3/background/scripting-api';
import {
    removeParamInjectionService,
} from '../../../../../src/lib/mv3/background/services/remove-param-injection-service';
import { tabsApi } from '../../../../../src/lib/mv3/tabs/tabs-api';

vi.mock('../../../../../src/lib/mv3/tabs/tabs-api', () => ({
    tabsApi: {
        getTabContext: vi.fn(),
    },
}));

vi.mock('../../../../../src/lib/mv3/background/engine-api', () => ({
    engineApi: {},
}));

vi.mock('../../../../../src/lib/mv3/background/scripting-api', () => ({
    ScriptingApi: {
        executeScriptFunc: vi.fn().mockResolvedValue([
            {
                frameId: MAIN_FRAME_ID,
                documentId: 'test-document',
                result: { installed: true, appliedInitial: true },
            },
        ]),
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

vi.mock('../../../../../src/lib/common/filtering-log', () => ({
    defaultFilteringLog: { publishEvent: vi.fn() },
    FilteringEventType: { RemoveParam: 'removeParam' },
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

describe('RemoveParamInjectionService (MV3)', () => {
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
                advancedModifier: 'utm_source',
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
        vi.mocked(tabsApi.getTabContext).mockReturnValue({
            info: { url: 'https://example.com/' },
            mainFrameRule: null,
        } as any);
        vi.mocked(getRemoveParamDescriptors).mockReturnValue(data);
    };

    beforeEach(() => {
        vi.clearAllMocks();
        // Reset instance state
        (removeParamInjectionService as any).removeParamInjections = new Map();
        vi.mocked(ScriptingApi.executeScriptFunc).mockResolvedValue([
            {
                frameId: MAIN_FRAME_ID,
                documentId: 'test-document',
                result: { installed: true, appliedInitial: true },
            },
        ]);
        errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        removeParamInjectionService.stop();
        vi.useRealTimers();
        errorSpy.mockRestore();
    });

    describe('start/stop', () => {
        it('registers event listeners on start', () => {
            const addListenerSpy = vi.spyOn(
                chrome.webNavigation.onHistoryStateUpdated,
                'addListener',
            );
            const fragmentAddListenerSpy = vi.spyOn(
                chrome.webNavigation.onReferenceFragmentUpdated,
                'addListener',
            );
            const tabsAddListenerSpy = vi.spyOn(
                chrome.tabs.onRemoved,
                'addListener',
            );

            removeParamInjectionService.start();

            expect(addListenerSpy).toHaveBeenCalledOnce();
            expect(fragmentAddListenerSpy).toHaveBeenCalledOnce();
            expect(tabsAddListenerSpy).toHaveBeenCalledOnce();
        });

        it('removes event listeners and clears state on stop', () => {
            const removeListenerSpy = vi.spyOn(
                chrome.webNavigation.onHistoryStateUpdated,
                'removeListener',
            );
            const fragmentRemoveListenerSpy = vi.spyOn(
                chrome.webNavigation.onReferenceFragmentUpdated,
                'removeListener',
            );
            const tabsRemoveListenerSpy = vi.spyOn(
                chrome.tabs.onRemoved,
                'removeListener',
            );

            removeParamInjectionService.start();

            (removeParamInjectionService as any)
                .removeParamInjections.set(1, 'nonce');
            removeParamInjectionService.stop();

            expect(removeListenerSpy).toHaveBeenCalledOnce();
            expect(fragmentRemoveListenerSpy).toHaveBeenCalledOnce();
            expect(tabsRemoveListenerSpy).toHaveBeenCalledOnce();
            expect(
                (removeParamInjectionService as any).removeParamInjections.size,
            ).toBe(0);
        });
    });

    describe('invalidateTab', () => {
        it('removes tab from injection tracking', () => {
            (removeParamInjectionService as any)
                .removeParamInjections.set(1, { nonce: 'nonce-1', secret: 'secret-1' });
            removeParamInjectionService.invalidateTab(1);
            expect(
                (removeParamInjectionService as any).removeParamInjections.has(1),
            ).toBe(false);
        });

        it('does nothing for untracked tab', () => {
            expect(
                () => removeParamInjectionService.invalidateTab(999),
            ).not.toThrow();
        });
    });

    describe('injectRemoveParam', () => {
        it('skips non-http URLs', () => {
            removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'chrome-extension://abc/page.html',
            );
            expect(tabsApi.getTabContext).not.toHaveBeenCalled();
        });

        it('skips non-main-frame requests', () => {
            removeParamInjectionService.injectRemoveParam(
                1,
                1, // not main frame
                'https://example.com',
            );
            expect(tabsApi.getTabContext).not.toHaveBeenCalled();
        });

        it('skips when no tab context', () => {
            vi.mocked(tabsApi.getTabContext).mockReturnValue(null as any);
            removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com',
            );
            expect(tabsApi.getTabContext).toHaveBeenCalledWith(1);
        });

        it('stores and logs only after the patch result confirms installation', async () => {
            const data = createRemoveParamData();
            mockMatchingDescriptors();

            await removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            // Should inject the main-world patch script
            expect(ScriptingApi.executeScriptFunc).toHaveBeenCalledWith(
                expect.objectContaining({
                    tabId: 1,
                    frameId: MAIN_FRAME_ID,
                    scriptFunction: patchHistoryForRemoveParam,
                    // MV3 confirms with the execution result, so the patch
                    // gets no readiness type and posts nothing into the page.
                    args: [
                        data.descriptors,
                        expect.any(String),
                        expect.any(String),
                        'https://example.com/?utm_source=test',
                    ],
                }),
            );

            // Should track the injection
            expect(
                (removeParamInjectionService as any).removeParamInjections.has(1),
            ).toBe(true);
            expect(defaultFilteringLog.publishEvent).toHaveBeenCalledOnce();
        });

        it('does nothing when executeScript rejects', async () => {
            mockMatchingDescriptors();
            vi.mocked(ScriptingApi.executeScriptFunc).mockRejectedValueOnce(new Error('no tab'));

            await removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            expect(
                (removeParamInjectionService as any).removeParamInjections.has(1),
            ).toBe(false);
            expect(defaultFilteringLog.publishEvent).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledOnce();
            expect(errorSpy.mock.calls[0][0]).toContain(
                '[tsweb.RemoveParamInjectionService.executeInjection]',
            );
            expect(errorSpy.mock.calls[0][0]).toContain('tab 1, frame 0');
        });

        it('does nothing when the patch does not confirm installation', async () => {
            mockMatchingDescriptors();
            vi.mocked(ScriptingApi.executeScriptFunc).mockResolvedValueOnce([
                { frameId: MAIN_FRAME_ID, documentId: 'test-document', result: false },
            ]);

            await removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            expect(
                (removeParamInjectionService as any).removeParamInjections.has(1),
            ).toBe(false);
            expect(defaultFilteringLog.publishEvent).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledOnce();
        });

        it('does not inject scripts when descriptors are null', () => {
            vi.mocked(tabsApi.getTabContext).mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            } as any);
            vi.mocked(getRemoveParamDescriptors).mockReturnValue(null);

            removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/',
            );

            expect(ScriptingApi.executeScriptFunc).not.toHaveBeenCalled();
        });
    });

    describe('onTabRemoved', () => {
        it('cleans up injection tracking when a tab is closed', () => {
            (removeParamInjectionService as any)
                .removeParamInjections.set(42, { nonce: 'nonce-42', secret: 'secret-42' });

            // Call the protected method
            (removeParamInjectionService as any).onTabRemoved(42);

            expect(
                (removeParamInjectionService as any).removeParamInjections.has(42),
            ).toBe(false);
        });

        it('cancels a pending injection confirmation when a tab is closed', async () => {
            mockMatchingDescriptors();
            let resolveExecution: ((value: chrome.scripting.InjectionResult[]) => void) | undefined;
            vi.mocked(ScriptingApi.executeScriptFunc).mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveExecution = resolve;
                }),
            );

            const injection = removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            expect(
                (removeParamInjectionService as any).pendingConfirmations.size,
            ).toBe(1);

            (removeParamInjectionService as any).onTabRemoved(1);
            resolveExecution?.([{
                frameId: MAIN_FRAME_ID,
                documentId: 'test-document',
                result: { installed: true, appliedInitial: true },
            }]);
            await injection;

            expect(
                (removeParamInjectionService as any).pendingConfirmations.size,
            ).toBe(0);
            expect(
                (removeParamInjectionService as any).removeParamInjections.has(1),
            ).toBe(false);
            expect(defaultFilteringLog.publishEvent).not.toHaveBeenCalled();
        });
    });

    describe('onUrlUpdated', () => {
        it('calls injectRemoveParam for tabs without existing injection', () => {
            vi.mocked(tabsApi.getTabContext).mockReturnValue(null as any);

            (removeParamInjectionService as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/new-page',
            );

            // Should attempt injection (will fail at getTabContext, but proves the path)
            expect(tabsApi.getTabContext).toHaveBeenCalledWith(1);
        });

        it('sends descriptor update for tabs with existing injection', () => {
            (removeParamInjectionService as any)
                .removeParamInjections.set(1, { nonce: 'existing-nonce', secret: 'existing-secret' });

            vi.mocked(tabsApi.getTabContext).mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            } as any);

            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [],
                rules: [],
            });

            (removeParamInjectionService as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/spa-page',
            );

            // Should call ScriptingApi.executeScriptFunc for the descriptor update,
            // but NOT with patchHistoryForRemoveParam (that would be a full re-injection).
            expect(ScriptingApi.executeScriptFunc).toHaveBeenCalledWith(
                expect.objectContaining({
                    tabId: 1,
                    frameId: MAIN_FRAME_ID,
                    args: ['existing-secret', [], 'existing-nonce', 'https://example.com/spa-page'],
                }),
            );
            expect(ScriptingApi.executeScriptFunc).not.toHaveBeenCalledWith(
                expect.objectContaining({
                    scriptFunction: patchHistoryForRemoveParam,
                }),
            );
        });

        it('sends descriptor updates after a confirmed injection', async () => {
            mockMatchingDescriptors();

            await removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            vi.mocked(ScriptingApi.executeScriptFunc).mockClear();
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [],
                rules: [],
            });

            (removeParamInjectionService as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/spa-page',
            );

            expect(ScriptingApi.executeScriptFunc).toHaveBeenCalledOnce();
        });

        it('defers the update to a pending injection instead of injecting twice', async () => {
            mockMatchingDescriptors();
            let resolveExecution: ((value: chrome.scripting.InjectionResult[]) => void) | undefined;
            vi.mocked(ScriptingApi.executeScriptFunc).mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveExecution = resolve;
                }),
            );

            const injection = removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=initial',
            );
            expect(ScriptingApi.executeScriptFunc).toHaveBeenCalledOnce();
            vi.mocked(ScriptingApi.executeScriptFunc).mockClear();

            (removeParamInjectionService as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?utm_source=spa',
            );

            // The dispatched patch cannot be cancelled, so no second
            // injection may start while the first one is unconfirmed.
            expect(ScriptingApi.executeScriptFunc).not.toHaveBeenCalled();
            expect(
                (removeParamInjectionService as any).pendingInjections.get(1).latestUrl,
            ).toBe('https://example.com/page?utm_source=spa');

            resolveExecution?.([{
                frameId: MAIN_FRAME_ID,
                documentId: 'test-document',
                result: { installed: true, appliedInitial: true },
            }]);
            await injection;

            // After the confirmation the deferred URL gets one descriptor
            // update, so the installed patch sees the SPA URL rules.
            expect(ScriptingApi.executeScriptFunc).toHaveBeenCalledOnce();

            // Both removals reach the filtering log: the initial pass on the
            // injection URL and the deferred update on the SPA URL.
            expect(defaultFilteringLog.publishEvent).toHaveBeenCalledTimes(2);
            expect(
                vi.mocked(defaultFilteringLog.publishEvent).mock.calls.map(
                    (call) => (call[0].data as { requestUrl?: string }).requestUrl,
                ),
            ).toEqual([
                'https://example.com/?utm_source=initial',
                'https://example.com/page?utm_source=spa',
            ]);
        });

        it('does not log the injection URL when the page left it before the patch installed', async () => {
            mockMatchingDescriptors();
            let resolveExecution: ((value: chrome.scripting.InjectionResult[]) => void) | undefined;
            vi.mocked(ScriptingApi.executeScriptFunc).mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveExecution = resolve;
                }),
            );

            const injection = removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            // The page navigated to another route before the patch installed,
            // so the patch skipped its initial pass on the injection URL.
            (removeParamInjectionService as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/next',
            );

            resolveExecution?.([{
                frameId: MAIN_FRAME_ID,
                documentId: 'test-document',
                result: { installed: true, appliedInitial: false },
            }]);
            await injection;

            // The update for the new URL logs no removal, because the
            // parameter is absent there. The skipped initial pass must not be
            // reported either.
            expect(defaultFilteringLog.publishEvent).not.toHaveBeenCalled();
        });

        it('re-matches the URL when the fragment changes', () => {
            (removeParamInjectionService as any)
                .removeParamInjections.set(1, { nonce: 'existing-nonce', secret: 'existing-secret' });

            vi.mocked(tabsApi.getTabContext).mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            } as any);

            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [],
                rules: [],
            });

            const addListenerSpy = vi.spyOn(
                chrome.webNavigation.onReferenceFragmentUpdated,
                'addListener',
            );
            removeParamInjectionService.start();

            // The registered fragment listener must go through the same
            // re-match path, because a rule pattern can match the fragment.
            const listener = addListenerSpy.mock.calls[0]?.[0] as (details: unknown) => void;
            listener({
                tabId: 1,
                frameId: MAIN_FRAME_ID,
                url: 'https://example.com/page#section',
            });

            expect(ScriptingApi.executeScriptFunc).toHaveBeenCalledWith(
                expect.objectContaining({
                    tabId: 1,
                    frameId: MAIN_FRAME_ID,
                    args: [
                        'existing-secret',
                        [],
                        'existing-nonce',
                        'https://example.com/page#section',
                    ],
                }),
            );
        });

        it('skips non-main-frame history updates', () => {
            (removeParamInjectionService as any).onUrlUpdated(
                1,
                1, // not main frame
                'https://example.com/iframe',
            );

            expect(tabsApi.getTabContext).not.toHaveBeenCalled();
            expect(ScriptingApi.executeScriptFunc).not.toHaveBeenCalled();
        });
    });

    describe('no-duplicate logging', () => {
        it('does not log rules whose param is not present in the URL', async () => {
            mockMatchingDescriptors();

            await removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?legit=1',
            );

            expect(defaultFilteringLog.publishEvent).not.toHaveBeenCalled();
        });

        it('logs rules only when their param IS present in the URL', async () => {
            mockMatchingDescriptors();

            await removeParamInjectionService.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?utm_source=test',
            );

            expect(defaultFilteringLog.publishEvent).toHaveBeenCalledOnce();
        });
    });
});
