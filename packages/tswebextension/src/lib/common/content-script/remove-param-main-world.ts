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
 * This function has **no module imports** so that it can be serialized via
 * `.toString()` for inline `<script>` injection in MV2.
 */

import { type RemoveParamDescriptor } from '../utils/remove-param-rules';

/**
 * Result of installing the main-world `$removeparam` History API patch.
 */
export interface RemoveParamPatchResult {
    /**
     * Whether the patch installed. A failed install returns `false` instead
     * of this object.
     */
    installed: true;

    /**
     * Whether the patch applied the initial descriptor pass to the matched
     * URL. False when the page had already left that URL, because the patch
     * skips the pass then.
     */
    appliedInitial: boolean;
}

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
 * The background passes the URL it matched the descriptors for. The initial
 * call and the updater both apply the full descriptor list, but only while the
 * page is still at that URL. A navigation that happens before the injection or
 * the update arrives makes the list stale, and the page ignores it, so the
 * list cannot clean a URL that its rules were not matched for. The comparison
 * includes the fragment, because a rule pattern can match it. The background
 * re-matches a fragment-only change on `onReferenceFragmentUpdated` and sends
 * a new list for that URL.
 *
 * **Important**: every constant and helper referenced inside the function
 * body is declared as a local variable so that
 * `Function.prototype.toString()` produces a self-contained IIFE for MV2
 * injection.
 *
 * @param rawDescriptors Array of serialized rule descriptors to apply.
 * Passed directly from the background (MV3 via `args`, MV2 via JSON embed).
 * @param nonce Random token used as the window property name for the
 * updater function.
 * @param secret Secret token that must be passed to the updater on every
 * call. In MV3 it stops page scripts that find the updater from tampering
 * with the descriptor list. In MV2 the inline `<script>` element that
 * `executeInjection()` and `executeUpdate()` add to the page contains both
 * tokens, so a page script can read them and call the updater, for example
 * with an empty descriptor list.
 * @param matchedUrl URL the background matched the descriptors for. The
 * initial pass is skipped when the page is no longer at this URL.
 * @param readyMessageType Message type of the readiness signal that MV2 posts
 * to the isolated-world bridge. MV3 omits it and confirms installation with
 * the return value, so the signal never appears in a page main world. Passed
 * in because the serialized function cannot reference module-level constants.
 *
 * @returns A {@link RemoveParamPatchResult} when the patch is installed,
 * otherwise `false`. The result reports whether the initial pass ran.
 */
export function patchHistoryForRemoveParam(
    rawDescriptors: RemoveParamDescriptor[],
    nonce: string,
    secret: string,
    matchedUrl: string,
    readyMessageType?: string,
): RemoveParamPatchResult | false {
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

    let descriptors: Descriptor[] | null = parseDescriptors(rawDescriptors);

    const proto = History.prototype;
    const pushStateDesc = Object.getOwnPropertyDescriptor(proto, 'pushState');
    const replaceStateDesc = Object.getOwnPropertyDescriptor(proto, 'replaceState');

    if (!pushStateDesc?.value || !replaceStateDesc?.value) {
        return false;
    }

    const originalPushState: typeof window.history.pushState = pushStateDesc.value;
    const originalReplaceState: typeof window.history.replaceState = replaceStateDesc.value;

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
        if (!descriptors || descriptors.length === 0) {
            return null;
        }

        let purgedUrl = url;

        for (const desc of descriptors) {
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
     *
     * @returns A replacement function with the same signature.
     */
    function createPatchedMethod(
        originalMethod: typeof window.history.pushState,
        methodName: string,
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

        return patched;
    }

    // Patch immediately so we capture all navigations
    Object.defineProperty(proto, 'pushState', {
        ...pushStateDesc,
        value: createPatchedMethod(originalPushState, 'pushState'),
    });

    Object.defineProperty(proto, 'replaceState', {
        ...replaceStateDesc,
        value: createPatchedMethod(originalReplaceState, 'replaceState'),
    });

    // Apply the descriptors only when the page is still at the URL the
    // background matched them for. The injection is asynchronous: the page
    // may have navigated to another route in the meantime, and the descriptor
    // list for the current route arrives on its own. Report whether this pass
    // ran, because the background logs the removal only when it did.
    const appliedInitial = isMatchedUrlCurrent(matchedUrl);
    if (appliedInitial) {
        processUrl(window.history.state, document.title, window.location.href, false);
    }

    // Expose a non-enumerable updater function on `window` keyed by the
    // injection nonce. The background calls this directly via
    // `chrome.scripting.executeScript({ world: 'MAIN' })` (MV3) or a
    // `<script>` element from the isolated world (MV2), so descriptor updates
    // need no extension messaging. Only the readiness handshake below uses
    // `window.postMessage`, to confirm that the page CSP did not block the
    // MV2 inline script.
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
                descriptors = null;
                return;
            }

            descriptors = parseDescriptors(rawDescs);

            const currentUrl = window.location.href;

            // Apply newly loaded descriptors to the current URL immediately.
            // This handles the case where the page navigated (via pushState)
            // before descriptors were available — the SPA navigation that
            // triggered onHistoryStateUpdated may have already placed
            // tracking params in the address bar.
            if (currentUrl.startsWith('http') && currentUrl.includes('?')) {
                processUrl(window.history.state, '', currentUrl, false);
            }
        },
        configurable: false,
        enumerable: false,
        writable: false,
    });

    // Signal readiness to the isolated-world bridge. Only MV2 passes the
    // type: it needs this handshake because a page Content-Security-Policy
    // can block the inline script, while MV3 confirms with the return value.
    // Keeping the signal out of MV3 pages hides the nonce from page scripts.
    if (readyMessageType !== undefined) {
        try {
            window.postMessage({ type: readyMessageType, nonce, appliedInitial }, '*');
        } catch {
            // Ignore: MV2 fails on the background timeout.
        }
    }

    return { installed: true, appliedInitial };
}
