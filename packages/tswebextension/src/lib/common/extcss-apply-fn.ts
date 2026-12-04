import { type ExtendedCss, type IAffectedElement } from '@adguard/extended-css';

import type { cssHitsHelpers as cssHitsHelpersImpl, ExtendedCssHit } from './content-script/utils/css-hits-helpers';
import type applyExtendedCssImpl from './extcss-inject-src';
import { type ExtCssProtocol } from './extcss-protocol';

// Type-only decls for symbols supplied by build-time inlining (see the
// inlineExtCssBundle plugin). Erased at runtime; they exist only so the source
// type-checks before the inliner swaps in the real definitions. The
// `import type` declarations above are likewise erased — they provide the real
// module types instead of hand-rolled mirrors, without affecting `toString()`
// serialization.
// eslint-disable-next-line @typescript-eslint/naming-convention -- build-time marker, replaced by the inliner
declare function __INLINE_EXTCSS_BUNDLE__(): void;

/**
 * Build-time marker replaced by `tasks/inline-css-hits-helpers.ts`. The
 * inlined code defines a local `cssHitsHelpers` object (the SAME source as
 * MV2's `ElementUtils`) so the `beforeStyleApplied` callback below can call
 * `parseExtendedStyleInfo()` and `elementToString()` without any
 * module-scope references.
 */
// eslint-disable-next-line @typescript-eslint/naming-convention -- build-time marker, replaced by the inliner
declare function __INLINE_CSS_HITS_HELPERS__(): void;

/**
 * Inlined by `__INLINE_CSS_HITS_HELPERS__()` at build time. Type-only decl so
 * the source type-checks before the inliner swaps in the real object.
 */
declare const cssHitsHelpers: typeof cssHitsHelpersImpl;

/**
 * The apply IIFE entry: returns the applied ExtendedCss instance, accepts an
 * optional beforeStyleApplied callback (for CSS-hits stats).
 */
declare const applyExtendedCss: typeof applyExtendedCssImpl;

/**
 * Self-contained ExtendedCSS apply function shared by MV2 and MV3.
 *
 * In MV3 it is injected with
 * `chrome.scripting.executeScript({ func, args })`. In MV2 it is serialized
 * into a code string for `browser.tabs.executeScript({ code })`.
 *
 * NEVER called in the background — it is serialized by `toString()` and
 * re-evaluated in the page's ISOLATED world, so it MUST NOT reference any
 * outer-scope identifier: only literal source in this body (and `window`)
 * survives. The `inlineExtCssBundle` build plugin replaces the inlining
 * marker call below with the private minified ExtendedCss apply IIFE (built
 * in-memory from the library's public root export), which defines
 * `applyExtendedCss` as a function-scoped `var`. Every injection-boundary
 * literal (message handler name, message type, marker prefix, instance key)
 * arrives via the `protocol` argument — the shared `EXTCSS_PROTOCOL`
 * constant is the single source of truth. Self-containment is pinned by the
 * `String(extCssInjectedApply)` unit tests.
 *
 * A call whose rule strings match the ones the retained instance was built
 * from is a no-op: the instance is neither disposed nor rebuilt, so repeated
 * injections for the same document keep the engine state and the inline
 * styles the page applied in the meantime.
 *
 * @param cssRules ExtendedCSS rule strings to apply to the current document.
 * @param collectStats When true, register a CSS-hits `beforeStyleApplied`
 * callback (else nothing is registered and no overhead is incurred). The
 * callback is registered for every injection that carries markers, and for the
 * restore of a retained marked instance; the per-node dedupe state is retained
 * across injections, so a re-apply reports only the hits that were not
 * reported before.
 * @param protocol Serialized protocol values (see `EXTCSS_PROTOCOL`). A
 * required argument (not a module-scope default) so the serialized body has
 * zero free identifiers.
 *
 * @throws The error that made the new apply fail, after the previous rule
 * strings have been re-applied so the page stays protected.
 */
export const extCssInjectedApply = (
    cssRules: string[],
    collectStats: boolean,
    protocol: ExtCssProtocol,
): void => {
    /**
     * Retained ExtendedCss instance together with the rule strings it was
     * built from and the per-node hits dedupe state. The rule strings are kept
     * so a failed re-apply can rebuild the previous instance instead of
     * leaving the page unprotected; the dedupe state is kept so a re-apply
     * does not report the same hits again.
     */
    type RetainedExtCss = ExtendedCss & {
        cssRules?: string[];
        countedHits?: WeakMap<Element, Set<string>>;
        /**
         * Whether the instance was built with the hits callback. A restore
         * rebuilds the same rule strings, so it must keep the callback even
         * when the failed apply arrived without stats collection.
         */
        collectStats?: boolean;
    };

    const w = window as unknown as Record<string, unknown>;

    // The key arrives via `protocol` — a module-scope const would be an
    // unresolved free identifier in the page's ISOLATED world.
    const previous = w[protocol.instanceKey] as RetainedExtCss | null | undefined;
    const previousRules = previous?.cssRules;

    // Re-applying the rule strings the retained instance was built from is a
    // no-op: dispose() + apply() would rebuild an identical instance, revert
    // the inline styles the page changed since the previous apply, and re-walk
    // the DOM for nothing. The background records an applied rule set and
    // skips it, but a frame with no context has no state to record, and the
    // content script can ask for its data again, so the payload still guards
    // itself. The rules encode the hits flag (markers are added when
    // statistics are collected), so an unchanged rule set also means an
    // unchanged callback registration.
    //
    // The check runs before the inlined bundle is evaluated, so a repeated
    // call does not evaluate the engine. It does not avoid parsing the code
    // string, which the browser does before the function runs.
    if (
        previousRules
        && previousRules.length === cssRules.length
        && previousRules.every((rule, index) => rule === cssRules[index])
    ) {
        return;
    }

    __INLINE_EXTCSS_BUNDLE__();

    // Inlined CSS-hits helpers — the SAME source used by MV2's
    // `ElementUtils` and `CssHitsCounter`. Defines a local `cssHitsHelpers`
    // object with `collectExtendedCssHits()` so the `beforeStyleApplied`
    // callback below can use it without any module-scope references (which
    // would not survive toString()-based serialization for
    // `chrome.scripting.executeScript({ func })`).
    __INLINE_CSS_HITS_HELPERS__();

    // The inlined helpers keep no state between injections, so the dedupe map
    // is created here, retained on the instance and passed explicitly. Nodes
    // reported before a re-apply are skipped, while nodes matched for the
    // first time by the new instance are still reported.
    const countedHits = previous?.countedHits ?? new WeakMap<Element, Set<string>>();

    /**
     * Marker-stripped copies of the parsed rules, keyed by the original rule.
     * ExtendedCss keys its `appliedRules` fast path on rule object identity,
     * so the callback must return the same copy on every mutation pass.
     */
    const cleanedRules = new WeakMap<
        IAffectedElement['rules'][number],
        IAffectedElement['rules'][number]
    >();

    /**
     * Elements removed by a `:remove()` rule of this or a previous apply.
     * Retained on `window` — the injected function shares the document's
     * ISOLATED world with the content script — so the content-script
     * `CssHitsCounter` does not put them back into the page as probes.
     */
    const removedElements = (w[protocol.removedElementsKey] as WeakSet<Element> | undefined)
        ?? new WeakSet<Element>();
    w[protocol.removedElementsKey] = removedElements;

    /**
     * Hits collected by {@link beforeStyleApplied} during the current apply
     * batch, reported to the background in one message.
     *
     * `beforeStyleApplied` runs once per affected element, so reporting each
     * call on its own would send one message per matched element on a heavy
     * page. The hits are accumulated and flushed once per microtask batch
     * instead: the whole synchronous `apply()` pass becomes one message, while
     * hits matched later by the `MutationObserver` are still reported.
     */
    const pendingHits: ExtendedCssHit[] = [];

    /**
     * Whether a {@link flushHits} call is already scheduled for the current
     * batch.
     */
    let flushScheduled = false;

    /**
     * Reports the hits accumulated so far to the background in a single
     * message and starts a new batch.
     *
     * @returns The `sendMessage` result, so the caller can swallow both a
     * synchronous throw and an async rejection.
     */
    const flushHits = (): unknown => {
        flushScheduled = false;

        const payload = pendingHits.splice(0, pendingHits.length);

        return chrome.runtime.sendMessage({
            handlerName: protocol.handlerName,
            type: protocol.messageType,
            payload,
        });
    };

    /**
     * CSS-hits callback. Uses the inlined `cssHitsHelpers` (defined above by
     * the build-time helpers inliner) — the SAME source that MV2's
     * `CssHitsCounter` uses — so both manifest versions collect hits one way.
     * The behavior tests in `extcss-apply-fn.test.ts` cover the inlined path.
     *
     * @param el The affected element whose style is about to be applied.
     *
     * @returns The same element (with the hit marker content cleared).
     */
    const beforeStyleApplied = (el: IAffectedElement): IAffectedElement => {
        // ExtendedCss removes the node itself for `:remove()` rules, and it
        // calls this callback first. Record the node before that, so the
        // counter does not queue it as a probe and put it back into the page.
        if (el.rules) {
            for (const rule of el.rules) {
                if (rule.style?.remove === 'true') {
                    removedElements.add(el.node);
                }
            }
        }

        const hits = cssHitsHelpers.collectExtendedCssHits(
            el,
            protocol.markerPrefix,
            true,
            countedHits,
            cleanedRules,
        );

        if (hits.length > 0) {
            pendingHits.push(...hits);

            if (!flushScheduled) {
                flushScheduled = true;

                // Defer the call into a microtask so a synchronous throw
                // (e.g. "Extension context invalidated" during extension
                // reload) becomes a caught rejection rather than escaping
                // into beforeStyleApplied → applyStyle → element hiding
                // disruption. An async sendMessage rejection (e.g.
                // "Receiving end does not exist") is also swallowed.
                Promise.resolve()
                    .then(flushHits)
                    .catch(() => {
                        /* ignore */
                    });
            }
        }

        return el;
    };

    // Dispose the previous instance BEFORE applying a new one: dispose()
    // reverts its elements to the `cssText` they had before, so the new instance
    // snapshots clean `originalStyle` values (a disposal after the apply would
    // otherwise resurrect the previous instance's inline styles later). Its
    // rule strings are kept aside (`previousRules`) and re-applied if the new
    // apply throws, so a failed apply never leaves the page without ExtendedCss
    // filtering until the next navigation.
    if (previous) {
        try {
            previous.dispose();
        } catch {
            // Ignore disposal errors; the new instance is applied regardless.
        }
    }

    try {
        // Retain the new instance, the rule strings it was built from, and the
        // dedupe state, so the next call can dispose it, restore it on
        // failure, and keep reporting only the hits that are new.
        const next: RetainedExtCss = collectStats
            ? applyExtendedCss(cssRules, beforeStyleApplied)
            : applyExtendedCss(cssRules);
        next.cssRules = cssRules;
        next.countedHits = countedHits;
        next.collectStats = collectStats;
        w[protocol.instanceKey] = next;
    } catch (e) {
        // Rebuild the previous instance from its retained rule strings. The
        // restored rules carry the same markers, so the callback is registered
        // too: the retained dedupe state skips the already reported hits while
        // elements matched from now on are still counted.
        //
        // The callback follows the retained instance's setting, not the failed
        // call's: the retained rules were built with markers only when that
        // apply collected stats, while the current call may have arrived
        // without them (e.g. collection was disabled meanwhile). Registering
        // no callback would leave the restored marked rules uncounted.
        //
        // A retained instance left by a previous extension version has no
        // `collectStats` flag, so its marker state is read from the retained
        // rule strings instead: a marker always embeds the protocol prefix.
        const restoreCollectStats = previous?.collectStats
            ?? previousRules?.some((rule) => rule.includes(protocol.markerPrefix))
            ?? collectStats;
        if (previousRules && previousRules.length > 0) {
            try {
                const restored: RetainedExtCss = restoreCollectStats
                    ? applyExtendedCss(previousRules, beforeStyleApplied)
                    : applyExtendedCss(previousRules);
                restored.cssRules = previousRules;
                restored.countedHits = countedHits;
                restored.collectStats = restoreCollectStats;
                w[protocol.instanceKey] = restored;
            } catch {
                // Nothing else can be done in the page context.
            }
        }
        throw e;
    }
};

/**
 * Self-contained ExtendedCSS disposal function shared by MV2 and MV3.
 *
 * In MV3 it is injected with `chrome.scripting.executeScript({ func, args })`.
 * In MV2 it is serialized into a code string for
 * `browser.tabs.executeScript({ code })`. It runs when the rule set is empty
 * and disposes the previously retained ExtendedCss instance (if any):
 * disconnects its MutationObserver and reverts its styles, so stale observers
 * and styles do not leak. The disposal is unconditional — a caller cannot tell
 * whether the document still holds an instance — and is a no-op when it does
 * not.
 *
 * Like {@link extCssInjectedApply}, it MUST NOT reference any outer-scope
 * identifier; the instance key arrives via the `protocol` argument.
 *
 * @param protocol Serialized protocol values (see `EXTCSS_PROTOCOL`); only
 * `instanceKey` is used.
 */
export const extCssInjectedDispose = (protocol: ExtCssProtocol): void => {
    const w = window as unknown as Record<string, { dispose(): void } | null | undefined>;
    const previous = w[protocol.instanceKey];
    if (previous) {
        try {
            previous.dispose();
        } catch {
            // Ignore disposal errors; the key is cleared regardless.
        }
        w[protocol.instanceKey] = null;
    }
};
