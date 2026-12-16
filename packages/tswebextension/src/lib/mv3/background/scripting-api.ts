import { type Source } from '@adguard/scriptlets';
import { type ScriptletData } from '@adguard/tsurlfilter';

import { extCssInjectedApply, extCssInjectedDispose } from '../../common/extcss-apply-fn';
import { ExtCssGuardError } from '../../common/extcss-guard-error';
import { EXTCSS_PROTOCOL, type ExtCssApplyResult } from '../../common/extcss-protocol';

import { appContext } from './app-context';
import { type LocalScriptFunction } from './services/local-script-rules-service';

/**
 * Parameters for applying CSS rules.
 */
export type InsertCSSParams = {
    /**
     * The ID of the tab.
     */
    tabId: number;

    /**
     * The ID of the frame.
     */
    frameId: number;

    /**
     * The ID of the document the CSS was prepared for, when known.
     */
    documentId?: string;

    /**
     * The CSS text to be applied.
     */
    cssText: string;
};

type ExecuteTarget = {
    /**
     * The ID of the tab.
     */
    tabId: number;

    /**
     * The ID of the frame.
     */
    frameId: number;
};

/**
 * Target of an injection prepared for a specific document.
 */
type DocumentTarget = ExecuteTarget & {
    /**
     * The ID of the document the injected content was prepared for, when
     * known.
     */
    documentId?: string;
};

/**
 * Parameters for executing script function.
 */
export type ExecuteScriptFuncParams = DocumentTarget & {
    /**
     * The script function to be executed.
     */
    scriptFunction: LocalScriptFunction;

    /**
     * Optional arguments to pass to the script function.
     */
    args?: unknown[];

    /**
     * The execution world for the script. Defaults to `'MAIN'`.
     */
    world?: 'MAIN' | 'ISOLATED';
};

/**
 * Parameters for executing scriptlet.
 */
export type ExecuteScriptletParams = DocumentTarget & {
    /**
     * The scriptlet data to be executed.
     */
    scriptletData: ScriptletData;

    /**
     * The domain name of the frame.
     */
    domainName: string | null;
};

/**
 * Parameters for executing script function or scriptlet.
 */
export type ExecuteCombinedScriptParams = DocumentTarget & {
    /**
     * Combined script text to be injected.
     */
    scriptText: string;
};

/**
 * Target of an ExtendedCss injection.
 */
export type ExecuteExtCssTarget = DocumentTarget;

/**
 * Parameters for executing the ExtendedCss engine + rules.
 */
export type ExecuteExtCssParams = ExecuteExtCssTarget & {
    /**
     * ExtendedCss rule strings to apply.
     */
    cssRules: string[];

    /**
     * Whether to register the CSS-hits `beforeStyleApplied` callback in the
     * injected func.
     */
    collectStats: boolean;

    /**
     * Path to the prebuilt ExtendedCss script asset, relative to the extension
     * root. Injected into the frame before the rules.
     */
    scriptUrl: string;
};

/**
 * This class is wrapping around chrome.scripting API.
 */
export class ScriptingApi {
    /**
     * Injects CSS into a tab.
     *
     * @param params Parameters for applying CSS rules.
     * @param params.tabId Tab id.
     * @param params.frameId Frame id.
     * @param params.documentId Document the CSS was prepared for, when known.
     * @param params.cssText CSS text.
     *
     * @returns Promise that resolves when the CSS is injected.
     */
    public static async insertCSS({
        tabId,
        frameId,
        documentId,
        cssText,
    }: InsertCSSParams): Promise<void> {
        await chrome.scripting.insertCSS({
            css: cssText,
            origin: 'USER',
            target: ScriptingApi.buildInjectionTarget({ tabId, frameId, documentId }),
        });
    }

    /**
     * Executes a scriptlet within the scope of the page.
     *
     * @param params Parameters for executing the scriptlet.
     * @param params.tabId The ID of the tab.
     * @param params.frameId The ID of the frame.
     * @param params.documentId The ID of the document to inject into, when
     * known.
     * @param params.scriptletData The scriptlet data to be executed.
     * @param params.domainName The domain name of the frame. Used for debugging.
     *
     * @returns Promise that resolves when the script is executed.
     */
    public static async executeScriptlet({
        tabId,
        frameId,
        documentId,
        scriptletData,
        domainName,
    }: ExecuteScriptletParams): Promise<void> {
        const params: Source = {
            ...scriptletData.params,
            uniqueId: String(appContext.startTimeMs),
            verbose: appContext.configuration?.settings.debugScriptlets || false,
            domainName: domainName ?? undefined,
        };

        /**
         * This is STEP 4.2: Apply Scriptlet functions from pre-built filters — via chrome.scripting API.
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
        await chrome.scripting.executeScript({
            target: ScriptingApi.buildInjectionTarget({ tabId, frameId, documentId }),
            func: scriptletData.func,
            injectImmediately: true,
            world: 'MAIN',
            args: [params, scriptletData.params.args],
        });
    }

    /**
     * Executes a script within the scope of the page.
     *
     * @param params Parameters for executing the script.
     * @param params.tabId The ID of the tab.
     * @param params.frameId The ID of the frame.
     * @param params.documentId The ID of the document to inject into, when
     * known.
     * @param params.scriptFunction The script function to be executed.
     * @param params.args Optional arguments to pass to the script function.
     * @param params.world The execution world. Defaults to `'MAIN'`.
     *
     * @returns Promise that resolves with the injected script results.
     */
    public static async executeScriptFunc({
        tabId,
        frameId,
        documentId,
        scriptFunction,
        args,
        world = 'MAIN',
    }: ExecuteScriptFuncParams): Promise<chrome.scripting.InjectionResult[]> {
        /**
         * This is STEP 4.2: Apply JS functions from pre-built filters — via chrome.scripting API.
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
        return chrome.scripting.executeScript({
            target: ScriptingApi.buildInjectionTarget({ tabId, frameId, documentId }),
            func: scriptFunction,
            args: args ?? [],
            injectImmediately: true,
            world,
        });
    }

    /**
     * Injects the prebuilt ExtendedCss script asset and the matching rule
     * strings into the target frame and applies them. Runs in the ISOLATED
     * world (ExtendedCss only needs DOM access; `MutationObserver` in the
     * isolated world observes the same DOM, including page-JS mutations) and
     * injects immediately at `onCommitted` to minimize ad flash.
     *
     * The asset is a static, prebuilt file that installs the engine on the
     * document's ISOLATED world; the second call is the static
     * `extCssInjectedApply` function, which reads the engine back and applies
     * the rule strings. Both calls target the same frame, and both are bound
     * to the document when its id is known, so a navigation cannot split the
     * pair: the second call fails instead. When the id is not known, a
     * navigation between the calls loses the installed engine with the old
     * document, so the second call fails on the missing engine rather than
     * applying the rules to a different document.
     *
     * The `files` injection also satisfies the service-worker CSP, which
     * forbids runtime code assembly.
     *
     * @param params Parameters for executing ExtendedCss.
     *
     * @returns Promise that resolves when the engine and the rules are
     * injected.
     *
     * @throws {ExtCssGuardError} If the injected apply function reports an
     * engine guard failure. The caller reports it as a terminal failure: a
     * stale asset cannot be fixed by another attempt.
     * @throws {Error} If the injected apply function did not report the
     * success sentinel. Chromium resolves `executeScript` after an in-page
     * exception and reports `null` for it, so a missing result is a generic
     * apply failure, not a success.
     */
    public static async executeExtCss(params: ExecuteExtCssParams): Promise<void> {
        const {
            tabId,
            frameId,
            documentId,
            cssRules,
            collectStats,
            scriptUrl,
        } = params;

        /**
         * Using `files` here is safe: the url is a static file from the
         * extension's directory, i.e. pre-built and verified.
         */
        await chrome.scripting.executeScript({
            target: ScriptingApi.buildInjectionTarget({ tabId, frameId, documentId }),
            files: [scriptUrl],
            injectImmediately: true,
            world: 'ISOLATED',
        });

        const injectionResults = await chrome.scripting.executeScript({
            target: ScriptingApi.buildInjectionTarget({ tabId, frameId, documentId }),
            func: extCssInjectedApply,
            args: [cssRules, collectStats, EXTCSS_PROTOCOL],
            injectImmediately: true,
            world: 'ISOLATED',
        });

        // Chromium resolves executeScript when the injected function throws,
        // so the payload reports its outcome through the returned value: the
        // `true` sentinel for a completed apply, or an explicit guard failure
        // object. `null`, `undefined`, a missing array element and any other
        // value mean the in-page call did not finish, so they are a generic
        // apply failure instead of a success.
        const applyResult: unknown = injectionResults?.[0]?.result;

        if (applyResult === true) {
            return;
        }

        if (applyResult !== null
            && typeof applyResult === 'object'
            && 'error' in applyResult
        ) {
            throw new ExtCssGuardError(applyResult as ExtCssApplyResult);
        }

        throw new Error(`ExtendedCss apply did not report success in tabId ${tabId} and frameId ${frameId}`);
    }

    /**
     * Disposes the ExtendedCss instance previously retained in the target
     * document (if any) by injecting the self-contained
     * {@link extCssInjectedDispose} function.
     *
     * Called whenever the matched ExtendedCss rule set is empty. The disposal
     * is unconditional: the background cannot tell whether the document still
     * holds an instance (a BFCache restore or a prerender activation recreates
     * the frame context), so the injected function is a no-op without one.
     *
     * @param params Target parameters.
     * @param params.tabId The ID of the tab.
     * @param params.frameId The ID of the frame.
     * @param params.documentId The ID of the document the rules were prepared
     * for, when known.
     *
     * @returns Promise that resolves when the disposal is executed.
     *
     * @throws {Error} If the injected disposal function did not report the
     * success sentinel. An in-page disposal exception leaves the old styles
     * and observer active, and Chromium reports it as a `null` result, so a
     * missing sentinel must not pass as a completed disposal.
     */
    public static async disposeExtCss({
        tabId,
        frameId,
        documentId,
    }: ExecuteExtCssTarget): Promise<void> {
        const injectionResults = await chrome.scripting.executeScript({
            target: ScriptingApi.buildInjectionTarget({ tabId, frameId, documentId }),
            func: extCssInjectedDispose,
            args: [EXTCSS_PROTOCOL],
            injectImmediately: true,
            world: 'ISOLATED',
        });

        // The disposal uses the same success sentinel as the apply path: an
        // absent result means the in-page disposal threw.
        const disposeResult: unknown = injectionResults?.[0]?.result;

        if (disposeResult === true) {
            return;
        }

        throw new Error(`ExtendedCss disposal did not report success in tabId ${tabId} and frameId ${frameId}`);
    }

    /**
     * Builds the target for `chrome.scripting` and `chrome.userScripts`.
     *
     * The injected content is prepared for a specific document, while
     * `frameIds` resolves to whatever document the frame holds at execution
     * time: a navigation between queueing and executing the injection would
     * apply the previous document's content to the new one. When the document
     * id is known, the injection is therefore bound to it, and the API call
     * fails instead of injecting into a different document. Frames without a
     * document id fall back to the frame target.
     *
     * @param params Target parameters.
     * @param params.tabId The ID of the tab.
     * @param params.frameId The ID of the frame.
     * @param params.documentId The ID of the document, when known.
     *
     * @returns The injection target.
     */
    public static buildInjectionTarget({
        tabId,
        frameId,
        documentId,
    }: DocumentTarget): chrome.scripting.InjectionTarget {
        return documentId
            ? { tabId, documentIds: [documentId] }
            : { tabId, frameIds: [frameId] };
    }
}
