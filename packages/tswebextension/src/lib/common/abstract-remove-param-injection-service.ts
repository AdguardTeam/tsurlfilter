import { type MatchingResult, type NetworkRule, NetworkRuleOption } from '@adguard/tsurlfilter';

import { MAIN_FRAME_ID } from './constants';
import { FilteringEventType, type FilteringLogInterface } from './filtering-log';
import { type MatchQuery } from './interfaces';
import { ContentType } from './request-type';
import { logger } from './utils/logger';
import { nanoid } from './utils/nanoid';
import {
    filterEffectiveRemoveParamRules,
    getRemoveParamDescriptors,
    type RemoveParamDescriptor,
    type RemoveParamDescriptorsResult,
} from './utils/remove-param-rules';
import { getRuleTexts, type RuleTextProvider } from './utils/rule-text-provider';
import { getDomain } from './utils/url';

/**
 * Status values for the {@link ResolveDescriptorsResult} discriminated union.
 */
const enum ResolveDescriptorsStatus {
    /**
     * URL is invalid or tab context is missing; no action should be taken.
     */
    Abort = 'abort',
    /**
     * URL is valid but no rules match; in-page descriptors should be cleared.
     */
    Clear = 'clear',
    /**
     * Rules were found and descriptors are ready for injection or update.
     */
    Match = 'match',
}

/**
 * Discriminated union representing the outcome of descriptor resolution.
 */
type ResolveDescriptorsResult =
    | { status: ResolveDescriptorsStatus.Abort }
    | { status: ResolveDescriptorsStatus.Clear }
    | { status: ResolveDescriptorsStatus.Match; data: RemoveParamDescriptorsResult };

/**
 * Engine API subset required by the remove-param injection service.
 */
export interface RemoveParamEngineApi extends RuleTextProvider {
    /**
     * Matches a request against the engine's filter rules.
     *
     * @param matchQuery The match query.
     *
     * @returns Matching result or null.
     */
    matchRequest(matchQuery: MatchQuery): MatchingResult | null;
}

/**
 * Tab context subset required by the remove-param injection service.
 */
export interface RemoveParamTabContext {
    /**
     * Tab information including the URL.
     */
    info: { url?: string };

    /**
     * Main frame rule from tab context (may be null).
     */
    mainFrameRule: NetworkRule | null;
}

/**
 * Outcome of a main-world patch injection.
 */
export interface RemoveParamInjectionOutcome {
    /**
     * Whether the patch confirmed installation.
     */
    confirmed: boolean;

    /**
     * Whether the patch applied the initial descriptor pass to the injection
     * URL. False when the page had already left that URL before the patch
     * installed.
     */
    appliedInitial: boolean;
}

/**
 * Pending confirmation that the main-world $removeparam patch is installed.
 */
interface PendingInjectionConfirmation {
    /**
     * Tab identifier the injection targets.
     */
    tabId: number;

    /**
     * Timer that resolves the confirmation as failed after the timeout.
     * Undefined until the platform service dispatches the injection call, so
     * the deadline covers only the main-world handshake.
     */
    timeoutId?: ReturnType<typeof setTimeout>;

    /**
     * Resolves the confirmation promise with the injection outcome.
     */
    resolve: (outcome: RemoveParamInjectionOutcome) => void;

    /**
     * Rejects the confirmation promise with the failure reason.
     */
    reject: (reason: unknown) => void;
}

/**
 * Injection dispatched to the main world whose confirmation is still pending.
 */
interface PendingInjection {
    /**
     * Nonce of the dispatched injection.
     */
    nonce: string;

    /**
     * Latest URL whose descriptors must be applied once the patch confirms.
     */
    latestUrl: string;
}

/**
 * Abstract base class for the $removeparam injection service, encapsulating
 * logic shared between the MV2 and MV3 implementations.
 *
 * Subclasses provide platform-specific script injection, event listener
 * registration, and dependency access.
 */
export abstract class AbstractRemoveParamInjectionService {
    /**
     * Tracks tabs that have an active $removeparam injection, mapping
     * tabId to the nonce and secret used for that injection. Used to send
     * descriptor updates without full re-injection on SPA navigations.
     */
    protected removeParamInjections = new Map<number, { nonce: string; secret: string }>();

    /**
     * Maximum time to wait for the main-world patch to confirm installation.
     */
    protected static readonly INJECTION_CONFIRMATION_TIMEOUT_MS = 1000;

    /**
     * Tracks in-flight injections by tab. A confirmation for a nonce that is
     * no longer current is ignored.
     */
    private readonly pendingInjections = new Map<number, PendingInjection>();

    /**
     * Tracks pending injection confirmations by nonce.
     */
    private readonly pendingConfirmations = new Map<string, PendingInjectionConfirmation>();

    /**
     * Tabs whose $removeparam injection failed for the current document.
     * A retry inside the same document would fail again after the same
     * timeout and write the same log line on every SPA navigation, so the tab
     * stays failed until a new document invalidates it.
     */
    private readonly failedInjections = new Set<number>();

    /**
     * Constructs the abstract remove param injection service.
     *
     * @param tabsApi Tabs API for accessing tab context.
     * @param tabsApi.getTabContext Returns the tab context for a given tab ID.
     * @param engineApi Engine API for matching requests.
     * @param filteringLog Filtering log for publishing events.
     */
    constructor(
        private readonly tabsApi: { getTabContext(id: number): RemoveParamTabContext | undefined },
        private readonly engineApi: RemoveParamEngineApi,
        private readonly filteringLog: FilteringLogInterface,
    ) {}

    /**
     * Executes the initial $removeparam script injection into the main world.
     *
     * @param tabId Tab identifier.
     * @param frameId Frame identifier.
     * @param descriptors Descriptors to inject.
     * @param nonce Random nonce used as the window property name.
     * @param secret Secret token for updater authentication.
     * @param url URL the descriptors were matched for. The page applies the
     * initial pass only when its current URL still equals this URL.
     *
     * @returns Promise that resolves with the injection outcome, rejects with
     * the failure reason when the injection call fails. `injectRemoveParam()`
     * catches the rejection and writes it to the log.
     */
    protected abstract executeInjection(
        tabId: number,
        frameId: number,
        descriptors: RemoveParamDescriptor[],
        nonce: string,
        secret: string,
        url: string,
    ): Promise<RemoveParamInjectionOutcome>;

    /**
     * Sends a lightweight descriptor update to an already-injected tab.
     *
     * @param tabId Tab identifier.
     * @param frameId Frame identifier.
     * @param secret Secret token for updater authentication.
     * @param descriptors Updated descriptors.
     * @param nonce The nonce (window property name) of the existing injection.
     * @param url URL the descriptors were matched for. The page applies the
     * update only when its current URL still equals this URL.
     */
    protected abstract executeUpdate(
        tabId: number,
        frameId: number,
        secret: string,
        descriptors: RemoveParamDescriptor[],
        nonce: string,
        url: string,
    ): void;

    /**
     * Registers platform-specific browser event listeners.
     */
    protected abstract registerListeners(): void;

    /**
     * Unregisters platform-specific browser event listeners.
     */
    protected abstract unregisterListeners(): void;

    /**
     * Registers browser event listeners for $removeparam injection tracking.
     */
    public start(): void {
        this.registerListeners();
    }

    /**
     * Removes browser event listeners and clears injection tracking state.
     */
    public stop(): void {
        this.cancelAllPendingConfirmations();
        this.unregisterListeners();
        this.removeParamInjections.clear();
        this.pendingInjections.clear();
        this.failedInjections.clear();
    }

    /**
     * Invalidates any existing $removeparam injection tracking for a given tab.
     * Called when a new navigation replaces the page context.
     *
     * @param tabId The tab ID to invalidate.
     */
    public invalidateTab(tabId: number): void {
        this.removeParamInjections.delete(tabId);
        this.pendingInjections.delete(tabId);
        this.failedInjections.delete(tabId);
        this.cancelPendingConfirmationsForTab(tabId);
    }

    /**
     * Injects $removeparam History API patches into the main world if matching
     * rules exist for the given URL.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param url URL to match the rules for: the document URL on a commit, or
     * the new URL on a History API navigation. The page applies the initial
     * pass only while it is still at this URL.
     *
     * @returns Promise resolved after the injection is confirmed or fails.
     * Rejects only on an unexpected error, e.g. a filtering-log publication
     * failure; the call sites attach a rejection handler. Does nothing when
     * the injection already failed for the current document.
     */
    public async injectRemoveParam(tabId: number, frameId: number, url: string): Promise<void> {
        if (frameId !== MAIN_FRAME_ID || this.failedInjections.has(tabId)) {
            return;
        }

        const result = this.resolveDescriptors(tabId, url);
        if (result.status !== ResolveDescriptorsStatus.Match) {
            return;
        }

        const nonce = crypto.randomUUID();
        const secret = crypto.randomUUID();

        // A newer document replaces any injection still waiting for
        // confirmation, so the old confirmation must not change the state.
        // A pending injection for the same document is handled in
        // `onHistoryStateUpdated()` and never reaches this branch.
        const previous = this.pendingInjections.get(tabId);
        if (previous) {
            this.settleConfirmation(previous.nonce, { confirmed: false, appliedInitial: false });
        }
        this.pendingInjections.set(tabId, { nonce, latestUrl: url });

        let outcome: RemoveParamInjectionOutcome;
        try {
            outcome = await this.executeInjection(
                tabId,
                frameId,
                result.data.descriptors,
                nonce,
                secret,
                url,
            );
        } catch (reason) {
            if (this.isCurrentInjection(tabId, nonce)) {
                this.failedInjections.add(tabId);
                AbstractRemoveParamInjectionService.logInjectionFailure(tabId, frameId, reason);
            }
            this.finishPendingInjection(tabId, nonce);
            return;
        }

        if (!this.isCurrentInjection(tabId, nonce)) {
            return;
        }
        const latestUrl = this.pendingInjections.get(tabId)?.latestUrl ?? url;
        this.finishPendingInjection(tabId, nonce);

        if (!outcome.confirmed) {
            this.failedInjections.add(tabId);
            const timeoutMs = AbstractRemoveParamInjectionService.INJECTION_CONFIRMATION_TIMEOUT_MS;
            AbstractRemoveParamInjectionService.logInjectionFailure(
                tabId,
                frameId,
                `main-world patch did not confirm installation within ${timeoutMs} ms`,
            );
            return;
        }

        this.failedInjections.delete(tabId);
        this.removeParamInjections.set(tabId, { nonce, secret });

        // The initial pass cleaned the injection URL, so its removals are
        // logged even when `latestUrl` already differs because the page
        // replaced the URL during the installation. When the page left the
        // URL before the patch installed, the pass was skipped and there is
        // nothing to log for it.
        if (outcome.appliedInitial) {
            this.logEffectiveRules(tabId, url, result.data.rules);
        }

        if (latestUrl !== url) {
            // The page reached another URL before the patch confirmed. The
            // patch installed while the injection URL was already outdated,
            // so apply the latest descriptors now.
            this.sendDescriptorUpdate(tabId, frameId, latestUrl, { nonce, secret });
        }
    }

    /**
     * Handles a same-document URL change: a History API navigation
     * (`onHistoryStateUpdated`) or a reference fragment change
     * (`onReferenceFragmentUpdated`). If the tab already has an active
     * injection, sends a lightweight descriptor update. If an injection is
     * still waiting for confirmation, defers the descriptors until it
     * confirms. Otherwise performs a full injection.
     *
     * Both events re-match the new URL. A fragment change can change which
     * rules match, because a rule pattern can include the fragment, so it
     * needs the same re-match as a path or query change.
     *
     * @param tabId Tab identifier.
     * @param frameId Frame identifier.
     * @param url Current URL after the navigation.
     */
    protected onUrlUpdated(tabId: number, frameId: number, url: string): void {
        if (frameId !== MAIN_FRAME_ID) {
            return;
        }

        const existing = this.removeParamInjections.get(tabId);

        if (existing) {
            this.sendDescriptorUpdate(tabId, frameId, url, existing);
            return;
        }

        const pending = this.pendingInjections.get(tabId);
        if (pending) {
            // A patch is already dispatched for this document but not yet
            // confirmed. A second injection would stack two History API
            // patches, and the first one cannot be cancelled. Defer the
            // descriptors until the confirmation arrives.
            pending.latestUrl = url;
            return;
        }

        // The navigation event cannot await the injection, so an unforeseen
        // rejection is logged here instead of becoming an unhandled promise
        // rejection.
        this.injectRemoveParam(tabId, frameId, url).catch((reason: unknown) => {
            logger.error('[tsweb.AbstractRemoveParamInjectionService.onUrlUpdated]: error after removeparam injection:', reason);
        });
    }

    /**
     * Cleans up $removeparam injection tracking when a tab is closed.
     *
     * @param tabId The id of the closed tab.
     */
    protected onTabRemoved(tabId: number): void {
        this.removeParamInjections.delete(tabId);
        this.pendingInjections.delete(tabId);
        this.failedInjections.delete(tabId);
        this.cancelPendingConfirmationsForTab(tabId);
    }

    /**
     * Creates a promise that settles when the main-world patch confirms or
     * fails. The deadline is started by `armInjectionConfirmationTimeout()`
     * after the injection call is dispatched.
     *
     * @param tabId Tab identifier the injection targets.
     * @param nonce Injection nonce used as the confirmation key.
     *
     * @returns Promise that resolves with the injection outcome: `confirmed`
     * is true when the patch confirms installation, and `appliedInitial`
     * reports whether the initial pass ran. `confirmed` is false when the
     * deadline expires, when a newer injection supersedes the pending one in
     * `injectRemoveParam()`, or when `invalidateTab()`, `onTabRemoved()` or
     * `stop()` cancels it. The promise rejects with the failure reason when
     * the injection call fails.
     */
    protected createInjectionConfirmation(
        tabId: number,
        nonce: string,
    ): Promise<RemoveParamInjectionOutcome> {
        return new Promise<RemoveParamInjectionOutcome>((resolve, reject) => {
            this.pendingConfirmations.set(nonce, {
                tabId,
                resolve,
                reject,
            });
        });
    }

    /**
     * Starts the confirmation deadline. Platform services call it after the
     * injection call is dispatched, so the timeout covers only the main-world
     * handshake and not the `executeScript` round trip.
     *
     * @param nonce Injection nonce of the dispatched injection.
     */
    protected armInjectionConfirmationTimeout(nonce: string): void {
        const pending = this.pendingConfirmations.get(nonce);
        if (!pending || pending.timeoutId !== undefined) {
            return;
        }

        pending.timeoutId = setTimeout(() => {
            this.settleConfirmation(nonce, { confirmed: false, appliedInitial: false });
        }, AbstractRemoveParamInjectionService.INJECTION_CONFIRMATION_TIMEOUT_MS);
    }

    /**
     * Marks a pending injection as confirmed.
     *
     * @param nonce Injection nonce from the main-world readiness signal.
     * @param appliedInitial Whether the patch applied the initial descriptor
     * pass to the injection URL.
     */
    protected confirmInjection(nonce: string, appliedInitial: boolean): void {
        this.settleConfirmation(nonce, { confirmed: true, appliedInitial });
    }

    /**
     * Marks a pending injection as failed.
     *
     * @param nonce Injection nonce of the failed injection.
     * @param reason Failure reason passed to the logger.
     */
    protected failInjection(nonce: string, reason: unknown): void {
        this.settleConfirmation(nonce, { confirmed: false, appliedInitial: false }, reason);
    }

    /**
     * Settles a pending injection confirmation once.
     *
     * @param nonce Injection nonce of the confirmation.
     * @param outcome Injection outcome resolved by the confirmation.
     * @param reason Failure reason passed to the logger.
     */
    private settleConfirmation(
        nonce: string,
        outcome: RemoveParamInjectionOutcome,
        reason?: unknown,
    ): void {
        const pending = this.pendingConfirmations.get(nonce);
        if (!pending) {
            return;
        }

        this.pendingConfirmations.delete(nonce);
        if (pending.timeoutId !== undefined) {
            clearTimeout(pending.timeoutId);
        }

        if (reason === undefined) {
            pending.resolve(outcome);
        } else {
            pending.reject(reason);
        }
    }

    /**
     * Cancels all pending confirmations for a tab.
     *
     * @param tabId Tab identifier.
     */
    private cancelPendingConfirmationsForTab(tabId: number): void {
        for (const [nonce, pending] of this.pendingConfirmations) {
            if (pending.tabId === tabId) {
                this.settleConfirmation(nonce, { confirmed: false, appliedInitial: false });
            }
        }
    }

    /**
     * Cancels all pending injection confirmations.
     */
    private cancelAllPendingConfirmations(): void {
        for (const nonce of [...this.pendingConfirmations.keys()]) {
            this.settleConfirmation(nonce, { confirmed: false, appliedInitial: false });
        }
    }

    /**
     * Checks whether an injection nonce is still the current one for a tab.
     *
     * @param tabId Tab identifier.
     * @param nonce Injection nonce to check.
     *
     * @returns True if the nonce is current.
     */
    private isCurrentInjection(tabId: number, nonce: string): boolean {
        return this.pendingInjections.get(tabId)?.nonce === nonce;
    }

    /**
     * Clears the pending injection nonce when it is still current.
     *
     * @param tabId Tab identifier.
     * @param nonce Injection nonce to clear.
     */
    private finishPendingInjection(tabId: number, nonce: string): void {
        if (this.isCurrentInjection(tabId, nonce)) {
            this.pendingInjections.delete(tabId);
        }
    }

    /**
     * Writes a failed injection to the extension log.
     *
     * @param tabId Tab identifier.
     * @param frameId Frame identifier.
     * @param reason Failure reason.
     */
    private static logInjectionFailure(tabId: number, frameId: number, reason: unknown): void {
        const description = reason instanceof Error ? reason : String(reason);

        // The tag names the concrete service and the platform method, not the
        // abstract class that writes the log line.
        // eslint-disable-next-line @adguard/logger-context/require-logger-context
        logger.error(`[tsweb.RemoveParamInjectionService.executeInjection]: failed to inject removeparam script into tab ${tabId}, frame ${frameId}:`, description);
    }

    /**
     * Sends updated $removeparam descriptors to an already-injected tab,
     * avoiding full script re-injection.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param url URL the descriptors were matched for.
     * @param injection The nonce and secret of the existing injection.
     * @param injection.nonce The injection nonce.
     * @param injection.secret The secret token.
     */
    private sendDescriptorUpdate(
        tabId: number,
        frameId: number,
        url: string,
        injection: { nonce: string; secret: string },
    ): void {
        const result = this.resolveDescriptors(tabId, url);
        if (result.status === ResolveDescriptorsStatus.Abort) {
            return;
        }

        const descriptors = result.status === ResolveDescriptorsStatus.Match ? result.data.descriptors : [];

        this.executeUpdate(
            tabId,
            frameId,
            injection.secret,
            descriptors,
            injection.nonce,
            url,
        );

        if (result.status === ResolveDescriptorsStatus.Match) {
            this.logEffectiveRules(tabId, url, result.data.rules);
        }
    }

    /**
     * Validates the URL, resolves tab context, and computes $removeparam
     * descriptors.
     *
     * @param tabId Tab identifier.
     * @param url URL to resolve descriptors for.
     *
     * @returns A {@link ResolveDescriptorsResult} discriminated union:
     * `abort` when the URL/tab is invalid, `clear` when no rules match,
     * or `match` with the resolved descriptors.
     */
    private resolveDescriptors(
        tabId: number,
        url: string,
    ): ResolveDescriptorsResult {
        if (!url || !url.startsWith('http')) {
            return { status: ResolveDescriptorsStatus.Abort };
        }

        const tabContext = this.tabsApi.getTabContext(tabId);
        if (!tabContext || !tabContext.info.url) {
            return { status: ResolveDescriptorsStatus.Abort };
        }

        const result = getRemoveParamDescriptors({
            requestUrl: url,
            frameUrl: tabContext.info.url,
            frameRule: tabContext.mainFrameRule,
            engineApi: this.engineApi,
        });

        return result
            ? { status: ResolveDescriptorsStatus.Match, data: result }
            : { status: ResolveDescriptorsStatus.Clear };
    }

    /**
     * Filters rules to those that actually modify the URL and logs them.
     *
     * @param tabId Tab identifier.
     * @param url Request URL.
     * @param rules Rules returned by descriptor resolution.
     */
    private logEffectiveRules(
        tabId: number,
        url: string,
        rules: NetworkRule[],
    ): void {
        const effectiveRules = filterEffectiveRemoveParamRules(url, rules);
        if (effectiveRules.length > 0) {
            this.logAppliedRules(tabId, url, effectiveRules);
        }
    }

    /**
     * Publishes filtering log events for each applied $removeparam rule.
     *
     * @param tabId Tab identifier.
     * @param url Request URL that matched the rules.
     * @param rules Network rules that matched.
     */
    private logAppliedRules(tabId: number, url: string, rules: NetworkRule[]): void {
        for (const rule of rules) {
            const { appliedRuleText, originalRuleText } = getRuleTexts(rule, this.engineApi);

            this.filteringLog.publishEvent({
                type: FilteringEventType.RemoveParam,
                data: {
                    removeParam: true,
                    eventId: nanoid(),
                    tabId,
                    requestUrl: url,
                    frameUrl: url,
                    frameDomain: getDomain(url) || '',
                    requestType: ContentType.Document,
                    filterId: rule.getFilterListId(),
                    ruleIndex: rule.getIndex(),
                    appliedRuleText,
                    originalRuleText,
                    timestamp: Date.now(),
                    isAllowlist: rule.isAllowlist(),
                    isImportant: rule.isOptionEnabled(NetworkRuleOption.Important),
                    isDocumentLevel: false,
                    isCsp: false,
                    isCookie: false,
                    advancedModifier: rule.getAdvancedModifierValue(),
                },
            });
        }
    }
}
