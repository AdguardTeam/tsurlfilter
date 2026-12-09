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

    /**
     * Returns the code string from the latest `executeScript` call.
     *
     * @returns The injected code.
     */
    const getLastInjectedCode = (): string => {
        const { calls } = (browser.tabs.executeScript as unknown as {
            mock: { calls: [number, { code: string }][] };
        }).mock;
        return calls[calls.length - 1][1].code;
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
    });

    afterEach(() => {
        service.stop();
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

        it('injects scripts when descriptors are found', () => {
            const descriptors = [
                {
                    value: 'utm_source',
                    isAllowlist: false,
                    isImportant: false,
                    isPathIndependent: true,
                    filterId: 1,
                    ruleIndex: 0,
                    ruleText: '||example.com^$removeparam=utm_source',
                },
            ];

            const mockRules = [
                {
                    isAllowlist: (): boolean => false,
                    isOptionEnabled: (): boolean => false,
                    getFilterListId: (): number => 1,
                    getIndex: (): number => 0,
                    getAdvancedModifier: (): any => new RemoveParamModifier('utm_source'),
                    getAdvancedModifierValue: (): string => 'utm_source',
                },
            ];

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors,
                rules: mockRules as any,
            });

            service.injectRemoveParam(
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
            // The matched URL travels to the page as the last argument, after
            // the descriptors, the nonce and the secret.
            expect(browser.tabs.executeScript).toHaveBeenCalledWith(
                1,
                expect.objectContaining({
                    code: expect.stringContaining(
                        String.raw`\"https://example.com/?utm_source=test\");`,
                    ),
                }),
            );

            // Should track the injection
            expect(
                (service as any).removeParamInjections.has(1),
            ).toBe(true);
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

        it('injects a token-free patch with descriptors and no updater call', () => {
            const descriptors = [
                {
                    value: 'utm_source',
                    isAllowlist: false,
                    isImportant: false,
                    isPathIndependent: true,
                    filterId: 1,
                    ruleIndex: 0,
                    ruleText: '||example.com^$removeparam=utm_source',
                },
            ];

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors,
                rules: [],
            });

            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );

            const tracked = (service as any).removeParamInjections.get(1);
            expect(tracked).toBeDefined();

            const code = getLastInjectedCode();

            // The complete descriptor list is embedded in the serialized patch.
            expect(code).toContain('utm_source');
            // The inherited token slots stay `undefined`, so no token reaches
            // the page. The serialized patch source itself is asserted in the
            // main-world suite, where the real function is loaded.
            expect(code).toContain('undefined, undefined');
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
    });

    describe('onUrlUpdated', () => {
        /**
         * Creates a minimal effective `$removeparam` rule for cleanup checks.
         *
         * @param value The `$removeparam` modifier value.
         *
         * @returns A rule-like object accepted by the descriptor resolver.
         */
        const createRemoveParamRule = (value: string): any => ({
            isAllowlist: (): boolean => false,
            isOptionEnabled: (): boolean => false,
            getFilterListId: (): number => 1,
            getIndex: (): number => 0,
            getAdvancedModifier: (): any => new RemoveParamModifier(value),
            getAdvancedModifierValue: (): string => value,
        });

        it('calls injectRemoveParam for tabs without existing injection', () => {
            mockTabsApi.getTabContext.mockReturnValue(null);

            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/new-page');

            // Should attempt injection (will fail at getTabContext, but proves the path)
            expect(mockTabsApi.getTabContext).toHaveBeenCalledWith(1);
        });

        it('re-injects the full patch for tabs with existing injection', () => {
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

            // The update goes through `browser.tabs.executeScript` with the
            // full token-free patch instead of `TabsApi.injectScript`.
            expect(TabsApi.injectScript).not.toHaveBeenCalled();
            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);

            // The matched URL travels to the page after the descriptors and
            // the unused nonce and secret placeholders.
            const code = getLastInjectedCode();
            expect(code).toContain(String.raw`\"https://example.com/spa-page\");`);
            expect(code).toContain('undefined, undefined');
        });

        it('skips non-main-frame history updates', () => {
            (service as any).onUrlUpdated(1, 1, 'https://example.com/iframe');

            expect(mockTabsApi.getTabContext).not.toHaveBeenCalled();
            expect(TabsApi.injectScript).not.toHaveBeenCalled();
        });

        it('re-injects a token-free patch with the new descriptors', () => {
            (service as any).removeParamInjections.set(1, {
                nonce: 'existing-nonce',
                secret: 'existing-secret',
            });

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [{
                    value: 'new_param',
                    isAllowlist: false,
                    isImportant: false,
                    isPathIndependent: true,
                    filterId: 1,
                    ruleIndex: 0,
                    ruleText: '||example.com^$removeparam=new_param',
                }],
                rules: [createRemoveParamRule('new_param')] as any,
            });

            (service as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/spa-page?new_param=track',
            );

            const code = getLastInjectedCode();

            // The update path carries the new descriptors in a full patch.
            expect(code).toContain('new_param');
            expect(code).toContain('undefined, undefined');
        });

        it('skips a re-injection when the descriptor list did not change', () => {
            const descriptors = [{
                value: 'utm_source',
                isAllowlist: false,
                isImportant: false,
                isPathIndependent: true,
                filterId: 1,
                ruleIndex: 0,
                ruleText: '||example.com^$removeparam=utm_source',
            }];

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors,
                rules: [],
            });

            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);

            vi.mocked(browser.tabs.executeScript).mockClear();

            // The same resolved list must not produce another full patch.
            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/spa-page');
            expect(browser.tabs.executeScript).not.toHaveBeenCalled();

            // A changed list produces exactly one full re-injection.
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [{
                    value: 'new_param',
                    isAllowlist: false,
                    isImportant: false,
                    isPathIndependent: true,
                    filterId: 1,
                    ruleIndex: 0,
                    ruleText: '||example.com^$removeparam=new_param',
                }],
                rules: [],
            });
            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/other-page');

            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);
            expect(getLastInjectedCode()).toContain('new_param');
        });

        it('re-injects when the URL still needs cleanup with the same descriptor list', () => {
            const descriptors = [{
                value: 'utm_source',
                isAllowlist: false,
                isImportant: false,
                isPathIndependent: true,
                filterId: 1,
                ruleIndex: 0,
                ruleText: '||example.com^$removeparam=utm_source',
            }];
            const rules = [createRemoveParamRule('utm_source')];

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors,
                rules: rules as any,
            });

            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);

            vi.mocked(browser.tabs.executeScript).mockClear();

            // The list is unchanged, but the URL still has a parameter to
            // remove. The wrapper may have been bypassed, so the patch must be
            // re-injected.
            (service as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?utm_source=track',
            );
            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);
            expect(getLastInjectedCode()).toContain('utm_source');

            // The patch's own cleanup event arrives with a clean URL and is
            // still skipped.
            vi.mocked(browser.tabs.executeScript).mockClear();
            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/page');
            expect(browser.tabs.executeScript).not.toHaveBeenCalled();
        });

        it('re-injects when the engine cannot parse a raw percent in the URL', () => {
            const descriptors = [{
                value: 'utm_source',
                isAllowlist: false,
                isImportant: false,
                isPathIndependent: true,
                filterId: 1,
                ruleIndex: 0,
                ruleText: '||example.com^$removeparam=utm_source',
            }];
            const rules = [createRemoveParamRule('utm_source')];

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors,
                rules: rules as any,
            });

            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);
            vi.mocked(browser.tabs.executeScript).mockClear();

            // Precondition: the engine throws on this URL, so the update can
            // only survive through the caught-error path.
            expect(() => new RemoveParamModifier('utm_source').removeParameters(
                'https://example.com/page?q=100%&utm_source=track',
            )).toThrow();

            // A raw `%` makes the engine's `decodeURIComponent` throw. The
            // background cannot prove the URL is clean, so it must still send
            // the update instead of dropping it.
            expect(() => (service as any).onUrlUpdated(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?q=100%&utm_source=track',
            )).not.toThrow();

            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);
        });

        it('clears the in-page descriptor list when no rule matches anymore', () => {
            const descriptors = [{
                value: 'utm_source',
                isAllowlist: false,
                isImportant: false,
                isPathIndependent: true,
                filterId: 1,
                ruleIndex: 0,
                ruleText: '||example.com^$removeparam=utm_source',
            }];

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors,
                rules: [createRemoveParamRule('utm_source')] as any,
            });

            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/?utm_source=test',
            );
            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);

            vi.mocked(browser.tabs.executeScript).mockClear();

            // No rule matches anymore, so the update must clear the list.
            vi.mocked(getRemoveParamDescriptors).mockReturnValue(null);
            (service as any).onUrlUpdated(1, MAIN_FRAME_ID, 'https://example.com/page');

            expect(browser.tabs.executeScript).toHaveBeenCalledTimes(1);
            expect(getLastInjectedCode()).toContain(
                String.raw`)([], undefined, undefined, \"https://example.com/page\");`,
            );
        });

        it('re-matches the URL when the fragment changes', () => {
            (service as any).removeParamInjections.set(1, {
                nonce: 'existing-nonce',
                secret: 'existing-secret',
            });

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

            // The full token-free patch is re-injected for the fragment URL.
            expect(getLastInjectedCode()).toContain(
                String.raw`\"https://example.com/page#section\");`,
            );
        });
    });

    describe('no-duplicate logging', () => {
        it('does not log rules whose param is not present in the URL', () => {
            const modifier = new RemoveParamModifier('utm_source');
            const mockRules = [
                {
                    isAllowlist: (): boolean => false,
                    isOptionEnabled: (): boolean => false,
                    getFilterListId: (): number => 1,
                    getIndex: (): number => 0,
                    getAdvancedModifier: (): any => modifier,
                    getAdvancedModifierValue: (): string => 'utm_source',
                },
            ];

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [{
                    value: 'utm_source',
                    isAllowlist: false,
                    isImportant: false,
                    isPathIndependent: true,
                    filterId: 1,
                    ruleIndex: 0,
                    ruleText: '||example.com^$removeparam=utm_source',
                }],
                rules: mockRules as any,
            });

            // URL does NOT have utm_source param — rule is ineffective
            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?legit=1',
            );

            expect(mockFilteringLog.publishEvent).not.toHaveBeenCalled();
        });

        it('logs rules only when their param IS present in the URL', () => {
            const modifier = new RemoveParamModifier('utm_source');
            const mockRules = [
                {
                    isAllowlist: (): boolean => false,
                    isOptionEnabled: (): boolean => false,
                    getFilterListId: (): number => 1,
                    getIndex: (): number => 0,
                    getAdvancedModifier: (): any => modifier,
                    getAdvancedModifierValue: (): string => 'utm_source',
                },
            ];

            mockTabsApi.getTabContext.mockReturnValue({
                info: { url: 'https://example.com/' },
                mainFrameRule: null,
            });
            vi.mocked(getRemoveParamDescriptors).mockReturnValue({
                descriptors: [{
                    value: 'utm_source',
                    isAllowlist: false,
                    isImportant: false,
                    isPathIndependent: true,
                    filterId: 1,
                    ruleIndex: 0,
                    ruleText: '||example.com^$removeparam=utm_source',
                }],
                rules: mockRules as any,
            });

            // URL HAS utm_source param — rule is effective
            service.injectRemoveParam(
                1,
                MAIN_FRAME_ID,
                'https://example.com/page?utm_source=test',
            );

            expect(mockFilteringLog.publishEvent).toHaveBeenCalledOnce();
        });
    });
});
