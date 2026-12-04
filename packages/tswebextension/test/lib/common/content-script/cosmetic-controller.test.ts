/**
 * @vitest-environment jsdom
 */

import {
    afterEach,
    describe,
    expect,
    it,
    type MockInstance,
    vi,
} from 'vitest';
import browser from 'webextension-polyfill';

import { CosmeticResult } from '@adguard/tsurlfilter';

import { CosmeticControllerCommon } from '../../../../src/lib/common/content-script/cosmetic-controller';
import * as SendMessageModule from '../../../../src/lib/common/content-script/send-app-message';
import { type ContentScriptCosmeticData, ExtCssMarkersState } from '../../../../src/lib/common/cosmetic-api';
import { MessageType } from '../../../../src/lib/common/message-constants';
import { CosmeticApi } from '../../../../src/lib/mv2/background/cosmetic-api';
import {
    CosmeticController as CosmeticControllerMV2,
} from '../../../../src/lib/mv2/content-script/cosmetic-controller';
import {
    CosmeticController as CosmeticControllerMV3,
} from '../../../../src/lib/mv3/content-script/cosmetic-controller';
import { mockMutationObserver, MutationObserverMock } from '../../../helpers/mutation-observer';
import { createCosmeticRule } from '../../../helpers/rule-creator';

vi.mock('../../../../src/lib/common/content-script/send-app-message', () => {
    const module = vi.importActual('../../../../src/lib/common/content-script/send-app-message');
    return module;
});

/**
 * Controllers under test.
 */
const controllers = [
    ['MV2', CosmeticControllerMV2],
    ['MV3', CosmeticControllerMV3],
] as const;

/**
 * Controllers created by the current test.
 *
 * Stopping them prevents an earlier test's counter or collector from
 * observing DOM changes made by the next test.
 */
const createdControllers: CosmeticControllerCommon[] = [];

/**
 * Creates a controller and remembers it for cleanup.
 *
 * @param Controller Controller class under test.
 *
 * @returns Created controller.
 */
const createController = (
    Controller: typeof CosmeticControllerMV2 | typeof CosmeticControllerMV3,
): CosmeticControllerCommon => {
    const controller = new Controller();
    createdControllers.push(controller);
    return controller;
};

afterEach(() => {
    createdControllers.forEach((controller) => {
        const internals = controller as unknown as {
            cssHitsCounter?: { stop: () => void };
            pendingProbesCollector?: { stop: () => void };
        };

        internals.cssHitsCounter?.stop();
        internals.pendingProbesCollector?.stop();
    });
    createdControllers.length = 0;

    // Remove listeners registered by controllers created in this file.
    // eslint-disable-next-line no-underscore-dangle
    (browser.runtime.onMessage as unknown as { _listeners: unknown[] })._listeners = [];
    vi.restoreAllMocks();
});

/**
 * Creates cosmetic result for elemhide rules.
 *
 * @param rules Element hiding rules.
 *
 * @returns Element hiding rules cosmetic result.
 */
const getElemhideCosmeticResult = (rules: string[]): CosmeticResult => {
    const cosmeticResult = new CosmeticResult();
    rules.forEach((rule) => {
        cosmeticResult.elementHiding.append(createCosmeticRule(rule, 0));
    });
    return cosmeticResult;
};

/**
 * Returns cosmetic data based on `rules`.
 *
 * @param rules Element hiding rules.
 * @param areHitsStatsCollected Flag for hits counter.
 *
 * @returns Cosmetic data object.
 */
const getCosmeticData = (rules: string[], areHitsStatsCollected: boolean): ContentScriptCosmeticData => {
    const cosmeticResult = getElemhideCosmeticResult(rules);
    const extCssRules = CosmeticApi.getExtCssRules(
        cosmeticResult,
        {
            areHitsStatsCollected,
        },
    );
    return {
        isAppStarted: true,
        areHitsStatsCollected,
        areNativeHitsStatsCollected: areHitsStatsCollected,
        extCssMarkersState: areHitsStatsCollected && !!extCssRules && extCssRules.length > 0
            ? ExtCssMarkersState.Applied
            : ExtCssMarkersState.NotRequired,
        extCssRules,
        nativeCssSelectors: null,
    };
};
describe.each(controllers)('%s short-lived probes', (_name, CosmeticController) => {
    it('starts collecting probes before the cosmetic data request and reports them', async () => {
        const restoreMutationObserver = mockMutationObserver();

        const style = document.createElement('style');
        style.textContent = [
            "@property --adguard-hit { syntax: '*'; inherits: false; initial-value: ''; }",
            "div.loading-bait { display: none !important; --adguard-hit: 'adguard0%3B42' !important; }",
        ].join('\n');
        document.head.appendChild(style);

        try {
            const cosmeticData: ContentScriptCosmeticData = {
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: [],
                nativeCssSelectors: null,
            };

            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockResolvedValue(cosmeticData);

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            // The collector starts inside `process()`, after the (already
            // resolved for a non-prerendering document) activation wait, but
            // still before the cosmetic data request goes out.
            await new Promise((resolve) => {
                setTimeout(resolve, 0);
            });

            // The collector must observe the DOM before the response is
            // processed, so the observer is already created at this point.
            const collectorObserver = MutationObserverMock.last!;

            const bait = document.createElement('div');
            bait.className = 'loading-bait';
            collectorObserver.trigger([{
                addedNodes: [bait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            // Wait for the cosmetic controller to process the response.
            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            const stats = sendAppMessageSpy.mock.calls
                .map(([message]) => message)
                .filter((message) => message.type === MessageType.SaveCssHitsStats)
                .flatMap((message) => message.payload as Array<{ filterId: number; ruleIndex: number }>);

            expect(stats).toContainEqual(expect.objectContaining({ filterId: 0, ruleIndex: 42 }));
            expect(bait.parentNode).toBeNull();
        } finally {
            style.remove();
            restoreMutationObserver();
        }
    });

    it('keeps loading probes while native markers are being injected', async () => {
        const restoreMutationObserver = mockMutationObserver();

        const style = document.createElement('style');
        style.textContent = [
            "@property --adguard-hit { syntax: '*'; inherits: false; initial-value: ''; }",
            "div.pending-native-bait { display: none !important; --adguard-hit: 'adguard0%3B43' !important; }",
        ].join('\n');

        let resolveReapply!: (value: ContentScriptCosmeticData) => void;
        let reapplyStartedResolve!: () => void;

        const reapplyPromise = new Promise<ContentScriptCosmeticData>((resolve) => {
            resolveReapply = resolve;
        });
        const reapplyStarted = new Promise<void>((resolve) => {
            reapplyStartedResolve = resolve;
        });

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyStartedResolve();
                        return reapplyPromise;
                    }

                    return {
                        ...getCosmeticData([], true),
                        areNativeHitsStatsCollected: false,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            // The collector starts inside `process()`, after the (already
            // resolved for a non-prerendering document) activation wait, but
            // still before the cosmetic data request goes out.
            await Promise.resolve();

            const collectorObserver = MutationObserverMock.last!;
            const bait = document.createElement('div');
            bait.className = 'pending-native-bait';
            collectorObserver.trigger([{
                addedNodes: [bait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            await reapplyStarted;

            // The initial CSS is still being injected. The marker is added
            // before the reapply response resumes the paused counter.
            document.head.appendChild(style);
            resolveReapply(getCosmeticData([], true));

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            const stats = sendAppMessageSpy.mock.calls
                .map(([message]) => message)
                .filter((message) => message.type === MessageType.SaveCssHitsStats)
                .flatMap((message) => message.payload as Array<{ filterId: number; ruleIndex: number }>);

            expect(stats).toContainEqual(expect.objectContaining({ filterId: 0, ruleIndex: 43 }));
        } finally {
            style.remove();
            restoreMutationObserver();
        }
    });

    it('retries a cosmetic data request answered without a response', async () => {
        const restoreMutationObserver = mockMutationObserver();
        vi.useFakeTimers();

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockResolvedValueOnce(undefined)
                .mockResolvedValue(getCosmeticData([], false));

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            const retryTimeout = (CosmeticControllerCommon as unknown as {
                GET_COSMETIC_DATA_RETRY_TIMEOUT_MS: number;
            }).GET_COSMETIC_DATA_RETRY_TIMEOUT_MS;
            await vi.advanceTimersByTimeAsync(retryTimeout);

            // An empty response is not final: the request is repeated and the
            // response it gets is processed.
            expect(sendAppMessageSpy).toHaveBeenCalledTimes(2);
            expect(sendAppMessageSpy.mock.calls[1][0]).toEqual(expect.objectContaining({
                type: MessageType.GetCosmeticData,
            }));
        } finally {
            vi.useRealTimers();
            restoreMutationObserver();
        }
    });

    it('stops the collector after the app-start retry budget without a response', async () => {
        const restoreMutationObserver = mockMutationObserver();
        vi.useFakeTimers();

        try {
            // `undefined` models the background answering before the app
            // started; the same budget as an `isAppStarted: false` response
            // must end the loop.
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockResolvedValue(undefined);

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            // The collector starts inside `process()`, after the (already
            // resolved for a non-prerendering document) activation wait, but
            // still before the cosmetic data request goes out.
            await Promise.resolve();

            const collectorObserver = MutationObserverMock.last!;

            const {
                MAX_GET_COSMETIC_DATA_TRIES: maxTries,
                GET_COSMETIC_DATA_RETRY_TIMEOUT_MS: retryTimeout,
            } = (CosmeticControllerCommon as unknown as {
                MAX_GET_COSMETIC_DATA_TRIES: number;
                GET_COSMETIC_DATA_RETRY_TIMEOUT_MS: number;
            });

            await vi.advanceTimersByTimeAsync(retryTimeout * (maxTries + 1));

            expect(collectorObserver.isDisconnected).toBe(true);
            // The initial request plus every retry of the budget.
            expect(sendAppMessageSpy).toHaveBeenCalledTimes(maxTries + 1);

            // The budget is spent, so no further timer sends another request.
            await vi.advanceTimersByTimeAsync(retryTimeout * 10);
            expect(sendAppMessageSpy).toHaveBeenCalledTimes(maxTries + 1);
        } finally {
            vi.useRealTimers();
            restoreMutationObserver();
        }
    });

    it('retries a rejected cosmetic data request', async () => {
        const restoreMutationObserver = mockMutationObserver();
        vi.useFakeTimers();

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockRejectedValueOnce(new Error('background unavailable'))
                .mockResolvedValue(getCosmeticData([], false));

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            const retryTimeout = (CosmeticControllerCommon as unknown as {
                GET_COSMETIC_DATA_RETRY_TIMEOUT_MS: number;
            }).GET_COSMETIC_DATA_RETRY_TIMEOUT_MS;
            await vi.advanceTimersByTimeAsync(retryTimeout);

            expect(sendAppMessageSpy).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
            restoreMutationObserver();
        }
    });

    it('stops retrying rejected cosmetic data after a small budget', async () => {
        const restoreMutationObserver = mockMutationObserver();
        vi.useFakeTimers();

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockRejectedValue(new Error('permanent failure'));

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            const {
                MAX_GET_COSMETIC_DATA_REJECTION_TRIES: maxRetries,
                GET_COSMETIC_DATA_RETRY_TIMEOUT_MS: retryTimeout,
            } = (CosmeticControllerCommon as unknown as {
                MAX_GET_COSMETIC_DATA_REJECTION_TRIES: number;
                GET_COSMETIC_DATA_RETRY_TIMEOUT_MS: number;
            });

            await vi.advanceTimersByTimeAsync(retryTimeout * (maxRetries + 5));

            expect(maxRetries).toBeLessThanOrEqual(10);
            expect(sendAppMessageSpy).toHaveBeenCalledTimes(maxRetries + 1);
        } finally {
            vi.useRealTimers();
            restoreMutationObserver();
        }
    });

    it('stops the collector when hits stats are not collected', async () => {
        const restoreMutationObserver = mockMutationObserver();

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage').mockResolvedValue({
                isAppStarted: true,
                areHitsStatsCollected: false,
                areNativeHitsStatsCollected: false,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: [],
                nativeCssSelectors: null,
            });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            // The collector starts inside `process()`, after the (already
            // resolved for a non-prerendering document) activation wait, but
            // still before the cosmetic data request goes out.
            await Promise.resolve();

            const collectorObserver = MutationObserverMock.last!;

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(collectorObserver.isDisconnected).toBe(true);
        } finally {
            restoreMutationObserver();
        }
    });
});

describe.each(controllers)('%s prerendering', (_name, CosmeticController) => {
    afterEach(() => {
        delete (document as unknown as { prerendering?: boolean }).prerendering;
    });

    it('defers the cosmetic data request until the document is activated', async () => {
        const restoreMutationObserver = mockMutationObserver();
        const prerenderingDocument = document as unknown as { prerendering?: boolean };

        try {
            prerenderingDocument.prerendering = true;

            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockResolvedValue(getCosmeticData([], false));

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            // The background tab context still describes the previous page
            // while the document is prerendering, so no data must be
            // requested yet.
            expect(sendAppMessageSpy).not.toHaveBeenCalled();
            // The probe collector observes the DOM during prerendering, but
            // its short-lived budget must not be spent before activation.
            expect(MutationObserverMock.last).toBeDefined();
            expect(
                (cosmeticController as unknown as {
                    pendingProbesCollector: { observationTimeoutId: number | null };
                }).pendingProbesCollector.observationTimeoutId,
            ).toBeNull();

            // The document becomes the active page.
            prerenderingDocument.prerendering = false;
            document.dispatchEvent(new Event('prerenderingchange'));

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(sendAppMessageSpy).toHaveBeenCalledWith(expect.objectContaining({
                type: MessageType.GetCosmeticData,
                payload: { documentUrl: window.location.href },
            }));
            // Observation continues with the same collector, so the probes
            // gathered during the document loading are still covered.
            expect(MutationObserverMock.last).toBeDefined();
        } finally {
            restoreMutationObserver();
        }
    });

    it('counts probes added and removed while the document is prerendering', async () => {
        const restoreMutationObserver = mockMutationObserver();
        const prerenderingDocument = document as unknown as { prerendering?: boolean };

        const style = document.createElement('style');
        style.textContent = [
            "@property --adguard-hit { syntax: '*'; inherits: false; initial-value: ''; }",
            "div.prerender-bait { display: none !important; --adguard-hit: 'adguard0%3B44' !important; }",
        ].join('\n');
        document.head.appendChild(style);

        try {
            prerenderingDocument.prerendering = true;

            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockResolvedValue(getCosmeticData([], true));

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            // Observation starts during prerendering, so a short-lived bait
            // created and removed before activation is collected.
            const collectorObserver = MutationObserverMock.last!;
            expect(sendAppMessageSpy).not.toHaveBeenCalled();

            const bait = document.createElement('div');
            bait.className = 'prerender-bait';
            collectorObserver.trigger([{
                addedNodes: [bait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            // The document becomes the active page.
            prerenderingDocument.prerendering = false;
            document.dispatchEvent(new Event('prerenderingchange'));

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            const stats = sendAppMessageSpy.mock.calls
                .map(([message]) => message)
                .filter((message) => message.type === MessageType.SaveCssHitsStats)
                .flatMap((message) => message.payload as Array<{ filterId: number; ruleIndex: number }>);

            expect(stats).toContainEqual(expect.objectContaining({ filterId: 0, ruleIndex: 44 }));
        } finally {
            style.remove();
            delete prerenderingDocument.prerendering;
            restoreMutationObserver();
        }
    });
});

describe.each(controllers)('%s collect hit stats changes', (_name, CosmeticController) => {
    afterEach(() => {
        // Remove listeners registered by controllers created in this file.
        // eslint-disable-next-line no-underscore-dangle
        (browser.runtime.onMessage as unknown as { _listeners: unknown[] })._listeners = [];
    });

    /**
     * Returns stats with the given filter id from `SaveCssHitsStats` messages.
     *
     * @param sendAppMessageSpy Spy on `sendAppMessage`.
     * @param filterId Filter id to select.
     *
     * @returns Collected stats.
     */
    const getBaitStats = (
        sendAppMessageSpy: MockInstance,
        filterId: number,
    ): Array<{ filterId: number; ruleIndex: number }> => {
        return sendAppMessageSpy.mock.calls
            .map(([message]) => message as { type: MessageType; payload: unknown })
            .filter((message) => message.type === MessageType.SaveCssHitsStats)
            .flatMap((message) => message.payload as Array<{ filterId: number; ruleIndex: number }>)
            .filter((stat) => stat.filterId === filterId);
    };

    /**
     * Triggers a runtime message as the background would.
     *
     * @param message Message to trigger.
     */
    const triggerRuntimeMessage = (message: unknown): void => {
        (browser.runtime.onMessage as unknown as {
            trigger: (value: unknown) => void;
        }).trigger(message);
    };

    it('pauses and resumes the counter on messages', async () => {
        const restoreMutationObserver = mockMutationObserver();

        const style = document.createElement('style');
        style.textContent = [
            'div.controller-pause-bait',
            "{ display: none !important; --adguard-hit: 'adguard33%3B33' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockResolvedValue({
                    isAppStarted: true,
                    areHitsStatsCollected: true,
                    areNativeHitsStatsCollected: true,
                    extCssMarkersState: ExtCssMarkersState.NotRequired,
                    extCssRules: [],
                    nativeCssSelectors: null,
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: false },
            });

            const pausedBait = document.createElement('div');
            pausedBait.className = 'controller-pause-bait';
            MutationObserverMock.last!.trigger([{
                addedNodes: [pausedBait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            expect(getBaitStats(sendAppMessageSpy, 33)).toHaveLength(0);

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            const resumedBait = document.createElement('div');
            resumedBait.className = 'controller-pause-bait';
            MutationObserverMock.last!.trigger([{
                addedNodes: [resumedBait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            expect(getBaitStats(sendAppMessageSpy, 33)).toHaveLength(1);
        } finally {
            style.remove();
            restoreMutationObserver();
        }
    });

    it('applies a message received before the counter is created', async () => {
        const restoreMutationObserver = mockMutationObserver();

        const style = document.createElement('style');
        style.textContent = [
            'div.controller-early-bait',
            "{ display: none !important; --adguard-hit: 'adguard34%3B34' !important; }",
            'div.controller-stale-bait',
            "{ display: none !important; --adguard-hit: 'adguard35%3B35' !important; }",
        ].join(' ');
        document.head.appendChild(style);

        const staleBait = document.createElement('div');
        staleBait.className = 'controller-stale-bait';

        let resolveCosmeticData!: (value: ContentScriptCosmeticData) => void;
        const cosmeticDataPromise = new Promise<ContentScriptCosmeticData>((resolve) => {
            resolveCosmeticData = resolve;
        });

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockReturnValue(cosmeticDataPromise);

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            // The collector starts inside `process()`, after the (already
            // resolved for a non-prerendering document) activation wait, but
            // still before the cosmetic data request goes out.
            await Promise.resolve();

            const collectorObserver = MutationObserverMock.last!;

            const earlyBait = document.createElement('div');
            earlyBait.className = 'controller-early-bait';
            collectorObserver.trigger([{
                addedNodes: [earlyBait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: false },
            });

            // The collector must stop even before the counter is created, and
            // its pending probes must not be reported by the counter.
            expect(collectorObserver.isDisconnected).toBe(true);

            // Keep a marked element in the document when the stale response
            // arrives. An active counter would scan and report it.
            document.body.appendChild(staleBait);

            resolveCosmeticData({
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: [],
                nativeCssSelectors: null,
            });

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(getBaitStats(sendAppMessageSpy, 34)).toHaveLength(0);
            expect(getBaitStats(sendAppMessageSpy, 35)).toHaveLength(0);

            staleBait.remove();

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            const resumedBait = document.createElement('div');
            resumedBait.className = 'controller-early-bait';
            MutationObserverMock.last!.trigger([{
                addedNodes: [resumedBait],
                removedNodes: [],
                type: 'childList',
                target: document.body,
            } as unknown as MutationRecord]);

            // Only the fresh bait is counted. The early bait was cleared when
            // the collector stopped.
            expect(getBaitStats(sendAppMessageSpy, 34)).toHaveLength(1);
        } finally {
            staleBait.remove();
            style.remove();
            restoreMutationObserver();
        }
    });

    it('re-applies marked data when collection is enabled after cosmetic data was applied', async () => {
        const restoreMutationObserver = mockMutationObserver();

        const markedStyle = document.createElement('style');
        markedStyle.textContent = [
            'div.controller-live-enable-bait',
            "{ display: none !important; --adguard-hit: 'adguard36%3B36' !important; }",
        ].join(' ');

        const bait = document.createElement('div');
        bait.className = 'controller-live-enable-bait';
        document.body.appendChild(bait);

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        // Simulate the background re-injecting marked native
                        // CSS while the page is already open.
                        document.head.appendChild(markedStyle);

                        return {
                            isAppStarted: true,
                            areHitsStatsCollected: true,
                            areNativeHitsStatsCollected: true,
                            extCssMarkersState: ExtCssMarkersState.NotRequired,
                            extCssRules: [],
                            nativeCssSelectors: null,
                        };
                    }

                    return {
                        isAppStarted: true,
                        areHitsStatsCollected: false,
                        areNativeHitsStatsCollected: false,
                        extCssMarkersState: ExtCssMarkersState.NotRequired,
                        extCssRules: [],
                        nativeCssSelectors: null,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(sendAppMessageSpy).toHaveBeenCalledWith(expect.objectContaining({
                type: MessageType.GetCosmeticData,
                payload: expect.objectContaining({ reapplyHits: true }),
            }));
            expect(getBaitStats(sendAppMessageSpy, 36)).toHaveLength(1);
        } finally {
            bait.remove();
            markedStyle.remove();
            restoreMutationObserver();
        }
    });

    it('requests native markers when only ExtendedCss is marked', async () => {
        const restoreMutationObserver = mockMutationObserver();
        document.body.innerHTML = '<div id="native-marker-missing-bait" class="ad_header">text</div>';

        const rules = ['#?#.ad_header:contains(text)'];
        let reapplyRequests = 0;

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;
                        return getCosmeticData(rules, true);
                    }

                    return {
                        ...getCosmeticData(rules, true),
                        areNativeHitsStatsCollected: false,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            // The initial response has marked ExtendedCss but no marked native
            // CSS, so the controller must ask for the native markers too.
            expect(reapplyRequests).toBe(1);
        } finally {
            document.body.innerHTML = '';
            restoreMutationObserver();
        }
    });

    it('retries marked data when the ExtendedCss markers were not applied', async () => {
        const restoreMutationObserver = mockMutationObserver();
        let reapplyRequests = 0;

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;
                        return {
                            ...getCosmeticData([], true),
                            extCssMarkersState: ExtCssMarkersState.Applied,
                        };
                    }

                    // The background prepared and applied the native markers
                    // but failed to inject the marked ExtendedCss rules.
                    return {
                        ...getCosmeticData([], true),
                        extCssMarkersState: ExtCssMarkersState.Failed,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(reapplyRequests).toBe(1);
        } finally {
            restoreMutationObserver();
        }
    });

    it.each([
        ['null', null],
        ['an empty array', []],
    ] as Array<[string, string[] | null]>)(
        'does not re-apply marked data again for %s ExtendedCss rules',
        async (_label, extCssRules) => {
            const restoreMutationObserver = mockMutationObserver();
            let reapplyRequests = 0;

            try {
                vi.spyOn(SendMessageModule, 'sendAppMessage')
                    .mockImplementation(async (message) => {
                        const isReapply = message.type === MessageType.GetCosmeticData
                            && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                        if (isReapply) {
                            reapplyRequests += 1;
                        }

                        return {
                            isAppStarted: true,
                            areHitsStatsCollected: true,
                            areNativeHitsStatsCollected: true,
                            extCssMarkersState: ExtCssMarkersState.NotRequired,
                            extCssRules,
                            nativeCssSelectors: null,
                        };
                    });

                const cosmeticController = createController(CosmeticController);
                cosmeticController.init();

                await new Promise((resolve) => {
                    setTimeout(resolve, 20);
                });

                for (let i = 0; i < 2; i += 1) {
                    triggerRuntimeMessage({
                        handlerName: 'tsWebExtension',
                        type: MessageType.SetCollectHitStats,
                        payload: { isCollectStats: false },
                    });
                    triggerRuntimeMessage({
                        handlerName: 'tsWebExtension',
                        type: MessageType.SetCollectHitStats,
                        payload: { isCollectStats: true },
                    });
                }

                await new Promise((resolve) => {
                    setTimeout(resolve, 20);
                });

                expect(reapplyRequests).toBe(0);
            } finally {
                restoreMutationObserver();
            }
        },
    );

    it('requests marked data on live enable and resumes the counter', async () => {
        const restoreMutationObserver = mockMutationObserver();
        document.body.innerHTML = '<div id="live-ext-bait" class="ad_header">text</div>';

        // ExtendedCss is applied by the background, so this page gets no
        // ExtCSS instance that the controller could count. The marked native
        // CSS the background injects with it shows that the counter resumed.
        const style = document.createElement('style');
        style.textContent = [
            "@property --adguard-hit { syntax: '*'; inherits: false; initial-value: ''; }",
            "div.ad_header { display: none !important; --adguard-hit: 'adguard0%3B36' !important; }",
        ].join('\n');

        let reapplyRequests = 0;

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;

                        return {
                            isAppStarted: true,
                            areHitsStatsCollected: true,
                            areNativeHitsStatsCollected: true,
                            extCssMarkersState: ExtCssMarkersState.Applied,
                            extCssRules: null,
                            nativeCssSelectors: null,
                        };
                    }

                    return {
                        isAppStarted: true,
                        areHitsStatsCollected: false,
                        areNativeHitsStatsCollected: false,
                        extCssMarkersState: ExtCssMarkersState.NotRequired,
                        extCssRules: null,
                        nativeCssSelectors: null,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            // The element was already in the document when collection was
            // enabled. The background marked its rule before the reapply
            // response resumed the counter.
            document.head.appendChild(style);

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(reapplyRequests).toBe(1);
            expect(getBaitStats(sendAppMessageSpy, 0).length).toBeGreaterThan(0);
        } finally {
            style.remove();
            document.body.innerHTML = '';
            restoreMutationObserver();
        }
    });

    it('does not apply ExtendedCss rules in the page', async () => {
        const restoreMutationObserver = mockMutationObserver();
        document.body.innerHTML = '<div class="ad_header">text</div>';

        const rules = ['#?#.ad_header:contains(text)'];

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    return {
                        ...getCosmeticData(rules, true),
                        areNativeHitsStatsCollected: !!isReapply,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(sendAppMessageSpy).toHaveBeenCalledWith(expect.objectContaining({
                payload: expect.objectContaining({ reapplyHits: true }),
            }));

            // The background applies ExtendedCss, so a rule that arrives in the
            // response must not hide anything in this page.
            const bait = document.querySelector('.ad_header') as HTMLElement;
            expect(getComputedStyle(bait).display).not.toBe('none');
        } finally {
            document.body.innerHTML = '';
            restoreMutationObserver();
        }
    });

    it('does not request marked data again when the reapply reports no ExtendedCss rules', async () => {
        const restoreMutationObserver = mockMutationObserver();
        document.body.innerHTML = '<div id="preserved-ext-bait" class="ad_header">text</div>';

        const rules = ['#?#.ad_header:contains(text)'];
        let reapplyRequests = 0;

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (!isReapply) {
                        return getCosmeticData(rules, false);
                    }

                    reapplyRequests += 1;

                    return {
                        isAppStarted: true,
                        areHitsStatsCollected: true,
                        areNativeHitsStatsCollected: true,
                        extCssMarkersState: ExtCssMarkersState.NotRequired,
                        extCssRules: null,
                        nativeCssSelectors: null,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            /**
             * Sends an enable message and lets the controller process it.
             */
            const enableCollectStats = async (): Promise<void> => {
                triggerRuntimeMessage({
                    handlerName: 'tsWebExtension',
                    type: MessageType.SetCollectHitStats,
                    payload: { isCollectStats: true },
                });

                await new Promise((resolve) => {
                    setTimeout(resolve, 20);
                });
            };

            await enableCollectStats();
            await enableCollectStats();

            // The marked data is in place, so a later enable must not ask for
            // it again.
            expect(reapplyRequests).toBe(1);
        } finally {
            document.body.innerHTML = '';
            restoreMutationObserver();
        }
    });

    it('resumes the counter when only the ExtendedCss markers reached the page', async () => {
        const restoreMutationObserver = mockMutationObserver();
        document.body.innerHTML = '<div id="native-failed-bait" class="ad_header">text</div>';

        let reapplyRequests = 0;

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;

                        // The background applied the marked ExtendedCss rules
                        // but could not add the marked native CSS.
                        return {
                            isAppStarted: true,
                            areHitsStatsCollected: true,
                            areNativeHitsStatsCollected: false,
                            extCssMarkersState: ExtCssMarkersState.Applied,
                            extCssRules: null,
                            nativeCssSelectors: null,
                        };
                    }

                    return {
                        isAppStarted: true,
                        areHitsStatsCollected: false,
                        areNativeHitsStatsCollected: false,
                        extCssMarkersState: ExtCssMarkersState.NotRequired,
                        extCssRules: null,
                        nativeCssSelectors: null,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            // ExtendedCss hits do not depend on the native CSS injection, so
            // the counter must not stay paused.
            const counter = (cosmeticController as unknown as {
                cssHitsCounter?: { paused: boolean };
            }).cssHitsCounter;
            expect(counter?.paused).toBe(false);
            expect(reapplyRequests).toBe(1);

            // Native markers are still missing, so the next enable retries
            // the marked-data request.
            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: false },
            });
            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(reapplyRequests).toBe(2);
        } finally {
            document.body.innerHTML = '';
            restoreMutationObserver();
        }
    });

    it('resumes and reports a pending native hit when collection is toggled during a reapply', async () => {
        const restoreMutationObserver = mockMutationObserver();
        document.body.innerHTML = '';

        const style = document.createElement('style');
        style.textContent = [
            "@property --adguard-hit { syntax: '*'; inherits: false; initial-value: ''; }",
            "div.native-toggle-bait { display: none !important; --adguard-hit: 'adguard0%3B39' !important; }",
        ].join('\n');

        let reapplyRequests = 0;
        let resolveReapply!: (value: ContentScriptCosmeticData) => void;
        let reapplyStartedResolve!: () => void;

        const reapplyPromise = new Promise<ContentScriptCosmeticData>((resolve) => {
            resolveReapply = resolve;
        });
        const reapplyStarted = new Promise<void>((resolve) => {
            reapplyStartedResolve = resolve;
        });

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;
                        reapplyStartedResolve();

                        return reapplyPromise;
                    }

                    return {
                        isAppStarted: true,
                        areHitsStatsCollected: true,
                        areNativeHitsStatsCollected: false,
                        extCssMarkersState: ExtCssMarkersState.NotRequired,
                        extCssRules: null,
                        nativeCssSelectors: null,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await reapplyStarted;

            // The setting is disabled and enabled again while the marked data
            // is being injected.
            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: false },
            });
            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            const bait = document.createElement('div');
            bait.className = 'native-toggle-bait';
            bait.textContent = 'text';
            document.body.appendChild(bait);

            // The background marked the rule of the element above before the
            // reapply response resumed the counter.
            document.head.appendChild(style);

            resolveReapply({
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: true,
                extCssMarkersState: ExtCssMarkersState.Applied,
                extCssRules: null,
                nativeCssSelectors: null,
            });

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            // The enable dropped during the reapply is served by the response
            // in flight, so no second request is made.
            expect(reapplyRequests).toBe(1);
            expect(getBaitStats(sendAppMessageSpy, 0).length).toBeGreaterThan(0);
        } finally {
            style.remove();
            document.body.innerHTML = '';
            restoreMutationObserver();
        }
    });

    it('stops reporting after a disable and leaves ExtCSS hits to the background', async () => {
        const restoreMutationObserver = mockMutationObserver();
        document.body.innerHTML = [
            '<div id="extcss-bait" class="ad_header">text</div>',
            '<div id="native-hits-after-disable" class="native-hit-bait">text</div>',
        ].join('');

        // The background hid the element with marked native CSS.
        const style = document.createElement('style');
        style.textContent = [
            "@property --adguard-hit { syntax: '*'; inherits: false; initial-value: ''; }",
            "div.native-hit-bait { display: none !important; --adguard-hit: 'adguard0%3B38' !important; }",
        ].join('\n');
        document.head.appendChild(style);

        try {
            const sendAppMessageSpy = vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockResolvedValue({
                    isAppStarted: true,
                    areHitsStatsCollected: true,
                    areNativeHitsStatsCollected: true,
                    extCssMarkersState: ExtCssMarkersState.Applied,
                    // ExtendedCss is applied by the background, so a rule
                    // string in the response must not reach the page.
                    extCssRules: ['.ad_header:contains(text) { display: none !important; }'],
                    nativeCssSelectors: null,
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            // The rules of the response are never applied in the page.
            const bait = document.querySelector('#extcss-bait') as HTMLElement;
            expect(getComputedStyle(bait).display).not.toBe('none');

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: false },
            });

            const counter = (cosmeticController as unknown as {
                cssHitsCounter?: { paused: boolean };
            }).cssHitsCounter;
            expect(counter?.paused).toBe(true);

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            const statsAfterDisable = getBaitStats(sendAppMessageSpy, 0).length;

            // A native hit found after the disable must not reach the log.
            const lateBait = document.createElement('div');
            lateBait.className = 'native-hit-bait';
            lateBait.textContent = 'late';
            document.body.appendChild(lateBait);

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(getBaitStats(sendAppMessageSpy, 0)).toHaveLength(statsAfterDisable);
        } finally {
            style.remove();
            document.body.innerHTML = '';
            restoreMutationObserver();
        }
    });

    it.each([
        {
            label: 'an empty response',
            firstResponse: undefined,
        },
        {
            label: 'a stale document response',
            firstResponse: {
                isAppStarted: true,
                areHitsStatsCollected: true,
                areNativeHitsStatsCollected: false,
                extCssMarkersState: ExtCssMarkersState.NotRequired,
                extCssRules: null,
                nativeCssSelectors: null,
            },
        },
    ])('retries marked data after $label', async ({ firstResponse }) => {
        const restoreMutationObserver = mockMutationObserver();
        vi.useFakeTimers();
        let reapplyRequests = 0;

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;
                        return reapplyRequests === 1
                            ? firstResponse
                            : getCosmeticData([], true);
                    }

                    return {
                        ...getCosmeticData([], true),
                        areNativeHitsStatsCollected: false,
                        extCssMarkersState: ExtCssMarkersState.Applied,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();

            await vi.advanceTimersByTimeAsync(0);
            expect(reapplyRequests).toBe(1);

            const retryTimeout = (CosmeticControllerCommon as unknown as {
                GET_COSMETIC_DATA_RETRY_TIMEOUT_MS: number;
            }).GET_COSMETIC_DATA_RETRY_TIMEOUT_MS;
            await vi.advanceTimersByTimeAsync(retryTimeout);

            expect(reapplyRequests).toBe(2);
        } finally {
            vi.useRealTimers();
            restoreMutationObserver();
        }
    });

    it('does not retry a final response with collection disabled', async () => {
        const restoreMutationObserver = mockMutationObserver();
        vi.useFakeTimers();
        let reapplyRequests = 0;

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;
                        return {
                            ...getCosmeticData([], false),
                            areNativeHitsStatsCollected: false,
                        };
                    }

                    return {
                        ...getCosmeticData([], true),
                        areNativeHitsStatsCollected: false,
                        extCssMarkersState: ExtCssMarkersState.Applied,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            cosmeticController.init();
            const collectorObserver = MutationObserverMock.last!;

            await vi.advanceTimersByTimeAsync(0);
            expect(reapplyRequests).toBe(1);
            expect(collectorObserver.isDisconnected).toBe(true);

            const retryTimeout = (CosmeticControllerCommon as unknown as {
                GET_COSMETIC_DATA_RETRY_TIMEOUT_MS: number;
            }).GET_COSMETIC_DATA_RETRY_TIMEOUT_MS;
            await vi.advanceTimersByTimeAsync(retryTimeout * 2);

            expect(reapplyRequests).toBe(1);
        } finally {
            vi.useRealTimers();
            restoreMutationObserver();
        }
    });

    it('retries marked data after a failed reapply', async () => {
        const restoreMutationObserver = mockMutationObserver();
        let reapplyRequests = 0;

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation(async (message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;
                        return null;
                    }

                    return {
                        isAppStarted: true,
                        areHitsStatsCollected: false,
                        areNativeHitsStatsCollected: false,
                        extCssMarkersState: ExtCssMarkersState.NotRequired,
                        extCssRules: [],
                        nativeCssSelectors: null,
                    };
                });

            const cosmeticController = createController(CosmeticController);
            // Keep this case on the explicit-enable path. Automatic retries of
            // empty responses are covered by the fake-timer cases above.
            (cosmeticController as unknown as { reapplyTries: number }).reapplyTries = (
                CosmeticControllerCommon as unknown as { MAX_GET_COSMETIC_DATA_TRIES: number }
            ).MAX_GET_COSMETIC_DATA_TRIES;
            cosmeticController.init();

            // Enable collection before the unmarked cosmetic data response
            // is applied. The controller creates a counter and asks for
            // marked data, but the request fails.
            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(reapplyRequests).toBe(1);

            // The counter still exists over unmarked CSS. Enabling again must
            // request the marked data instead of resuming the counter.
            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            await new Promise((resolve) => {
                setTimeout(resolve, 20);
            });

            expect(reapplyRequests).toBe(2);
        } finally {
            restoreMutationObserver();
        }
    });

    it('retries an enable dropped while a reapply is in flight', async () => {
        const restoreMutationObserver = mockMutationObserver();
        let reapplyRequests = 0;
        let resolveFirstReapply!: (value: null) => void;
        let firstReapplyStartedResolve!: () => void;
        let secondReapplyStartedResolve!: () => void;

        const firstReapplyStarted = new Promise<void>((resolve) => {
            firstReapplyStartedResolve = resolve;
        });
        const secondReapplyStarted = new Promise<void>((resolve) => {
            secondReapplyStartedResolve = resolve;
        });

        try {
            vi.spyOn(SendMessageModule, 'sendAppMessage')
                .mockImplementation((message) => {
                    const isReapply = message.type === MessageType.GetCosmeticData
                        && (message.payload as { reapplyHits?: boolean }).reapplyHits;

                    if (isReapply) {
                        reapplyRequests += 1;

                        if (reapplyRequests === 1) {
                            firstReapplyStartedResolve();
                            return new Promise((resolve) => {
                                resolveFirstReapply = resolve;
                            });
                        }

                        secondReapplyStartedResolve();
                        return Promise.resolve(null);
                    }

                    return Promise.resolve({
                        isAppStarted: true,
                        areHitsStatsCollected: false,
                        areNativeHitsStatsCollected: false,
                        extCssMarkersState: ExtCssMarkersState.NotRequired,
                        extCssRules: [],
                        nativeCssSelectors: null,
                    });
                });

            const cosmeticController = createController(CosmeticController);
            // The explicit enable must drive the second request in this case,
            // not the automatic empty-response retry.
            (cosmeticController as unknown as { reapplyTries: number }).reapplyTries = (
                CosmeticControllerCommon as unknown as { MAX_GET_COSMETIC_DATA_TRIES: number }
            ).MAX_GET_COSMETIC_DATA_TRIES;
            cosmeticController.init();

            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            await firstReapplyStarted;

            // Disable and enable while the first request is still pending.
            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: false },
            });
            triggerRuntimeMessage({
                handlerName: 'tsWebExtension',
                type: MessageType.SetCollectHitStats,
                payload: { isCollectStats: true },
            });

            resolveFirstReapply(null);

            await secondReapplyStarted;
            expect(reapplyRequests).toBe(2);
        } finally {
            restoreMutationObserver();
        }
    });
});
