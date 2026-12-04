import { type CosmeticRule, type ScriptletData } from '@adguard/tsurlfilter';

import { isCollectStatsEnabledForDocument } from '../../common/collect-hit-stats';
import { BACKGROUND_TAB_ID } from '../../common/constants';
import {
    type ContentScriptCosmeticData,
    CosmeticApiCommon,
    type LogJsRulesParams,
    type MarkedCssFrameContext,
} from '../../common/cosmetic-api';
import { createFrameMatchQuery, type CreateFrameMatchQueryOptions } from '../../common/utils/create-frame-match-query';
import { logger } from '../../common/utils/logger';
import { getDomain, isExtensionUrl } from '../../common/utils/url';
import { type FrameMV3, type PreparedCosmeticResultMV3 } from '../tabs/frame';
import { tabsApi } from '../tabs/tabs-api';

import { appContext } from './app-context';
import { engineApi } from './engine-api';
import { filterUncoveredRules, getCoveredRules } from './preregistered-scripts/coverage';
import { ScriptingApi } from './scripting-api';
import { localScriptRulesService } from './services/local-script-rules-service';
import { UserScriptsApi } from './user-scripts-api';

/**
 * Data for JS and scriptlets rules for MV3.
 */
type ScriptsAndScriptletsDataMv3 = {
    /**
     * Script texts from JS rules.
     */
    scriptTexts: string[];

    /**
     * List of scriptlet data objects.
     */
    scriptletDataList: ScriptletData[];
};

type LogJsRulesParamsMv3 = LogJsRulesParams & {
    /**
     * Computed result which prepared for injection.
     */
    preparedCosmeticResult: PreparedCosmeticResultMV3;
};

/**
 * Parameters of {@link CosmeticApi.applyCosmeticRules}.
 */
interface ApplyCosmeticRulesParams {
    /**
     * Tab id.
     */
    tabId: number;

    /**
     * Frame id.
     */
    frameId: number;

    /**
     * Whether to apply CSS. We do not apply CSS on onResponseStarted, since
     * it might be too early. Instead, we wait until the DOM is ready on
     * onCommitted and apply it then.
     */
    shouldApplyCss: boolean;

    /**
     * Whether the document was loaded before the current service worker
     * started (e.g. tabs found on browser startup). Such pages could only
     * receive the preregistered bundle from registrations persisted across
     * the SW restart, so only those registrations' rules are skipped from
     * dynamic injection. Defaults to false.
     */
    preExistingDocument?: boolean;
}

/**
 * Resolves a frame context for preregistered coverage lookups.
 *
 * @param tabId Tab id.
 * @param frameId Frame id.
 *
 * @returns Frame context or `undefined` when the frame is unknown.
 */
const getFrameContext = (tabId: number, frameId: number): FrameMV3 | undefined => (
    tabsApi.getFrameContext(tabId, frameId)
);

/**
 * Cosmetic api class.
 * Used to prepare and inject javascript and css into pages.
 */
export class CosmeticApi extends CosmeticApiCommon {
    /**
     * Timeout for cosmetic injection retry on failure.
     */
    private static readonly INJECTION_RETRY_TIMEOUT_MS = 10;

    /**
     * Max number of tries to inject a marked stylesheet.
     */
    private static readonly INJECTION_MAX_TRIES = 100;

    /**
     * Waits for a marked CSS injection that is still in progress.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     *
     * @returns A promise that resolves when the pending injection settles.
     */
    public static waitForPendingCssInjection(tabId: number, frameId: number): Promise<void> {
        return CosmeticApiCommon.waitForPendingCssInjectionForContext(
            tabsApi.getFrameContext(tabId, frameId),
        );
    }

    /**
     * This is STEP 3: All previously matched script rules are processed and filtered:
     * Scriptlet and JS rules from pre-built filters (previously collected, pre-built and passed to the engine)
     * are going to be executed as functions via chrome.scripting API,
     * or userScripts API if User scripts API permission is explicitly granted.
     *
     * The whole process is explained below.
     *
     * To fully comply with Chrome Web Store policies regarding remote code execution,
     * we implement a strict security-focused approach for Scriptlet and JavaScript rules execution.
     *
     * 1. Default - regular users that did not grant User scripts API permission explicitly:
     *    - We collect and pre-build script rules from the filters and statically bundle
     *      them into the extension - STEP 1. See 'updateLocalResourcesForMv3' in our build tools.
     *      IMPORTANT: all scripts and their arguments are local and bundled within the extension.
     *    - These pre-verified local scripts are passed to the engine - STEP 2.
     *    - At runtime before the execution, we check if each script rule is included
     *      in our local scripts list (STEP 3).
     *    - Only pre-verified local scripts are executed via chrome.scripting API (STEP 4.1 and 4.2).
     *      All other scripts are discarded.
     *    - Custom filters are NOT allowed for regular users to prevent any possibility
     *      of remote code execution, regardless of rule interpretation.
     *
     * 2. For advanced users that explicitly granted User scripts API permission -
     *    via enabling the Developer mode or Allow user scripts in the extension details:
     *    - Custom filters are allowed and may contain Scriptlet and JS rules
     *      that can be executed using the browser's built-in userScripts API (STEP 4.3),
     *      which provides a secure sandbox.
     *    - This execution bypasses the local script verification process but remains
     *      isolated and secure through Chrome's native sandboxing.
     *    - This mode requires explicit user activation and is intended for advanced users only.
     *
     * IMPORTANT:
     * Custom filters are ONLY supported when User scripts API permission is explicitly enabled.
     * This strict policy prevents Chrome Web Store rejection due to potential remote script execution.
     * When custom filters are allowed, they may contain:
     * 1. Network rules – converted to DNR rules and applied via dynamic rules.
     * 2. Cosmetic rules – interpreted directly in the extension code.
     * 3. Scriptlet and JS rules – executed via the browser's userScripts API (userScripts.execute)
     *    with Chrome's native sandboxing providing security isolation.
     *
     * For regular users without User scripts API permission (default case):
     * - Only pre-bundled filters with statically verified scripts are supported.
     * - Downloading custom filters or any rules from remote sources is blocked entirely
     *   to ensure compliance with the store policies.
     *
     * This implementation ensures perfect compliance with Chrome Web Store policies
     * by preventing any possibility of remote code execution for regular users.
     *
     * It is possible to follow all places using this logic by searching JS_RULES_EXECUTION.
     */
    /**
     * Generates data for scriptlets and local scripts:
     * - functions for scriptlets,
     * - script texts for JS rules from pre-built filters.
     *
     * @param rules Cosmetic rules.
     *
     * @returns An object with data for scriptlets and script texts.
     */
    public static getScriptsAndScriptletsData(rules: CosmeticRule[]): ScriptsAndScriptletsDataMv3 {
        if (rules.length === 0) {
            return {
                scriptTexts: [],
                scriptletDataList: [],
            };
        }

        const uniqueScriptTexts = new Set<string>();
        const scriptletDataList = [];

        for (let i = 0; i < rules.length; i += 1) {
            const rule = rules[i];

            if (rule.isScriptlet) {
                const scriptletData = rule.getScriptletData();

                if (scriptletData) {
                    scriptletDataList.push(scriptletData);
                }
            } else {
                // TODO: Optimize script injection by checking if common scripts (e.g., AG_)
                //  are actually used in the rules. If not, avoid injecting them to reduce overhead.

                const ruleScriptText = rule.getContent();
                if (ruleScriptText) {
                    uniqueScriptTexts.add(ruleScriptText);
                }
            }
        }

        return {
            scriptTexts: [...uniqueScriptTexts],
            scriptletDataList,
        };
    }

    /**
     * Builds scripts from cosmetic rules.
     *
     * @param rules Cosmetic rules.
     * @param frameUrl Frame url.
     *
     * @returns Script text or empty string if no script rules are passed.
     *
     * @todo Move to common class when a way to use appContext in common
     * class will be found.
     */
    public static getScriptText(rules: CosmeticRule[], frameUrl?: string): string {
        if (rules.length === 0) {
            return '';
        }

        const uniqueScriptStrings = new Set<string>();

        // https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2584
        const debug = appContext?.configuration?.settings?.debugScriptlets;

        const scriptParams = {
            debug,
            frameUrl,
        };

        rules.forEach((rule) => {
            const scriptStr = rule.getScript(scriptParams);
            if (scriptStr) {
                uniqueScriptStrings.add(scriptStr);
            }
        });

        const scriptText = CosmeticApi.combineScripts(uniqueScriptStrings);

        return CosmeticApi.wrapScriptText(scriptText);
    }

    /**
     * Returns content script data for applying cosmetic.
     *
     * @param frameUrl Frame url.
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param options Optional content-script sender context, see
     * {@link CreateFrameMatchQueryOptions}.
     *
     * @returns Content script data for applying cosmetic.
     */
    public static getContentScriptData(
        frameUrl: string,
        tabId: number,
        frameId: number,
        options?: CreateFrameMatchQueryOptions,
    ): ContentScriptCosmeticData {
        const data: ContentScriptCosmeticData = {
            isAppStarted: false,
            areHitsStatsCollected: false,
            areNativeHitsStatsCollected: false,
            extCssRules: null,
            nativeCssSelectors: null,
        };

        // if storage is not initialized, then app is not ready yet.
        if (!appContext.isStorageInitialized) {
            return data;
        }

        const { isAppStarted, configuration } = appContext;
        const areHitsStatsCollected = configuration?.settings.collectStats || false;

        data.isAppStarted = isAppStarted;
        data.areHitsStatsCollected = areHitsStatsCollected;

        const tabContext = tabsApi.getTabContext(tabId);

        if (!tabContext?.info.url) {
            return data;
        }

        const matchQuery = createFrameMatchQuery(frameUrl, frameId, tabContext, options);

        // Do not collect hits stats if website is allowlisted. The match
        // query frame rule is derived from the frame URL for document-level
        // senders — e.g. prerendered main documents, whose tab context still
        // describes the previous page — so it reflects the actual document.
        // When no document-level rule matches the frame URL, there is no
        // allowlist for it and the stats are collected.
        const effectiveCollectStats = isCollectStatsEnabledForDocument(
            areHitsStatsCollected,
            matchQuery.frameRule,
        );

        data.areHitsStatsCollected = effectiveCollectStats;
        const frameContext = tabsApi.getFrameContext(tabId, frameId);
        const nativeHitsState = frameContext
            ? CosmeticApi.nativeHitsMarkersApplied.get(frameContext)
            : undefined;
        data.areNativeHitsStatsCollected = !!nativeHitsState?.applied
            && nativeHitsState.preparedCosmeticResult === frameContext?.preparedCosmeticResult;

        const cosmeticResult = engineApi.matchCosmetic(matchQuery);

        data.extCssRules = CosmeticApi.getExtCssRules(
            cosmeticResult,
            {
                areHitsStatsCollected: effectiveCollectStats,
                // always true for MV3
                // since minimum version of mv3 browser already supports :has()
                isNativeHasSupported: true,
            },
        );

        data.nativeCssSelectors = CosmeticApi.getNativeCssSelectors(
            cosmeticResult,
            { isNativeHasSupported: true },
        );

        return data;
    }

    /**
     * Re-applies marked native CSS after collection is enabled on an open page.
     *
     * The original stylesheet was injected without markers when the page was
     * loaded with collection disabled. The marked copy is added, so filtering
     * behavior is unchanged.
     *
     * @param frameUrl Frame url.
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param options Optional content-script sender context, see
     * {@link CreateFrameMatchQueryOptions}.
     *
     * @returns Content script data with marked ExtendedCss rules.
     */
    public static async reapplyMarkedCosmeticData(
        frameUrl: string,
        tabId: number,
        frameId: number,
        options?: CreateFrameMatchQueryOptions,
    ): Promise<ContentScriptCosmeticData> {
        const data = CosmeticApi.getContentScriptData(frameUrl, tabId, frameId, options);

        if (!data.areHitsStatsCollected) {
            return data;
        }

        const tabContext = tabsApi.getTabContext(tabId);
        if (!tabContext?.info.url) {
            data.areNativeHitsStatsCollected = false;
            return data;
        }

        const frameContext = tabsApi.getFrameContext(tabId, frameId);

        // The frame context is only an injection cache key. Old subframes no
        // longer have one, so match from the frame URL and tab context.
        if (frameContext && CosmeticApi.hasMarkedCssInjected(frameContext)) {
            data.areNativeHitsStatsCollected = true;
            CosmeticApi.setNativeHitsMarkersApplied(
                frameContext,
                frameContext.preparedCosmeticResult,
                true,
            );
            return data;
        }

        const cosmeticResult = engineApi.matchCosmetic(
            createFrameMatchQuery(frameUrl, frameId, tabContext, options),
        );
        const cssText = CosmeticApi.getCssText(cosmeticResult, {
            areHitsStatsCollected: true,
            isNativeHasSupported: true,
        });

        if (!cssText) {
            // There is no native CSS to inject, so no native hit can be lost.
            data.areNativeHitsStatsCollected = true;
            if (frameContext) {
                CosmeticApi.setNativeHitsMarkersApplied(
                    frameContext,
                    frameContext.preparedCosmeticResult,
                    true,
                );
            }
            return data;
        }

        try {
            await CosmeticApi.injectMarkedCssWithRetries(
                tabId,
                frameId,
                cssText,
                frameContext,
            );
            data.areNativeHitsStatsCollected = true;
            if (frameContext) {
                CosmeticApi.setNativeHitsMarkersApplied(
                    frameContext,
                    frameContext.preparedCosmeticResult,
                    true,
                );
                CosmeticApi.setMarkedCssInjected(frameContext);
            }
        } catch (e) {
            // Marked ExtendedCss rules are still applied by the content
            // script, but native hits cannot be counted without this CSS.
            data.areNativeHitsStatsCollected = false;
            if (frameContext) {
                CosmeticApi.setNativeHitsMarkersApplied(
                    frameContext,
                    frameContext.preparedCosmeticResult,
                    false,
                );
            }
            logger.info(`[tsweb.CosmeticApi.reapplyMarkedCosmeticData]: error occurred during injection into tabId ${tabId} and frameId ${frameId} `, e);
        }

        return data;
    }

    /**
     * Injects JS to specified tab and frame.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param scriptTexts Script texts to inject.
     *
     * @returns A promise that resolves when the JS is injected.
     */
    private static async applyJsFuncs(
        tabId: number,
        frameId: number,
        scriptTexts: string[] = [],
    ): Promise<void> {
        if (scriptTexts.length === 0) {
            return;
        }

        const tasks = scriptTexts.map(async (scriptText): Promise<void> => {
            /**
             * This is STEP 4.1: Selecting only local script functions which were pre-built into the extension.
             *
             * The whole process is explained below.
             *
             * To fully comply with Chrome Web Store policies regarding remote code execution,
             * we implement a strict security-focused approach for Scriptlet and JavaScript rules execution.
             *
             * 1. Default - regular users that did not grant User scripts API permission explicitly:
             *    - We collect and pre-build script rules from the filters and statically bundle
             *      them into the extension - STEP 1. See 'updateLocalResourcesForMv3' in our build tools.
             *      IMPORTANT: all scripts and their arguments are local and bundled within the extension.
             *    - These pre-verified local scripts are passed to the engine - STEP 2.
             *    - At runtime before the execution, we check if each script rule is included
             *      in our local scripts list (STEP 3).
             *    - Only pre-verified local scripts are executed via chrome.scripting API (STEP 4.1 and 4.2).
             *      All other scripts are discarded.
             *    - Custom filters are NOT allowed for regular users to prevent any possibility
             *      of remote code execution, regardless of rule interpretation.
             *
             * 2. For advanced users that explicitly granted User scripts API permission -
             *    via enabling the Developer mode or Allow user scripts in the extension details:
             *    - Custom filters are allowed and may contain Scriptlet and JS rules
             *      that can be executed using the browser's built-in userScripts API (STEP 4.3),
             *      which provides a secure sandbox.
             *    - This execution bypasses the local script verification process but remains
             *      isolated and secure through Chrome's native sandboxing.
             *    - This mode requires explicit user activation and is intended for advanced users only.
             *
             * IMPORTANT:
             * Custom filters are ONLY supported when User scripts API permission is explicitly enabled.
             * This strict policy prevents Chrome Web Store rejection due to potential remote script execution.
             * When custom filters are allowed, they may contain:
             * 1. Network rules – converted to DNR rules and applied via dynamic rules.
             * 2. Cosmetic rules – interpreted directly in the extension code.
             * 3. Scriptlet and JS rules – executed via the browser's userScripts API (userScripts.execute)
             *    with Chrome's native sandboxing providing security isolation.
             *
             * For regular users without User scripts API permission (default case):
             * - Only pre-bundled filters with statically verified scripts are supported.
             * - Downloading custom filters or any rules from remote sources is blocked entirely
             *   to ensure compliance with the store policies.
             *
             * This implementation ensures perfect compliance with Chrome Web Store policies
             * by preventing any possibility of remote code execution for regular users.
             *
             * It is possible to follow all places using this logic by searching JS_RULES_EXECUTION.
             */
            /**
             * Here we check if the script text is local to guarantee that we do not execute remote code.
             */
            const isLocalScript = localScriptRulesService.isLocalScript(scriptText);
            if (!isLocalScript) {
                return;
            }

            /**
             * Here we get the function associated with the script text.
             */
            const localScriptFunction = localScriptRulesService.getLocalScriptFunction(scriptText);
            if (!localScriptFunction) {
                return;
            }

            try {
                await ScriptingApi.executeScriptFunc({
                    tabId,
                    frameId,
                    scriptFunction: localScriptFunction,
                });
            } catch (e) {
                logger.info(`[tsweb.CosmeticApi.applyJsFuncs]: error occurred during injection into tabId ${tabId} and frameId ${frameId}: `, e);
            }
        });

        // allSettled is used to ensure that all scripts will injected
        // even if some of them fail.
        await Promise.allSettled(tasks);
    }

    /**
     * Injects js to specified tab and frame.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param scriptletDataList List of scriptlet data to inject.
     * @param frameContextUrl Frame context url.
     */
    private static async applyScriptlets(
        tabId: number,
        frameId: number,
        scriptletDataList: ScriptletData[],
        frameContextUrl: string,
    ): Promise<void> {
        if (scriptletDataList.length === 0) {
            return;
        }

        // allSettled is used to ensure that all scriptlets will injected
        // even if some of them fail.
        await Promise.allSettled(scriptletDataList.map(async (scriptletData) => {
            try {
                await ScriptingApi.executeScriptlet({
                    tabId,
                    frameId,
                    scriptletData,
                    domainName: getDomain(frameContextUrl),
                });
            } catch (e) {
                logger.info(`[tsweb.CosmeticApi.applyScriptlets]: error occurred during injection to tabId ${tabId} and frameId ${frameId}: ${e}`);
            }
        }));
    }

    /**
     * Checks if cosmetics should be applied —
     * background page or extension pages do not need cosmetics applied.
     *
     * @param tabId Tab id.
     * @param frameUrl Frame url.
     *
     * @returns True if cosmetics should be applied, false otherwise.
     */
    public static shouldApplyCosmetics(tabId: number, frameUrl: string): boolean {
        // no need to apply cosmetic rules on background or extension pages
        if (tabId === BACKGROUND_TAB_ID || isExtensionUrl(frameUrl)) {
            return false;
        }

        return true;
    }

    /**
     * Injects marked CSS with a bounded retry policy.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param cssText Marked CSS text.
     * @param frameContext Frame context that was matched for {@link cssText}.
     * @param tries Number of tries already made.
     *
     * @returns Promise that resolves when the CSS is injected.
     */
    private static async injectMarkedCssWithRetries(
        tabId: number,
        frameId: number,
        cssText: string,
        frameContext: object | undefined,
        tries = 0,
    ): Promise<void> {
        try {
            await ScriptingApi.insertCSS({ cssText, tabId, frameId });
        } catch (e) {
            if (tries >= CosmeticApi.INJECTION_MAX_TRIES) {
                throw e;
            }

            await new Promise<void>((resolve) => {
                setTimeout(resolve, CosmeticApi.INJECTION_RETRY_TIMEOUT_MS);
            });

            if (tabsApi.getFrameContext(tabId, frameId) !== frameContext) {
                // The frame navigated while waiting. Do not inject the old
                // document's CSS into the new document.
                throw e;
            }

            await CosmeticApi.injectMarkedCssWithRetries(
                tabId,
                frameId,
                cssText,
                frameContext,
                tries + 1,
            );
        }
    }

    /**
     * Injects prepared CSS.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param frameContext Frame context that was matched for {@link cssText}.
     * @param preparedCosmeticResult Prepared cosmetic result.
     * @param cssText CSS text to inject.
     */
    private static async injectPreparedCss(
        tabId: number,
        frameId: number,
        frameContext: MarkedCssFrameContext,
        preparedCosmeticResult: PreparedCosmeticResultMV3,
        cssText: string,
    ): Promise<void> {
        try {
            await ScriptingApi.insertCSS({
                cssText,
                tabId,
                frameId,
            });
            CosmeticApi.setNativeHitsMarkersApplied(
                frameContext,
                preparedCosmeticResult,
                preparedCosmeticResult.areHitsStatsCollected,
            );
            if (preparedCosmeticResult.areHitsStatsCollected) {
                CosmeticApi.setMarkedCssInjected(frameContext);
            }
        } catch (e) {
            CosmeticApi.setNativeHitsMarkersApplied(frameContext, preparedCosmeticResult, false);
            logger.info(`[tsweb.CosmeticApi.injectPreparedCss]: error occurred during injection into tabId ${tabId} and frameId ${frameId} `, e);
        }
    }

    /**
     * Injects css to specified tab id and frame id.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param cssText CSS text to inject.
     *
     * @returns A promise that resolves when the CSS is injected.
     */
    private static applyCss(
        tabId: number,
        frameId: number,
        cssText: string | undefined,
    ): Promise<void> {
        const frameContext = tabsApi.getFrameContext(tabId, frameId);
        const preparedCosmeticResult = frameContext?.preparedCosmeticResult;

        if (!frameContext || !preparedCosmeticResult) {
            return Promise.resolve();
        }

        return CosmeticApiCommon.applyCssWithCache({
            frameContext,
            preparedCosmeticResult,
            cssText,
            inject: () => CosmeticApi.injectPreparedCss(
                tabId,
                frameId,
                frameContext,
                preparedCosmeticResult,
                cssText as string,
            ),
        });
    }

    /**
     * Filters script rules for logging.
     *
     * @param params Data for JS rule logging.
     *
     * @returns Script rules which expected to be applied and logged.
     */
    private static filterScriptRulesForLog(params: LogJsRulesParamsMv3): CosmeticRule[] {
        const { preparedCosmeticResult: { localRules, remoteRules } } = params;

        // If User scripts API is enabled, we apply all script rules
        if (UserScriptsApi.isEnabled) {
            return localRules.rawRules.concat(remoteRules.rawRules);
        }

        // Otherwise, we apply only local script rules which were pre-built into
        // the extension.
        return localRules.rawRules.filter((rule): boolean => {
            const ruleFromBuiltInFilter = engineApi.isLocalFilter(rule.getFilterListId());
            const ruleFromUserRules = engineApi.isUserRulesFilter(rule.getFilterListId());

            // Double-check that the rule was correctly marked as local.
            if (!ruleFromBuiltInFilter && !ruleFromUserRules) {
                return false;
            }

            // All rules from built-in filter are allowed.
            if (ruleFromBuiltInFilter) {
                return true;
            }

            // But local rules from user rules filter are allowed only
            // if they are exists in built in filters.
            const scriptText = rule.getScript();
            if (!scriptText) {
                return false;
            }

            const isLocalScript = localScriptRulesService.isLocalScript(scriptText);
            if (!isLocalScript) {
                return false;
            }

            return true;
        });
    }

    /**
     * Logs JS rules applied to specific frame.
     *
     * We need a separate function for logging because script rules can be logged
     * before injection to avoid duplicate logs while the JS rule is being applied.
     *
     * See {@link WebRequestApi.onBeforeRequest} for details.
     *
     * TODO: Since injection and logging are happened in different places,
     * we do not track was injection successful or not - we log all rules which
     * expected to be applied. We should track injection result.
     *
     * @param params Data for JS rule logging.
     */
    public static logScriptRules(params: LogJsRulesParamsMv3): void {
        const scriptRules = CosmeticApi.filterScriptRulesForLog(params);

        super.logScriptRules(params, scriptRules, engineApi);
    }

    /**
     * Applies cosmetic rules to the specified tab and frame.
     *
     * @param params Parameters of the call, see {@link ApplyCosmeticRulesParams}.
     *
     * @returns A promise that resolves when the cosmetic rules are applied.
     */
    public static async applyCosmeticRules(
        params: ApplyCosmeticRulesParams,
    ): Promise<PromiseSettledResult<void>[]> {
        const {
            tabId,
            frameId,
            shouldApplyCss,
            preExistingDocument = false,
        } = params;

        const frameContext = tabsApi.getFrameContext(tabId, frameId);

        if (!frameContext || !frameContext.preparedCosmeticResult) {
            logger.debug(`[tsweb.CosmeticApi.applyCosmeticRules]: no prepared cosmetic result for tabId ${tabId} and frameId ${frameId}`);
            return [];
        }

        const tasks: Promise<void>[] = [];

        // Skip dynamic injection of the rules covered by preregistered
        // content scripts — injecting them again would cause
        // double execution. Rules missing from the covered set (degraded at
        // sync time, or added to the registration after a pre-existing page
        // loaded) still go through the dynamic path. `remoteRules` below
        // doesn't need this guard: it only ever contains custom/user filter
        // rules, which preregistered scripts (local filters only) never cover.
        const coveredRules = getCoveredRules(tabId, frameContext, getFrameContext, preExistingDocument);

        const { localRules } = frameContext.preparedCosmeticResult;

        if (!coveredRules?.size) {
            tasks.push(
                CosmeticApi.applyLocalCosmeticRules(
                    tabId,
                    frameId,
                    localRules,
                    frameContext.url,
                ),
            );
        } else {
            const uncoveredRules = await filterUncoveredRules(
                localRules.rawRules,
                coveredRules,
                frameContext.url,
            );

            if (uncoveredRules.length > 0) {
                const rulesToApply = uncoveredRules.length === localRules.rawRules.length
                    ? localRules
                    : {
                        ...CosmeticApi.getScriptsAndScriptletsData(uncoveredRules),
                        rawRules: uncoveredRules,
                    };

                tasks.push(
                    CosmeticApi.applyLocalCosmeticRules(
                        tabId,
                        frameId,
                        rulesToApply,
                        frameContext.url,
                    ),
                );
            }
        }

        tasks.push(
            CosmeticApi.applyRemoteCosmeticRules(
                tabId,
                frameId,
                frameContext.preparedCosmeticResult.remoteRules,
            ),
        );

        if (shouldApplyCss) {
            tasks.push(
                CosmeticApi.applyCss(tabId, frameId, frameContext.preparedCosmeticResult.cssText),
            );
        }

        return Promise.allSettled(tasks);
    }

    /**
     * Applies local cosmetic rules to the specified tab and frame via using
     * Scripting API.
     * It is safe since local rules are pre-built into the extension
     * and do not contain any remote code.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param localRules Local rules to apply.
     * @param frameContextUrl Frame context url.
     *
     * @returns A promise that resolves when the local rules are applied.
     */
    private static async applyLocalCosmeticRules(
        tabId: number,
        frameId: number,
        localRules: PreparedCosmeticResultMV3['localRules'],
        frameContextUrl: string,
    ): Promise<void> {
        const { scriptTexts, scriptletDataList } = localRules;

        await CosmeticApi.applyJsFuncs(tabId, frameId, scriptTexts);
        await CosmeticApi.applyScriptlets(tabId, frameId, scriptletDataList, frameContextUrl);
    }

    /**
     * Injects JS functions and scriptlets to specified tab and frame via using
     * UserScripts API.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param remoteRules JS rules from remote filters, e.g. custom filters or
     * user rules.
     *
     * @returns A promise that resolves when the remote rules are applied.
     */
    private static async applyRemoteCosmeticRules(
        tabId: number,
        frameId: number,
        remoteRules: PreparedCosmeticResultMV3['remoteRules'],
    ): Promise<void> {
        // If User scripts API is not enabled, we can not apply remote cosmetic
        // rules due to Chrome Web Store policies.
        if (!UserScriptsApi.isEnabled) {
            return;
        }

        const { scriptText } = remoteRules;

        if (!scriptText) {
            return;
        }

        try {
            await UserScriptsApi.executeScripts({
                tabId,
                frameId,
                scriptText,
            });
        } catch (e) {
            logger.info('[tsweb.CosmeticApi.applyRemoteCosmeticRules]: error occurred during injection: ', e);
        }
    }
}

const cosmeticApi = new CosmeticApi();

export { cosmeticApi };
