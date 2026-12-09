import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    type Mock,
    vi,
} from 'vitest';

// Installs the engine the way the background does: the prebuilt script asset
// goes into the document before the rule strings.
import '../../../../src/lib/common/extcss-engine';

import { extCssInjectedApply, extCssInjectedDispose } from '../../../../src/lib/common/extcss-apply-fn';
import { EXTCSS_PROTOCOL } from '../../../../src/lib/common/extcss-protocol';
import { logger } from '../../../../src/lib/common/utils/logger';
import { CosmeticApi } from '../../../../src/lib/mv3/background/cosmetic-api';
import { ScriptingApi } from '../../../../src/lib/mv3/background/scripting-api';
import { type FrameMV3, type PreparedCosmeticResultMV3 } from '../../../../src/lib/mv3/tabs/frame';
import { tabsApi } from '../../../../src/lib/mv3/tabs/tabs-api';

vi.mock('../../../../src/lib/mv3/tabs/tabs-api', () => ({
    tabsApi: {
        getFrameContext: vi.fn(),
    },
}));

vi.mock('../../../../src/lib/mv3/background/app-context', () => ({
    appContext: {
        configuration: {
            settings: {
                extCssScriptUrl: 'extcss-inject.js',
            },
        },
    },
}));

const makePrepared = (extCssRules: string[] | null): PreparedCosmeticResultMV3 => ({
    cssText: '',
    extCssRules,
    areHitsStatsCollected: false,
    localRules: {
        scriptTexts: [],
        scriptletDataList: [],
        rawRules: [],
    },
    remoteRules: {
        scriptText: '',
        rawRules: [],
    },
});

const makeFrameContext = (
    preparedCosmeticResult: PreparedCosmeticResultMV3,
    overrides: Partial<FrameMV3> = {},
): FrameMV3 => ({
    url: 'https://example.com/',
    tabId: 1,
    frameId: 0,
    preparedCosmeticResult,
    ...overrides,
} as FrameMV3);

describe('CosmeticApi.applyCosmeticRules — ExtendedCss injection', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        vi.mocked(tabsApi.getFrameContext).mockReset();
        vi.spyOn(ScriptingApi, 'executeExtCss').mockResolvedValue();
        vi.spyOn(ScriptingApi, 'disposeExtCss').mockResolvedValue();
        vi.spyOn(ScriptingApi, 'insertCSS').mockResolvedValue();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('injects ExtendedCss via executeExtCss when rules exist', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(makePrepared(rules)));

        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        expect(ScriptingApi.executeExtCss).toHaveBeenCalledTimes(1);
        expect(ScriptingApi.executeExtCss).toHaveBeenCalledWith({
            tabId: 1,
            frameId: 0,
            cssRules: rules,
            collectStats: false,
            scriptUrl: 'extcss-inject.js',
        });
    });

    it('does not inject the rules when the engine script url is not configured', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(makePrepared(rules)));
        const { appContext } = await import('../../../../src/lib/mv3/background/app-context');
        const { configuration } = appContext;
        appContext.configuration = undefined;
        const errorSpy = vi.spyOn(logger, 'error');

        try {
            await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

            expect(ScriptingApi.executeExtCss).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledTimes(1);
        } finally {
            appContext.configuration = configuration;
        }
    });

    it('forwards areHitsStatsCollected from the prepared result to executeExtCss', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(
            { ...makePrepared(rules), areHitsStatsCollected: true },
        ));

        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        expect(ScriptingApi.executeExtCss).toHaveBeenCalledWith({
            tabId: 1,
            frameId: 0,
            cssRules: rules,
            collectStats: true,
            scriptUrl: 'extcss-inject.js',
        });
    });

    it('disposes instead of injecting when extCssRules is null', async () => {
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(makePrepared(null)));

        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        expect(ScriptingApi.executeExtCss).not.toHaveBeenCalled();
        expect(ScriptingApi.disposeExtCss).toHaveBeenCalledTimes(1);
    });

    it('binds the injection to the frame context document', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(
            makePrepared(rules),
            { documentId: 'document-1' },
        ));

        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        expect(ScriptingApi.executeExtCss).toHaveBeenCalledWith({
            tabId: 1,
            frameId: 0,
            documentId: 'document-1',
            cssRules: rules,
            collectStats: false,
            scriptUrl: 'extcss-inject.js',
        });
    });

    it('disposes the retained instance when the rule set becomes empty', async () => {
        const frameContext = makeFrameContext(
            makePrepared([]),
            { documentId: 'document-1' },
        );
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(frameContext);

        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        expect(ScriptingApi.executeExtCss).not.toHaveBeenCalled();
        expect(ScriptingApi.disposeExtCss).toHaveBeenCalledWith({
            tabId: 1,
            frameId: 0,
            documentId: 'document-1',
        });
    });

    it('does not record a failed disposal as applied and retries it on a later request', async () => {
        const frameContext = makeFrameContext(makePrepared([]), { documentId: 'document-1' });
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(frameContext);

        const { applyExtCssRules, extCssMarkersApplied } = CosmeticApi as unknown as {
            applyExtCssRules: (context: FrameMV3) => Promise<void>;
            extCssMarkersApplied: WeakMap<object, { applied: boolean }>;
        };

        // The in-page dispose() threw, so the old instance and its observer are
        // still active and the state must not be reported as applied.
        vi.mocked(ScriptingApi.disposeExtCss).mockRejectedValueOnce(new Error('dispose threw'));
        const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {});

        await applyExtCssRules(frameContext);

        expect(extCssMarkersApplied.get(frameContext)?.applied).toBe(false);
        expect(infoSpy).toHaveBeenCalledWith(
            expect.stringContaining('injectExtCssRules'),
            expect.any(Error),
        );

        // A later request disposes again without a disposed marker, and only a
        // successful disposal is recorded.
        await applyExtCssRules(frameContext);

        expect(ScriptingApi.disposeExtCss).toHaveBeenCalledTimes(2);
        expect(extCssMarkersApplied.get(frameContext)?.applied).toBe(true);
    });

    it('does not inject ExtendedCss on onResponseStarted (shouldApplyCss=false)', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(makePrepared(rules)));

        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: false });

        expect(ScriptingApi.executeExtCss).not.toHaveBeenCalled();
    });

    it('does not await the ExtendedCss injection (startup must not block on it)', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(makePrepared(rules)));

        // Never settle, like a slow executeScript in a busy open tab: awaiting
        // it used to delay `processOpenTabs` and therefore `isAppStarted`.
        let resolveInjection: () => void = () => {};
        vi.mocked(ScriptingApi.executeExtCss).mockImplementation(() => new Promise<void>((resolve) => {
            resolveInjection = resolve;
        }));

        await expect(CosmeticApi.applyCosmeticRules({
            tabId: 1,
            frameId: 0,
            shouldApplyCss: true,
        })).resolves.toEqual(expect.any(Array));

        // Release the pending injection so it cannot outlive the test.
        resolveInjection();
    });

    it('logs scripting-path ExtendedCss failures at info level with no retry or fallback', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(makePrepared(rules)));
        const injectionError = new Error('Cannot access contents of the page');
        vi.mocked(ScriptingApi.executeExtCss).mockRejectedValue(injectionError);
        const infoSpy = vi.spyOn(logger, 'info');

        // Must not throw: the injection helper catches internally and the ExtendedCss
        // task is not awaited, so no unhandled rejection reaches the worker.
        const result = await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        // Single attempt — no retry loop.
        expect(ScriptingApi.executeExtCss).toHaveBeenCalledTimes(1);
        expect(result).toEqual(expect.any(Array));

        // Logged once at info level — the same level as the other injection
        // failures in this class — with the context-tagged message and the error.
        const expectedMessage = '[tsweb.CosmeticApi.injectExtCssRules]:'
            + ' error occurred during injection into tabId 1 and frameId 0 ';
        await vi.waitFor(() => {
            expect(infoSpy).toHaveBeenCalledTimes(1);
        });
        expect(infoSpy).toHaveBeenCalledWith(
            expect.stringContaining(expectedMessage),
            injectionError,
        );
    });

    it('logs an engine guard failure returned by a resolved Chromium injection at error level', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(makePrepared(rules)));
        vi.mocked(ScriptingApi.executeExtCss).mockRestore();
        const executeScript = vi.mocked(chrome.scripting.executeScript) as unknown as Mock;
        const message = 'ExtendedCss engine is not loaded';
        executeScript
            .mockReset()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{
                result: {
                    error: 'engine-not-loaded',
                    message,
                },
            }]);
        const errorSpy = vi.spyOn(logger, 'error');
        const infoSpy = vi.spyOn(logger, 'info');

        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        // A guard failure is deterministic, so it reaches the default log
        // level instead of the debug-only injection-failure path.
        await vi.waitFor(() => {
            expect(errorSpy).toHaveBeenCalledTimes(1);
        });
        expect(errorSpy).toHaveBeenCalledWith(
            expect.stringContaining(`${message} (guard engine-not-loaded, tabId 1, frameId 0)`),
        );
        expect(infoSpy).not.toHaveBeenCalled();
    });

    it('reports Failed and injects nothing for an empty engine script url', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        const frameContext = makeFrameContext(makePrepared(rules));
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(frameContext);
        const { appContext } = await import('../../../../src/lib/mv3/background/app-context');
        const { configuration } = appContext;
        if (!configuration) {
            throw new Error('The test configuration must be set');
        }
        const { extCssScriptUrl } = configuration.settings;
        configuration.settings.extCssScriptUrl = '';
        const errorSpy = vi.spyOn(logger, 'error');

        try {
            await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

            // An empty url is as unusable as a missing one: the asset cannot be
            // injected, so the marked rules are recorded as failed rather than
            // applied.
            await vi.waitFor(() => {
                expect(errorSpy).toHaveBeenCalledTimes(1);
            });
            expect(ScriptingApi.executeExtCss).not.toHaveBeenCalled();
        } finally {
            configuration.settings.extCssScriptUrl = extCssScriptUrl;
        }
    });

    it('registers the pending injection before the asset and settles it after the apply', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        const frameContext = makeFrameContext(makePrepared(rules), { documentId: 'document-1' });
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(frameContext);
        vi.mocked(ScriptingApi.executeExtCss).mockRestore();

        const { applyExtCssRules, extCssInjectionInFlight, extCssMarkersApplied } = CosmeticApi as unknown as {
            applyExtCssRules: (context: FrameMV3) => Promise<void>;
            extCssInjectionInFlight: WeakMap<object, { promise: Promise<void> }>;
            extCssMarkersApplied: WeakMap<object, { applied: boolean }>;
        };

        const executeScript = vi.mocked(chrome.scripting.executeScript) as unknown as Mock;
        let resolveAsset: () => void = () => {};
        executeScript
            .mockReset()
            .mockImplementationOnce(() => {
                // The registry entry must already exist when the asset call
                // reaches the browser, so a marked re-apply can wait for it.
                expect(extCssInjectionInFlight.get(frameContext)).toBeDefined();

                return new Promise<void>((resolve) => {
                    resolveAsset = resolve;
                });
            })
            .mockResolvedValueOnce([{ result: true }]);

        const injection = applyExtCssRules(frameContext);

        // The operation is registered synchronously by the caller, before the
        // asset call reaches the browser.
        expect(extCssInjectionInFlight.get(frameContext)).toBeDefined();

        await vi.waitFor(() => {
            expect(executeScript).toHaveBeenCalledTimes(1);
        });
        expect(executeScript.mock.calls[0][0]).toEqual(expect.objectContaining({
            files: ['extcss-inject.js'],
        }));
        // Still registered while only the asset call has run.
        expect(extCssInjectionInFlight.get(frameContext)).toBeDefined();
        expect(extCssMarkersApplied.get(frameContext)).toBeUndefined();

        resolveAsset();
        await injection;

        // The apply call ran second, and the operation is settled only after
        // it returned.
        expect(executeScript).toHaveBeenCalledTimes(2);
        expect(executeScript.mock.calls[1][0]).toEqual(expect.objectContaining({
            func: expect.any(Function),
        }));
        expect(extCssInjectionInFlight.get(frameContext)).toBeUndefined();
        expect(extCssMarkersApplied.get(frameContext)?.applied).toBe(true);
    });

    it('does not record Applied when the apply call resolves without the success sentinel', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        const frameContext = makeFrameContext(makePrepared(rules), { documentId: 'document-1' });
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(frameContext);
        vi.mocked(ScriptingApi.executeExtCss).mockRestore();

        const { applyExtCssRules, extCssMarkersApplied } = CosmeticApi as unknown as {
            applyExtCssRules: (context: FrameMV3) => Promise<void>;
            extCssMarkersApplied: WeakMap<object, { applied: boolean }>;
        };

        // Chromium resolves with a `null` result when the injected function
        // throws, so the missing sentinel must not pass as a success.
        const executeScript = vi.mocked(chrome.scripting.executeScript) as unknown as Mock;
        executeScript
            .mockReset()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ result: null }]);
        const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {});

        await applyExtCssRules(frameContext);

        expect(extCssMarkersApplied.get(frameContext)?.applied).toBe(false);
        expect(infoSpy).toHaveBeenCalledWith(
            expect.stringContaining('injectExtCssRules'),
            expect.any(Error),
        );
    });

    it('runs the asset call inside the queued operation and keeps the tail on a stale request', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        const frameContext = makeFrameContext(makePrepared(rules), { documentId: 'document-1' });
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(frameContext);
        vi.mocked(ScriptingApi.executeExtCss).mockRestore();

        const { applyExtCssRules, runQueuedExtCssOperation, extCssInjectionInFlight } = CosmeticApi as unknown as {
            applyExtCssRules: (context: FrameMV3) => Promise<void>;
            runQueuedExtCssOperation: (params: {
                frameContext: FrameMV3;
                documentId: string | undefined;
                operation: () => Promise<boolean>;
            }) => Promise<boolean>;
            extCssInjectionInFlight: WeakMap<object, {
                documentId?: string;
                preparedCosmeticResult?: unknown;
            }>;
        };

        const executeScript = vi.mocked(chrome.scripting.executeScript) as unknown as Mock;
        let resolveAsset!: () => void;
        let entryAtAssetCall: { documentId?: string; preparedCosmeticResult?: unknown } | undefined;
        executeScript
            .mockReset()
            .mockImplementationOnce(() => {
                // The asset call runs inside the queued operation: the queue
                // entry is already registered when the file is injected.
                entryAtAssetCall = extCssInjectionInFlight.get(frameContext);

                return new Promise<void>((resolve) => {
                    resolveAsset = resolve;
                });
            })
            .mockResolvedValue([{ result: true }]);

        const first = applyExtCssRules(frameContext);

        await vi.waitFor(() => {
            expect(executeScript).toHaveBeenCalledTimes(1);
        });

        expect(entryAtAssetCall?.documentId).toBe('document-1');
        expect(entryAtAssetCall?.preparedCosmeticResult).toBe(frameContext.preparedCosmeticResult);

        const tail = extCssInjectionInFlight.get(frameContext);
        expect(tail).toBeDefined();

        // A navigation mutates the live context in place. A request that
        // captured the previous document is rejected before it reads or
        // replaces the tail of the current document.
        frameContext.documentId = 'document-2';
        let staleOperationRan = false;
        const staleAccepted = await runQueuedExtCssOperation({
            frameContext,
            documentId: 'document-1',
            operation: async () => {
                staleOperationRan = true;
                return false;
            },
        });

        expect(staleAccepted).toBe(false);
        expect(staleOperationRan).toBe(false);
        expect(extCssInjectionInFlight.get(frameContext)).toBe(tail);
        expect(executeScript).toHaveBeenCalledTimes(1);

        resolveAsset();
        await first;

        // Only the first operation injected: the asset call and the apply call.
        expect(executeScript).toHaveBeenCalledTimes(2);
    });

    it('does not record Applied for a document that changed while the asset was injected', async () => {
        const rules = ['div:has(.ad) { display: none !important; }'];
        const frameContext = makeFrameContext(makePrepared(rules), { documentId: 'document-1' });
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(frameContext);
        vi.mocked(ScriptingApi.executeExtCss).mockRestore();

        const { applyExtCssRules, extCssMarkersApplied } = CosmeticApi as unknown as {
            applyExtCssRules: (context: FrameMV3) => Promise<void>;
            extCssMarkersApplied: WeakMap<object, { applied: boolean }>;
        };

        const executeScript = vi.mocked(chrome.scripting.executeScript) as unknown as Mock;
        let resolveAsset: () => void = () => {};
        executeScript
            .mockReset()
            .mockImplementationOnce(() => new Promise<void>((resolve) => {
                resolveAsset = resolve;
            }))
            // The apply call still targets document-1, which is gone after the
            // navigation, so Chromium rejects it.
            .mockRejectedValueOnce(new Error('No document with id document-1'));

        const injection = applyExtCssRules(frameContext);

        await vi.waitFor(() => {
            expect(executeScript).toHaveBeenCalledTimes(1);
        });

        // A same-URL commit keeps the frame context and replaces the document
        // while the asset call is in flight.
        frameContext.documentId = 'document-2';
        resolveAsset();
        await injection;

        // The rules belong to document-1, so no record describes document-2,
        // and the page cannot report the marked rules as applied.
        expect(extCssMarkersApplied.get(frameContext)).toBeUndefined();
        expect(executeScript).toHaveBeenCalledTimes(2);
        expect(executeScript.mock.calls[1][0]).toEqual(expect.objectContaining({
            target: { tabId: 1, documentIds: ['document-1'] },
        }));
    });
});

describe('CosmeticApi.applyCosmeticRules — end-to-end in jsdom', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        vi.mocked(tabsApi.getFrameContext).mockReset();
        vi.spyOn(ScriptingApi, 'insertCSS').mockResolvedValue();
        document.body.innerHTML = '';
    });

    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('the injected func hides a matching :has() element when executed', async () => {
        document.body.innerHTML = '<div class="ad"><span class="child">ad</span></div>';

        // Drive the real `extCssInjectedApply` through the injection call
        // shape that `executeExtCss` would hand to
        // `chrome.scripting.executeScript`.
        vi.spyOn(ScriptingApi, 'executeExtCss').mockImplementation(async (params) => {
            extCssInjectedApply(params.cssRules, params.collectStats, EXTCSS_PROTOCOL);
        });

        const rules = ['.ad:has(.child) { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(makePrepared(rules)));

        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        const ad = document.querySelector('.ad') as HTMLElement;
        expect(ad.style.getPropertyValue('display')).toBe('none');
        expect(ad.style.getPropertyPriority('display')).toBe('important');
    });

    it('disposes the instance when a recreated frame context gets an empty rule set', async () => {
        document.body.innerHTML = '<div class="ad">ad</div>';

        vi.spyOn(ScriptingApi, 'executeExtCss').mockImplementation(async (params) => {
            extCssInjectedApply(params.cssRules, params.collectStats, EXTCSS_PROTOCOL);
        });
        vi.spyOn(ScriptingApi, 'disposeExtCss').mockImplementation(async () => {
            extCssInjectedDispose(EXTCSS_PROTOCOL);
        });

        const rules = ['.ad { display: none !important; }'];
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(
            makePrepared(rules),
            { documentId: 'document-1' },
        ));
        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        const ad = document.querySelector('.ad') as HTMLElement;
        expect(ad.style.getPropertyValue('display')).toBe('none');

        // A frame context recreated for the same document — a BFCache restore,
        // a prerender activation — holds no record of the injected instance,
        // while the document still does. The empty rule set must dispose it.
        vi.mocked(tabsApi.getFrameContext).mockReturnValue(makeFrameContext(
            makePrepared([]),
            { documentId: 'document-1' },
        ));
        await CosmeticApi.applyCosmeticRules({ tabId: 1, frameId: 0, shouldApplyCss: true });

        expect(ad.style.getPropertyValue('display')).toBe('');
    });
});
