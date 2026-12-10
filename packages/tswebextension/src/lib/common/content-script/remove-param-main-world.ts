/**
 * @file
 * Self-contained function that patches `history.pushState` and
 * `history.replaceState` in the **main world** to support `$removeparam`
 * rules applied via the History API.
 *
 * Descriptors are passed directly as a function argument from the background
 * (MV3 via `chrome.scripting.executeScript({ args })`, MV2 via JSON embed
 * in the serialized function body).
 *
 * The function is re-applicable: every call replaces the descriptor list in the
 * state object shared by all applications on the page when the new list
 * differs, so a wrapper the page captured before the re-application reads the
 * new list. The update does not depend on the page URL: the background records
 * the list it sent, and keeping an older list here would make a later update
 * with the same list look applied when the page never received it. Only the
 * full initial pass below checks the matched URL, so a list matched for
 * another route cannot clean the current URL. Re-application unwraps the
 * previous History API wrappers before patching, so repeated MV2 injections
 * never nest wrappers.
 *
 * This function has **no module imports** so that it can be serialized via
 * `.toString()` for inline `<script>` injection in MV2.
 */

import { type RemoveParamDescriptor } from '../utils/remove-param-rules';

/**
 * Patches `history.pushState` and `history.replaceState` so that every
 * History API navigation has `$removeparam` rules applied locally using
 * pre-loaded rule descriptors.
 *
 * The patched methods work as follows:
 * 1. Capture `document.baseURI` before calling the original method, so a
 * path-relative URL is resolved against the pre-navigation base.
 * 2. Call the original method immediately (SPA behaviour is preserved).
 * 3. If the URL contains query parameters, apply the path-independent
 * descriptors synchronously. A path-scoped descriptor is left to the
 * background re-match, because the page cannot prove that its pattern matches
 * the destination path.
 * 4. If the URL changed, call `replaceState` to update the address bar.
 *
 * The background passes the URL it matched the descriptors for. The page
 * applies a descriptor list to a URL only while it is still at that URL: the
 * initial pass and the MV3 updater skip a stale list, so it cannot clean a URL
 * that its rules were not matched for. An MV2 re-application writes the new
 * list into the shared state even when the page left the matched URL, because
 * the background records the list it sent; a later update with the same list
 * is then a no-op. The wrapper applies only path-independent descriptors
 * synchronously, and those match the whole host, so the updated list is safe
 * for the next route. The comparison includes the fragment, because a rule
 * pattern can match it. The background re-matches a fragment-only change on
 * `onReferenceFragmentUpdated` and sends a new list for that URL.
 *
 * **Important**: every constant and helper referenced inside the function
 * body is declared as a local variable so that
 * `Function.prototype.toString()` produces a self-contained IIFE for MV2
 * injection.
 *
 * @param rawDescriptors Array of serialized rule descriptors to apply.
 * Passed directly from the background (MV3 via `args`, MV2 via JSON embed).
 * @param nonce Optional random token used as the window property name for
 * the updater function. MV3 passes it together with `secret`. MV2 passes
 * `undefined` for both and injects the complete patch with the descriptor
 * list only, so no token or callable updater ever reaches the page DOM.
 * @param secret Optional secret token that must be passed to the updater on
 * every call. In MV3 it stops page scripts that find the updater from
 * tampering with the descriptor list. MV2 passes `undefined`.
 * @param matchedUrl URL the background matched the descriptors for. The
 * initial pass is skipped when the page is no longer at this URL.
 *
 * @throws {Error} When only one of `nonce` or `secret` is provided.
 */
export function patchHistoryForRemoveParam(
    rawDescriptors: RemoveParamDescriptor[],
    nonce: string | undefined,
    secret: string | undefined,
    matchedUrl: string,
): void {
    if ((nonce === undefined) !== (secret === undefined)) {
        throw new Error('patchHistoryForRemoveParam: nonce and secret must be provided together');
    }

    const usesTokenUpdater = nonce !== undefined && secret !== undefined;

    /**
     * Non-enumerable property key that stores the true original History
     * method on a patched wrapper. The marker is declared inside the function
     * body so the serialized function stays self-contained for MV2 injection.
     *
     * The marker is installed only for token-free MV2 re-application. MV3 uses
     * the authenticated updater instead and keeps its original wrapper
     * behavior. In MV2 the marker is readable by page scripts, so page code can
     * call the native method directly and bypass `$removeparam` for that call.
     * This residual bypass is accepted for the token-free design: re-application
     * must recover the native method, and a same-origin page can already reach
     * an unpatched History method in a clean realm.
     */
    const originalMethodKey = '__tswebextensionOriginalHistoryMethod__';
    /**
     * Property key of the descriptor state shared by every MV2 application of
     * this patch on the page. A re-application writes the new list into the
     * existing object instead of replacing it, so a wrapper the page captured
     * earlier reads the new descriptor list. The write does not depend on the
     * page URL; only the full initial pass skips a stale list. MV3 keeps the
     * state in this closure, because it updates through the authenticated
     * updater and never re-applies the whole function.
     *
     * The state object is readable and writable by page scripts. Tampering
     * only bypasses removal until the background re-injects the patch, the
     * same residual as the readable original-method marker.
     */
    const stateKey = '__tswebextensionRemoveParamState__';
    /**
     * Parsed descriptor used internally.
     */
    interface Descriptor {
        valueRegExp: RegExp | null;
        isAllowlist: boolean;
        isNegated: boolean;
        isPathIndependent: boolean;
    }

    /**
     * Escapes characters with special meaning inside a regular expression.
     *
     * @param str The string to escape.
     *
     * @returns The escaped string.
     */
    function escapeRegex(str: string): string {
        return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    /**
     * Parses a modifier value string into a RegExp, following the same logic
     * as `RemoveParamModifier` -> `SimpleRegex.patternFromString` in
     * `@adguard/tsurlfilter`.
     *
     * Throws when `new RegExp()` rejects the pattern or the flags. The
     * descriptor parser catches the error per descriptor, so one invalid value
     * cannot disable the patch or the other descriptors.
     *
     * @param value The modifier value.
     *
     * @returns Object with the compiled regex (or null for bare removeparam)
     * and whether the match is negated.
     */
    function parseValue(value: string): { regex: RegExp | null; isNegated: boolean } {
        if (!value) {
            return { regex: null, isNegated: false };
        }

        let rawValue = value;
        let isNegated = false;

        if (value.startsWith('~')) {
            rawValue = value.substring(1);
            isNegated = true;
        }

        if (rawValue.startsWith('/')) {
            // Regex literal: /pattern/flags. Mirrors
            // `RemoveParamModifier` -> `SimpleRegex.patternFromString`:
            // split on every unescaped slash, use the first part as the
            // pattern and the second part as the flags. A regexp literal
            // with more delimiters keeps only the flags between the first
            // and second delimiters, as the engine does. `SimpleRegex`
            // `.fromLiteral` is a different parser and is not used for
            // `$removeparam`.
            //
            // This is a local copy because MV2 serializes this function via
            // `Function.prototype.toString()`, so it must not reference
            // module-level helpers.
            const body = rawValue.substring(1);
            const parts: string[] = [];
            let part = '';

            for (let i = 0; i < body.length; i += 1) {
                const char = body.charAt(i);
                if (char === '/' && (i === 0 || body.charAt(i - 1) !== '\\')) {
                    parts.push(part);
                    part = '';
                    continue;
                }
                part += char;
            }
            parts.push(part);

            // Unescape `\/` in the pattern body, like the engine does.
            const pattern = parts[0].replace(/\\\//g, '/');
            let flags = parts[1] || '';
            if (flags.indexOf('g') < 0) {
                flags += 'g';
            }

            return { regex: new RegExp(pattern, flags), isNegated };
        }

        return {
            regex: new RegExp(`^${escapeRegex(rawValue)}=[^&#]*$`),
            isNegated,
        };
    }

    /**
     * Parses serialized descriptors and skips every invalid one.
     *
     * @param rawDescs Serialized descriptors from the background.
     *
     * @returns Parsed descriptors that compiled successfully.
     */
    function parseDescriptors(rawDescs: RemoveParamDescriptor[]): Descriptor[] {
        const parsed: Descriptor[] = [];
        for (const rawDesc of rawDescs) {
            try {
                const { regex, isNegated } = parseValue(rawDesc.value);
                parsed.push({
                    valueRegExp: regex,
                    isAllowlist: rawDesc.isAllowlist,
                    isNegated,
                    isPathIndependent: rawDesc.isPathIndependent,
                });
            } catch {
                // Skip the descriptor: one invalid value must not disable
                // the remaining descriptors.
            }
        }
        return parsed;
    }

    /**
     * Compares two parsed descriptor lists.
     *
     * Only the fields that affect URL cleaning are compared. The regexp
     * `lastIndex` is ignored, because `cleanUrlParams()` resets it before
     * every use.
     *
     * @param current Current list, or null when the list was cleared.
     * @param next New parsed list.
     *
     * @returns True when both lists hold the same descriptors in the same
     * order.
     */
    function areDescriptorsEqual(current: Descriptor[] | null, next: Descriptor[]): boolean {
        if (!current || current.length !== next.length) {
            return false;
        }

        return next.every((descriptor, index) => {
            const existing = current[index];
            return existing.isAllowlist === descriptor.isAllowlist
                && existing.isNegated === descriptor.isNegated
                && existing.isPathIndependent === descriptor.isPathIndependent
                && existing.valueRegExp?.source === descriptor.valueRegExp?.source
                && existing.valueRegExp?.flags === descriptor.valueRegExp?.flags;
        });
    }

    /**
     * Checks that the page is still at the URL the background matched a
     * descriptor list for.
     *
     * The fragment is part of the comparison: a rule pattern can match the
     * fragment (`||example.com/start?x=1#search$removeparam=source`), so a
     * list matched for one fragment must not clean another one. The background
     * re-matches a fragment-only change on `onReferenceFragmentUpdated` and
     * sends the list for the new URL.
     *
     * @param url URL the background matched the descriptors for.
     *
     * @returns True if the page is still at that URL, fragment included.
     */
    function isMatchedUrlCurrent(url: string): boolean {
        return window.location.href === url;
    }

    /**
     * Descriptor state shared by every MV2 application of this patch on the
     * page. Wrappers installed by an earlier application keep a reference to
     * the same object, so they read the current list after a re-application.
     */
    interface PatchState {
        descriptors: Descriptor[] | null;
    }

    const parsedDescriptors = parseDescriptors(rawDescriptors);
    let sharedState: PatchState = { descriptors: parsedDescriptors };

    // MV3 keeps the state in this closure and updates it through the
    // authenticated updater. Only the re-applicable MV2 patch needs the state
    // to survive in the page window.
    if (!usesTokenUpdater) {
        try {
            // Read the property without invoking a page-defined getter.
            const existingState = Object.getOwnPropertyDescriptor(window, stateKey)?.value;
            if (existingState && typeof existingState === 'object' && 'descriptors' in existingState) {
                sharedState = existingState as PatchState;
                // The page can navigate before a re-application arrives. The
                // list must still replace the shared one when it differs: the
                // background records the list it sent, and a later route that
                // resolves to the same list would otherwise keep the older
                // list here. The full initial pass below checks `matchedUrl`,
                // and the wrappers apply only path-independent descriptors,
                // which match the whole host, so the list matched for another
                // route is safe for the synchronous pass.
                if (!areDescriptorsEqual(sharedState.descriptors, parsedDescriptors)) {
                    sharedState.descriptors = parsedDescriptors;
                }
            } else {
                Object.defineProperty(window, stateKey, {
                    value: sharedState,
                    configurable: false,
                    enumerable: false,
                    writable: false,
                });
            }
        } catch {
            // Keep the local state: the patch still applies, but a wrapper
            // captured before this application keeps reading the previous
            // object.
            sharedState = { descriptors: parsedDescriptors };
        }
    }

    /**
     * Replaces the shared descriptor list without letting a page-frozen state
     * object break the page's history calls.
     *
     * @param next The new descriptor list.
     */
    function setDescriptors(next: Descriptor[] | null): void {
        try {
            sharedState.descriptors = next;
        } catch {
            // A frozen shared state keeps its previous list.
        }
    }

    const proto = History.prototype;
    const pushStateDesc = Object.getOwnPropertyDescriptor(proto, 'pushState');
    const replaceStateDesc = Object.getOwnPropertyDescriptor(proto, 'replaceState');

    if (!pushStateDesc?.value || !replaceStateDesc?.value) {
        return;
    }

    /**
     * Returns the true original History method behind a wrapper produced by
     * this function. Repeated MV2 injections must unwrap the previous wrapper
     * instead of nesting a new wrapper around it.
     *
     * @param method The current History method.
     *
     * @returns The stored original method, or `method` if it is not a wrapper.
     */
    function getOriginalMethod(
        method: typeof window.history.pushState,
    ): typeof window.history.pushState {
        try {
            const storedOriginal = Object.getOwnPropertyDescriptor(
                method,
                originalMethodKey,
            )?.value;
            return typeof storedOriginal === 'function'
                ? storedOriginal as typeof window.history.pushState
                : method;
        } catch {
            // A page-defined proxy or a throwing trap must not abort the patch.
            return method;
        }
    }

    const originalPushState: typeof window.history.pushState = getOriginalMethod(pushStateDesc.value);
    const originalReplaceState: typeof window.history.replaceState = getOriginalMethod(
        replaceStateDesc.value,
    );

    /**
     * Removes query parameters from a URL using a regex.
     *
     * @param url The URL to process.
     * @param regExp The regex to match parameters against.
     * @param invert If true, keep only matching parameters.
     *
     * @returns The URL with parameters removed.
     */
    function cleanUrlParams(url: string, regExp: RegExp, invert: boolean): string {
        const qIndex = url.indexOf('?');
        if (qIndex === -1) {
            return url;
        }

        /**
         * Tests a string against the regexp without depending on the previous
         * match. The `g` and `y` flags make `test()` start at `lastIndex` and
         * update it: a match moves it forward, a miss resets it to 0.
         * Resetting it before every call keeps matching stateless while
         * preserving the rule's flags and, therefore, the same matching
         * semantics as the tsurlfilter engine.
         *
         * @param str The string to test.
         *
         * @returns True if the regexp matches the string.
         */
        const matches = (str: string): boolean => {
            regExp.lastIndex = 0;
            return regExp.test(str);
        };

        let hashPart = '';
        const hashIndex = url.indexOf('#');
        let urlWithoutHash = url;
        if (hashIndex >= 0) {
            hashPart = url.slice(hashIndex);
            urlWithoutHash = url.slice(0, hashIndex);
        }

        const pathPart = urlWithoutHash.slice(0, qIndex);
        const queryPart = urlWithoutHash.slice(qIndex + 1);

        let modifiedQuery: string;
        if (invert) {
            modifiedQuery = queryPart
                .split('&')
                .filter((x) => {
                    if (!x) {
                        return false;
                    }
                    const match = matches(x);
                    if (match) {
                        return true;
                    }
                    try {
                        const decoded = decodeURIComponent(x);
                        return matches(decoded);
                    } catch {
                        return false;
                    }
                })
                .join('&');
        } else {
            modifiedQuery = queryPart
                .split('&')
                .filter((x) => {
                    const test = x.includes('=') ? x : `${x}=`;
                    if (matches(test)) {
                        return false;
                    }
                    try {
                        const decoded = decodeURIComponent(test);
                        return !matches(decoded);
                    } catch {
                        return true;
                    }
                })
                .join('&');
        }

        if (modifiedQuery === queryPart) {
            return url;
        }

        // Normalize: drop empty entries and nameless ones (`=2`);
        // value-less entries (`noval`, `a=`) are not dropped here.
        modifiedQuery = modifiedQuery
            .split('&')
            .filter((x) => x && !x.startsWith('='))
            .join('&');

        let result = pathPart;
        if (modifiedQuery) {
            result += `?${modifiedQuery}`;
        }
        return result + hashPart;
    }

    /**
     * Applies loaded descriptors to a URL.
     *
     * @param url The URL to process.
     * @param pathIndependentOnly If true, apply only the descriptors whose
     * rule pattern matches the whole host. The other descriptors are left to
     * the background re-match.
     *
     * @returns The cleaned URL, or null if no changes were made.
     */
    function applyDescriptors(url: string, pathIndependentOnly: boolean): string | null {
        const currentDescriptors = sharedState.descriptors;
        if (!currentDescriptors || currentDescriptors.length === 0) {
            return null;
        }

        let purgedUrl = url;

        for (const desc of currentDescriptors) {
            if (pathIndependentOnly && !desc.isPathIndependent) {
                continue;
            }

            if (desc.isAllowlist) {
                // Allowlist rules are handled by MatchingResult in the
                // background: if an allowlist rule is present, the
                // corresponding blocking rule should have been filtered out.
                //
                // The page cannot evaluate allowlist rules. The background
                // filters the list against the document URL, but it does not
                // account for a destination-scoped allowlist rule, and a
                // document-wide allowlist rule does not yet clear the list.
                // A blocking rule can therefore clean a URL that an allowlist
                // rule covers. The background re-match corrects the descriptor
                // list for later navigations, but an already applied removal
                // cannot be reverted. We accept this limitation instead of
                // building a page-side rule-matching engine.
                continue;
            }

            if (desc.valueRegExp === null) {
                // Bare removeparam: remove all query parameters, preserve hash.
                // Split off the hash first: a `?` inside the fragment is not a
                // query delimiter, so searching the whole URL would cut the
                // fragment and append it a second time.
                const hashIdx = purgedUrl.indexOf('#');
                const hashSuffix = hashIdx >= 0 ? purgedUrl.substring(hashIdx) : '';
                const urlWithoutHash = hashIdx >= 0
                    ? purgedUrl.substring(0, hashIdx)
                    : purgedUrl;
                const queryIndex = urlWithoutHash.indexOf('?');

                if (queryIndex >= 0) {
                    purgedUrl = urlWithoutHash.substring(0, queryIndex) + hashSuffix;
                }
                continue;
            }

            purgedUrl = cleanUrlParams(purgedUrl, desc.valueRegExp, desc.isNegated);
        }

        if (purgedUrl === url) {
            return null;
        }

        return purgedUrl;
    }

    /**
     * Processes a URL: applies parameter removal and updates the address bar.
     *
     * @param state History state.
     * @param title Page title.
     * @param absoluteUrl Absolute URL to process.
     * @param pathIndependentOnly If true, apply only the path-independent
     * descriptors. Used by the synchronous pass of the patched History API
     * methods.
     */
    function processUrl(
        state: unknown,
        title: string,
        absoluteUrl: string,
        pathIndependentOnly: boolean,
    ): void {
        const cleanedUrl = applyDescriptors(absoluteUrl, pathIndependentOnly);
        if (cleanedUrl === null) {
            return;
        }

        if (window.location.href === absoluteUrl) {
            originalReplaceState.call(window.history, state, title, cleanedUrl);
        }
    }

    /**
     * Creates a patched version of a History API method that preserves the
     * native method's observable properties (`name`, `length`) to reduce
     * detectability. The `toString()` output is not spoofed and returns the
     * source of the wrapper.
     *
     * @param originalMethod The original `pushState` or `replaceState`.
     * @param methodName The name of the method being patched.
     * @param trackOriginal Whether to store the true original method on the
     * wrapper for token-free MV2 re-application. MV3 passes `false` to keep its
     * wrapper behavior unchanged.
     *
     * @returns A replacement function with the same signature.
     */
    function createPatchedMethod(
        originalMethod: typeof window.history.pushState,
        methodName: string,
        trackOriginal: boolean,
    ): typeof window.history.pushState {
        const patched = function patchedHistoryMethod(
            this: History,
            state: unknown,
            title: string,
            url?: string | URL | null,
        ): void {
            // Read the base URI before the native call: for a path-relative
            // URL the call moves `document.baseURI` to the new document URL,
            // so reading it after the call would resolve the URL twice. With
            // a `<base href>` element the base URI comes from that element,
            // which is still the base the browser uses for resolution.
            const { baseURI } = document;

            // Always call the original method first to preserve SPA behaviour.
            originalMethod.call(this, state, title, url);

            if (!url) {
                return;
            }

            const absoluteUrl = new URL(url.toString(), baseURI).href;

            // Skip non-HTTP URLs and URLs without query parameters.
            if (!absoluteUrl.startsWith('http') || !absoluteUrl.includes('?')) {
                return;
            }

            // Apply only the path-independent descriptors here. The background
            // re-matches the destination URL on `onHistoryStateUpdated` and
            // sends the correct full list through the updater.
            processUrl(state, title, absoluteUrl, true);
        };

        // Match the native method's observable properties.
        Object.defineProperty(patched, 'name', { value: methodName, configurable: true });
        Object.defineProperty(patched, 'length', {
            value: originalMethod.length,
            configurable: true,
        });

        // Keep the true original method on the wrapper so a later MV2
        // application can unwrap it instead of nesting another wrapper. MV3
        // does not install the marker because it updates through the
        // authenticated updater.
        if (trackOriginal) {
            Object.defineProperty(patched, originalMethodKey, {
                value: originalMethod,
                configurable: false,
                enumerable: false,
                writable: false,
            });
        }

        return patched;
    }

    // Patch immediately so we capture all navigations
    Object.defineProperty(proto, 'pushState', {
        ...pushStateDesc,
        value: createPatchedMethod(originalPushState, 'pushState', !usesTokenUpdater),
    });

    Object.defineProperty(proto, 'replaceState', {
        ...replaceStateDesc,
        value: createPatchedMethod(originalReplaceState, 'replaceState', !usesTokenUpdater),
    });

    // Apply the descriptors only when the page is still at the URL the
    // background matched them for. The injection is asynchronous: the page
    // may have navigated to another route in the meantime, and the descriptor
    // list for the current route arrives on its own.
    if (isMatchedUrlCurrent(matchedUrl)) {
        processUrl(window.history.state, document.title, window.location.href, false);
    }

    // MV3 passes a nonce and a secret, so keep the token-protected updater
    // function on `window`. The background calls it directly via
    // `chrome.scripting.executeScript({ world: 'MAIN' })`, so no broadcasting
    // through `window.postMessage` or extension messaging is needed.
    //
    // MV2 passes neither token and re-injects the complete patch instead, so
    // the page never gets a callable updater or any token to authenticate with.
    if (usesTokenUpdater) {
        Object.defineProperty(window, nonce, {
            value: (
                token: string,
                rawDescs: RemoveParamDescriptor[],
                updateMatchedUrl: string,
            ) => {
                if (token !== secret) {
                    return;
                }

                // The background matched this list for `updateMatchedUrl`. When
                // the page moved to another URL before the update arrived, the
                // list is stale: do not overwrite the current descriptors or
                // clean a URL that they were not matched for. The update for the
                // newer URL arrives on its own, because the background re-matches
                // every same-document navigation, fragment changes included.
                if (!isMatchedUrlCurrent(updateMatchedUrl)) {
                    return;
                }

                if (!rawDescs || rawDescs.length === 0) {
                    setDescriptors(null);
                    return;
                }

                setDescriptors(parseDescriptors(rawDescs));

                // Apply newly loaded descriptors to the current URL immediately.
                // This handles the case where the page navigated (via pushState)
                // before descriptors were available — the SPA navigation that
                // triggered onHistoryStateUpdated may have already placed
                // tracking params in the address bar.
                const currentUrl = window.location.href;
                if (currentUrl.startsWith('http') && currentUrl.includes('?')) {
                    processUrl(window.history.state, '', currentUrl, false);
                }
            },
            configurable: false,
            enumerable: false,
            writable: false,
        });
    }
}
