import { type MatchingResult, type NetworkRule, NetworkRuleOption } from '@adguard/tsurlfilter';

import { MAIN_FRAME_ID } from './constants';
import { FilteringEventType, type FilteringLogInterface } from './filtering-log';
import { type MatchQuery } from './interfaces';
import { ContentType } from './request-type';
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
 * Tracks an active $removeparam injection for one tab.
 */
interface RemoveParamInjection {
    /**
     * MV3 updater nonce. MV2 ignores it.
     */
    nonce: string;
    /**
     * MV3 updater secret. MV2 ignores it.
     */
    secret: string;
    /**
     * Serialized descriptors applied by the latest injection or update.
     * Used to skip an update when the resolved list did not change and the URL
     * has no effective cleanup rule. MV2 only: MV3 sends every update, because
     * its updater drops a stale list.
     */
    descriptorsSignature?: string;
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
     * Tracks tabs that have an active $removeparam injection. MV3 uses the
     * nonce and secret to send lightweight authenticated updates. MV2 ignores
     * the tokens and uses the entry as the "already injected" flag and, when
     * {@link tracksDescriptorsSignature} is enabled, for the descriptor
     * signature that skips an unchanged update.
     */
    protected removeParamInjections = new Map<number, RemoveParamInjection>();

    /**
     * Whether the service records the serialized descriptor list to skip an
     * update when the list did not change and the URL has no effective cleanup
     * rule. MV2 enables it: its main-world patch applies a changed list even
     * after the page left the matched URL, so the tracked list cannot drift
     * from the page. MV3 keeps the base behavior and sends every update,
     * because its updater drops a stale list.
     */
    protected readonly tracksDescriptorsSignature: boolean = false;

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
     * @param nonce Random nonce used as the window property name. MV3 uses it
     * for its updater; MV2 ignores it.
     * @param secret Secret token for updater authentication. MV3 uses it; MV2
     * ignores it.
     * @param url URL the descriptors were matched for. The page applies the
     * initial pass only when its current URL still equals this URL.
     */
    protected abstract executeInjection(
        tabId: number,
        frameId: number,
        descriptors: RemoveParamDescriptor[],
        nonce: string,
        secret: string,
        url: string,
    ): void;

    /**
     * Sends updated $removeparam descriptors to an already-injected tab. MV3
     * sends a lightweight authenticated update through its updater. MV2
     * re-injects the complete self-contained patch.
     *
     * @param tabId Tab identifier.
     * @param frameId Frame identifier.
     * @param secret Secret token for updater authentication (MV3 only).
     * @param descriptors Updated descriptors.
     * @param nonce The nonce (window property name) of the existing injection
     * (MV3 only).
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
        this.unregisterListeners();
        this.removeParamInjections.clear();
    }

    /**
     * Invalidates any existing $removeparam injection tracking for a given tab.
     * Called when a new navigation replaces the page context.
     *
     * @param tabId The tab ID to invalidate.
     */
    public invalidateTab(tabId: number): void {
        this.removeParamInjections.delete(tabId);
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
     */
    public injectRemoveParam(tabId: number, frameId: number, url: string): void {
        if (frameId !== MAIN_FRAME_ID) {
            return;
        }

        const result = this.resolveDescriptors(tabId, url);
        if (result.status !== ResolveDescriptorsStatus.Match) {
            return;
        }

        const nonce = crypto.randomUUID();
        const secret = crypto.randomUUID();

        // MV3 uses the nonce and secret for its authenticated updater. MV2
        // ignores them and uses the map entry as the "already injected" flag.
        const injection: RemoveParamInjection = { nonce, secret };

        if (this.tracksDescriptorsSignature) {
            // Signature is best-effort: the platform injection is
            // fire-and-forget, so an injection failure cannot be observed here.
            // A pending effective cleanup rule forces a retry on the next
            // history event instead.
            injection.descriptorsSignature = JSON.stringify(result.data.descriptors);
        }

        this.removeParamInjections.set(tabId, injection);

        this.executeInjection(
            tabId,
            frameId,
            result.data.descriptors,
            nonce,
            secret,
            url,
        );

        this.logEffectiveRules(tabId, url, this.getEffectiveRules(url, result.data.rules));
    }

    /**
     * Handles a same-document URL change: a History API navigation
     * (`onHistoryStateUpdated`) or a reference fragment change
     * (`onReferenceFragmentUpdated`). If the tab already has an active
     * injection, sends a descriptor update (MV3 updater or MV2 full
     * re-injection); otherwise performs a full injection.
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
        } else {
            this.injectRemoveParam(tabId, frameId, url);
        }
    }

    /**
     * Cleans up $removeparam injection tracking when a tab is closed.
     *
     * @param tabId The id of the closed tab.
     */
    protected onTabRemoved(tabId: number): void {
        this.removeParamInjections.delete(tabId);
    }

    /**
     * Sends updated $removeparam descriptors to an already-injected tab. MV3
     * uses its authenticated updater and sends every update. MV2 re-injects the
     * full patch and skips an update only when the resolved descriptor list did
     * not change and the URL has no parameter left to clean.
     *
     * @param tabId Tab id.
     * @param frameId Frame id.
     * @param url URL the descriptors were matched for.
     * @param injection The tracked injection state.
     * @param injection.nonce The injection nonce (MV3 updater only).
     * @param injection.secret The secret token (MV3 updater only).
     */
    private sendDescriptorUpdate(
        tabId: number,
        frameId: number,
        url: string,
        injection: RemoveParamInjection,
    ): void {
        const result = this.resolveDescriptors(tabId, url);
        if (result.status === ResolveDescriptorsStatus.Abort) {
            return;
        }

        const descriptors = result.status === ResolveDescriptorsStatus.Match ? result.data.descriptors : [];
        // The signature skip is MV2-only: the MV3 updater drops a stale list,
        // so the background cannot know which list the page holds.
        const descriptorsSignature = this.tracksDescriptorsSignature
            ? JSON.stringify(descriptors)
            : undefined;

        // A navigation can bypass the in-page wrapper, for example through the
        // readable MV2 re-application marker, or replace the wrapper entirely.
        // In that case the tracked signature alone must not suppress the update:
        // a matching effective rule means the URL still needs cleanup and the
        // wrapper must be re-installed. The patch's own cleanup event arrives
        // with a clean URL, so it still skips.
        //
        // The matched URL travels with every update. With the path-independent
        // synchronous pass in the page, a path-scoped rule needs the full list
        // to be re-applied after the background re-match, and its parameter is
        // still present in the URL, so `pendingCleanup` covers that case.
        //
        // The effective rules are computed once and reused for logging. A URL
        // the engine cannot parse is treated as pending cleanup, so an
        // unparseable URL never drops the update.
        const effectiveRules = result.status === ResolveDescriptorsStatus.Match
            ? this.getEffectiveRules(url, result.data.rules)
            : [];

        const pendingCleanup = effectiveRules === null || effectiveRules.length > 0;

        // MV3 sends every update: `unchanged` stays false because the service
        // does not track the signature.
        const unchanged = this.tracksDescriptorsSignature
            && descriptorsSignature === injection.descriptorsSignature;

        if (!unchanged || pendingCleanup) {
            this.executeUpdate(
                tabId,
                frameId,
                injection.secret,
                descriptors,
                injection.nonce,
                url,
            );
            if (this.tracksDescriptorsSignature) {
                injection.descriptorsSignature = descriptorsSignature;
            }
        }

        this.logEffectiveRules(tabId, url, effectiveRules);
    }

    /**
     * Filters rules to those that actually modify the URL.
     *
     * @param url Request URL.
     * @param rules Rules returned by descriptor resolution.
     *
     * @returns Effective rules, or null when the engine cannot parse the URL.
     */
    // eslint-disable-next-line class-methods-use-this
    private getEffectiveRules(url: string, rules: NetworkRule[]): NetworkRule[] | null {
        try {
            return filterEffectiveRemoveParamRules(url, rules);
        } catch {
            // A raw `%` in a query value makes the engine's
            // `decodeURIComponent` throw. The caller treats null as pending
            // cleanup instead of dropping the update.
            return null;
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
     * Logs rules that actually modify the URL.
     *
     * @param tabId Tab identifier.
     * @param url Request URL.
     * @param effectiveRules Effective rules, or null when they cannot be
     * computed.
     */
    private logEffectiveRules(
        tabId: number,
        url: string,
        effectiveRules: NetworkRule[] | null,
    ): void {
        if (!effectiveRules || effectiveRules.length === 0) {
            return;
        }

        this.logAppliedRules(tabId, url, effectiveRules);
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
