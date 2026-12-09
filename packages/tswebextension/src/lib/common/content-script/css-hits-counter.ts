import { type IAffectedElement } from '@adguard/extended-css';

import { CSS_HITS_MARKER_PREFIX, CSS_HITS_MARKER_PROPERTY, SEMICOLON } from '../constants';
import { type RuleInfoBasic } from '../rule-info';

import { EXTCSS_REMOVED_ELEMENTS_KEY } from './extcss-removed-elements';
import { HitsStorage } from './hits-storage';
import { ElementUtils } from './utils/element-utils';

/**
 * Counted element data structure.
 * Rule texts are resolved in the background, so only filterId/ruleIndex are sent from content script.
 */
type ICountedElement = RuleInfoBasic & { element: string | Element };

const DEFAULT_ELEMENT_TO_STRING = true;

/**
 * Tags that must never be temporarily re-inserted into the page as part of a
 * probe's subtree.
 *
 * Re-inserting these re-runs page side effects: reloads a frame, re-issues a
 * network request, restarts media or changes a form's state. The list must not
 * include tags whose re-insertion is safe, otherwise baits that contain them,
 * e.g. an anti-adblock bait with an already executed `<script>` child, are
 * never restored and their hits are lost.
 */
const RESTRICTED_PROBE_SUBTREE_TAGS = [
    'link', 'img', 'picture', 'source', 'iframe', 'frame', 'object',
    'embed', 'video', 'audio', 'track',
    // SVG image elements load their `href`, so they are resource-bearing even
    // though the `svg` root itself is safe for inline graphics.
    'image',
    // Form controls nested in a restored wrapper change the page state all the
    // same: a selected `option` unselects the current option of its
    // single-select, a checked radio unchecks its group.
    'option', 'optgroup', 'select', 'input', 'textarea',
];

/**
 * Tags that must never be re-inserted into the page at all.
 *
 * Extends {@link RESTRICTED_PROBE_SUBTREE_TAGS}, so every tag unsafe inside a
 * subtree is unsafe as the probe itself, and the two checks cannot drift.
 */
const IGNORED_PROBE_TAGS = [
    ...RESTRICTED_PROBE_SUBTREE_TAGS,
    'script', 'html', 'body', 'head', 'style', 'meta', 'title', 'base', 'svg',
];

/**
 * CssHitsCounter options.
 */
interface CssHitsCounterOptions {
    /**
     * Flag determining if the element should be converted to a string.
     * If true, the element is converted to a string.
     * Otherwise, the element is left as is, which might be helpful in corelibs,
     * where logs are printed in the developer tools console.
     * By default, is true.
     */
    elementToString?: boolean;

    /**
     * Start the counter in the paused state.
     *
     * Used when the applied cosmetic data already contains hit markers but
     * collection is disabled, or while marked data is being reapplied.
     */
    paused?: boolean;
}

/**
 * State of a full DOM scan.
 *
 * The full scan keeps its hits apart from {@link HitsStorage} until it
 * completes. An interrupted scan is simply discarded, and a mutation counted
 * while the scan runs commits its own entry immediately, so a re-appended
 * element is never lost when the scan is discarded.
 */
interface FullScanState {
    /**
     * Hits found by the scan, keyed by element.
     */
    pendingHits: Map<Element, {
        filterId: number;
        ruleIndex: number;
        rule: string;
    }>;
}

/**
 * Collects CSS hits. Markers are injected by the cosmetic emitter as the
 * `--adguard-hit` custom property (see `CosmeticApiCommon`); the reader
 * probes each element's computed style and reports matches via the
 * callback passed to the constructor.
 */
export class CssHitsCounter {
    /**
     * We split CSS hits counting into smaller batches of elements and schedule them one by one using setTimeout.
     */
    private static readonly COUNT_CSS_HITS_BATCH_DELAY = 5;

    /**
     * Size of small batches of elements we count.
     */
    private static readonly CSS_HITS_BATCH_SIZE = 25;

    /**
     * Marker value prefix; encodes as `adguard<id>%3B<idx>`.
     * Alias of the shared {@link CSS_HITS_MARKER_PREFIX} constant.
     */
    private static readonly MARKER_PREFIX = CSS_HITS_MARKER_PREFIX;

    /**
     * Custom property carrying the marker (see `CosmeticApiCommon`).
     *
     * Alias of the shared {@link CSS_HITS_MARKER_PROPERTY} constant.
     */
    private static readonly MARKER_PROPERTY_NAME = CSS_HITS_MARKER_PROPERTY;

    /**
     * We delay countAllCssHits function if it was called too frequently from mutationObserver.
     */
    private static readonly COUNT_ALL_CSS_HITS_TIMEOUT_MS = 500;

    /**
     * Maximum number of ExtendedCss hits queued while the counter is paused.
     */
    private static readonly MAX_PENDING_EXTENDED_CSS_HITS = 500;

    /**
     * Callback function for counted css hits handling.
     */
    private onCssHitsFoundCallback: (x: ICountedElement[]) => void;

    /**
     * Hits storage for the native DOM scan, mutation paths, and the
     * ExtendedCss hook.
     *
     * A rule is either native or ExtendedCss, so its marker key identifies
     * one path and the shared storage cannot suppress the other path.
     */
    private hitsStorage: HitsStorage = new HitsStorage();

    /**
     * Elements ExtendedCss removed with a `:remove()` rule; never restore
     * them. The injected payload of both MV2 and MV3 records them in the
     * document's `window` set, which wins when it exists; the instance set
     * only covers a document where no injection has run yet.
     *
     * @returns Elements removed by ExtendedCss.
     */
    private get extendedCssRemovedElements(): WeakSet<Element> {
        return window[EXTCSS_REMOVED_ELEMENTS_KEY]
            ?? this.instanceExtendedCssRemovedElements;
    }

    private instanceExtendedCssRemovedElements = new WeakSet<Element>();

    /**
     * Mutation observer.
     */
    private observer: MutationObserver | null = null;

    /**
     * Counting on process flag.
     */
    private countIsWorking = false;

    /**
     * Timer for the debounced full CSS hits scan.
     */
    private countAllCssHitsTimeoutId: number | null = null;

    /**
     * Lifecycle cleanup flag. Delayed callbacks check it before doing work.
     */
    private stopped = false;

    /**
     * Paused flag. Unlike {@link stopped}, a paused counter can be resumed.
     */
    private paused = false;

    /**
     * State of the running full scan. Cleared by pause and stop, so delayed
     * batches from an interrupted scan do not report hits.
     */
    private fullScan: FullScanState | null = null;

    /**
     * Parsed ExtendedCss markers keyed by the shared rule style object.
     *
     * The marker declaration is cleared after the first read to avoid painting
     * the marker text. ExtendedCss reuses the rule object for every affected
     * element, so the parsed value is kept here for elements affected later.
     */
    private extendedCssRuleMarkers = new WeakMap<object, {
        filterId: number;
        ruleIndex: number;
    }>();

    /**
     * ExtendedCss hits found while the counter was paused. They are reported
     * on resume, because the marker declaration is cleared when first read.
     */
    private pendingExtendedCssHits: ICountedElement[] = [];

    /**
     * Flag determining if we should convert elements to string, or not.
     *
     * @private
     */
    private elementToString = DEFAULT_ELEMENT_TO_STRING;

    /**
     * Bound readystatechange listener, stored so {@link stop} can remove the
     * same function reference.
     */
    private readonly boundStartCounter = this.startCounter.bind(this);

    /**
     * This function prepares calculation of css hits.
     * We are waiting for 'load' event and start calculation.
     *
     * @param callback Which receives {@link ICountedElement} and handles counted css hits.
     * @param options CssHitsCounter options.
     */
    constructor(callback: (x: ICountedElement[]) => void, options?: CssHitsCounterOptions) {
        this.paused = options?.paused ?? false;

        if (options) {
            const { elementToString } = options;
            if (elementToString !== undefined) {
                this.elementToString = elementToString;
            }
        }

        this.onCssHitsFoundCallback = callback;

        if (this.paused) {
            return;
        }

        if (document.readyState === 'complete'
            || document.readyState === 'interactive') {
            this.countCssHits();
        } else {
            // Observe mutations while the document is still loading, and
            // scan the page once it becomes interactive.
            this.countCssHitsForMutations();

            document.addEventListener('readystatechange', this.boundStartCounter);
        }
    }

    /**
     * Pauses css hits counting. The counter can be resumed with
     * {@link resume}. Use {@link stop} for final teardown.
     */
    public pause(): void {
        if (this.stopped || this.paused) {
            return;
        }

        this.paused = true;
        this.fullScan = null;

        if (this.observer) {
            this.observer.disconnect();
            this.observer = null;
        }

        if (this.countAllCssHitsTimeoutId !== null) {
            window.clearTimeout(this.countAllCssHitsTimeoutId);
            this.countAllCssHitsTimeoutId = null;
        }

        this.countIsWorking = false;

        document.removeEventListener('readystatechange', this.boundStartCounter);
    }

    /**
     * Resumes css hits counting after {@link pause}.
     */
    public resume(): void {
        if (this.stopped || !this.paused) {
            return;
        }

        this.paused = false;

        const { pendingExtendedCssHits } = this;
        this.pendingExtendedCssHits = [];
        if (pendingExtendedCssHits.length > 0) {
            this.onCssHitsFoundCallback(pendingExtendedCssHits);
        }

        if (document.readyState === 'loading') {
            // The constructor skips this while paused, so start its own
            // observer now and run the full scan when the document becomes
            // interactive.
            this.countCssHitsForMutations();

            document.addEventListener('readystatechange', this.boundStartCounter);
            return;
        }

        this.countCssHits();
    }

    /**
     * Stops css hits counting process.
     */
    public stop(): void {
        this.stopped = true;
        this.fullScan = null;
        this.pendingExtendedCssHits = [];
        this.onCssHitsFoundCallback = (): void => {};

        if (this.observer) {
            this.observer.disconnect();
        }

        if (this.countAllCssHitsTimeoutId !== null) {
            window.clearTimeout(this.countAllCssHitsTimeoutId);
            this.countAllCssHitsTimeoutId = null;
        }

        document.removeEventListener('readystatechange', this.boundStartCounter);
    }

    /**
     * ExtendedCss callback: collects the `content:` markers of the affected
     * element's rules, reports the hits, and blanks the marker on the shared
     * parsed rule, whose parsed `{filterId, ruleIndex}` stays cached per rule
     * style, so the later elements matched by that rule are still counted.
     *
     * The marker is read from the parsed rule because ExtendedCss calls this
     * callback before `setStyleToElement` writes to the node.
     *
     * @param affectedEl Affected element from ExtendedCss.
     *
     * @returns The same affected element, unchanged.
     */
    public countAffectedByExtendedCss(affectedEl: IAffectedElement): IAffectedElement {
        if (affectedEl && affectedEl.rules && affectedEl.rules.length > 0) {
            // ExtendedCss removes the node itself for a `:remove()` rule, so
            // the counter must never put it back as a probe.
            const result: ICountedElement[] = [];

            for (const rule of affectedEl.rules) {
                if (rule.style?.remove === 'true') {
                    this.extendedCssRemovedElements.add(affectedEl.node);
                }

                if (!rule.style) {
                    continue;
                }

                let ruleInfo = this.extendedCssRuleMarkers.get(rule.style);

                if (!ruleInfo && rule.style.content) {
                    const parsedRuleInfo = ElementUtils.parseExtendedStyleInfo(
                        rule.style.content,
                        CssHitsCounter.MARKER_PREFIX,
                    );

                    if (parsedRuleInfo
                        && parsedRuleInfo.filterId !== undefined
                        && parsedRuleInfo.ruleIndex !== undefined) {
                        ruleInfo = {
                            filterId: parsedRuleInfo.filterId,
                            ruleIndex: parsedRuleInfo.ruleIndex,
                        };
                        this.extendedCssRuleMarkers.set(rule.style, ruleInfo);

                        // clear style content to avoid duplicate counting and
                        // to prevent the marker text from being painted.
                        rule.style.content = '';
                    }
                }

                if (!ruleInfo) {
                    continue;
                }

                // The parsed marker is cached per shared rule style, so
                // ExtendedCss calls this hook again on later mutation passes.
                // Deduplicate by element and rule. Native and ExtendedCss
                // rules have different marker keys, so one shared storage is
                // enough.
                const ruleAndFilterString = ruleInfo.filterId + SEMICOLON + ruleInfo.ruleIndex;
                if (this.hitsStorage.isCounted(affectedEl.node, ruleAndFilterString)) {
                    continue;
                }

                const element = this.elementToString
                    ? ElementUtils.elementToString(affectedEl.node)
                    : affectedEl.node;

                const hit = {
                    filterId: ruleInfo.filterId,
                    ruleIndex: ruleInfo.ruleIndex,
                    element,
                };

                if (this.paused) {
                    if (this.pendingExtendedCssHits.length
                        < CssHitsCounter.MAX_PENDING_EXTENDED_CSS_HITS) {
                        this.pendingExtendedCssHits.push(hit);
                        this.hitsStorage.setCounted(affectedEl.node, ruleAndFilterString);
                    }
                } else {
                    this.hitsStorage.setCounted(affectedEl.node, ruleAndFilterString);
                    result.push(hit);
                }
            }

            if (!this.paused) {
                this.onCssHitsFoundCallback(result);
            }
        }

        return affectedEl;
    }

    /**
     * Starts counting process.
     */
    private startCounter(): void {
        if (this.stopped || this.paused) {
            return;
        }

        if (document.readyState === 'interactive'
            || document.readyState === 'complete') {
            this.countCssHits();

            document.removeEventListener('readystatechange', this.boundStartCounter);
        }
    }

    /**
     * Counts css hits.
     */
    private countCssHits(): void {
        if (this.stopped || this.paused) {
            return;
        }

        this.countAllCssHits();
        this.countCssHitsForMutations();
    }

    /**
     * Counts css hits for already affected elements.
     */
    private countAllCssHits(): void {
        if (this.stopped || this.paused) {
            return;
        }

        // The full scan is performed only after the document has been parsed:
        // the debounced mutation callback can fire while the document is
        // still loading.
        if (document.readyState !== 'interactive'
            && document.readyState !== 'complete') {
            return;
        }

        // we don't start counting again all css hits till previous count process wasn't finished
        if (this.countIsWorking) {
            return;
        }

        this.countIsWorking = true;
        const fullScan: FullScanState = { pendingHits: new Map() };
        this.fullScan = fullScan;
        const elements = document.querySelectorAll('*');
        this.countCssHitsBatch(
            elements,
            0,
            CssHitsCounter.CSS_HITS_BATCH_SIZE,
            CssHitsCounter.CSS_HITS_BATCH_SIZE,
            [],
            fullScan,
            (): void => {
                if (this.fullScan !== fullScan) {
                    return;
                }

                this.fullScan = null;

                const result: ICountedElement[] = [];
                fullScan.pendingHits.forEach((hit, element) => {
                    // A mutation may have counted the same rule for this
                    // element while the scan was running. Do not report it
                    // twice. A different rule is still a valid scan hit: the
                    // storage keeps a set of rules per element.
                    if (this.hitsStorage.isCounted(element, hit.rule)) {
                        return;
                    }

                    this.hitsStorage.setCounted(element, hit.rule);

                    result.push({
                        filterId: hit.filterId,
                        ruleIndex: hit.ruleIndex,
                        element: this.elementToString
                            ? ElementUtils.elementToString(element)
                            : element,
                    });
                });

                if (result.length > 0) {
                    this.onCssHitsFoundCallback(result);
                }
                this.countIsWorking = false;
            },
        );
    }

    /**
     * Main calculation function.
     * 1. Selects sub collection from elements.
     * 2. For each element from sub collection: retrieves calculated css 'content'
     * attribute and if it contains 'adguard'
     * marker then retrieves rule text and filter identifier.
     * 3. Starts next task with some delay.
     *
     * @param elements Collection of all elements.
     * @param start Start of batch.
     * @param end End of batch.
     * @param step Size of batch.
     * @param result Collection for save result.
     * @param fullScan State keeping provisional scan hits until the scan
     * completes.
     * @param callback Finish callback.
     */
    // eslint-disable-next-line max-len
    private countCssHitsBatch(
        elements: NodeListOf<Element>,
        start: number,
        end: number,
        step: number,
        result: ICountedElement[],
        fullScan: FullScanState,
        callback: (x: ICountedElement[]) => void,
    ): void {
        if (this.stopped || this.paused || this.fullScan !== fullScan) {
            return;
        }

        const length = Math.min(end, elements.length);
        result = result.concat(this.countCssHitsForElements(elements, start, length, fullScan));
        if (length === elements.length) {
            callback(result);
            return;
        }

        start = end;
        end += step;

        // Start next task with some delay
        window.setTimeout(() => {
            this.countCssHitsBatch(elements, start, end, step, result, fullScan, callback);
        }, CssHitsCounter.COUNT_CSS_HITS_BATCH_DELAY);
    }

    /**
     * Counts css hits for array of elements.
     *
     * @param elements Array of elements.
     * @param start Start of batch.
     * @param length Length of batch.
     * @param fullScan Optional state keeping provisional scan hits until the
     * scan completes.
     *
     * @returns Data with information about rule and element.
     */
    private countCssHitsForElements(
        elements: NodeListOf<Element> | Element[],
        start: number,
        length: number | null,
        fullScan?: FullScanState,
    ): ICountedElement[] {
        start = start || 0;
        length = length || elements.length;

        const result = [];
        for (let i = start; i < length; i += 1) {
            const element = elements[i];
            const cssHitData = CssHitsCounter.getCssHitData(element);
            if (!cssHitData) {
                continue;
            }

            const { filterId, ruleIndex } = cssHitData;
            const ruleAndFilterString = filterId + SEMICOLON + ruleIndex;

            if (this.hitsStorage.isCounted(element, ruleAndFilterString)) {
                continue;
            }

            if (fullScan) {
                fullScan.pendingHits.set(element, {
                    filterId,
                    ruleIndex,
                    rule: ruleAndFilterString,
                });
                continue;
            }

            this.hitsStorage.setCounted(element, ruleAndFilterString);

            result.push({
                filterId,
                ruleIndex,
                element: this.elementToString ? ElementUtils.elementToString(element) : element,
            });
        }

        return result;
    }

    /**
     * Counts css hits for mutations.
     */
    private countCssHitsForMutations(): void {
        // eslint-disable-next-line prefer-destructuring
        const MutationObserver = window.MutationObserver;
        if (!MutationObserver) {
            return;
        }

        if (this.observer) {
            this.observer.disconnect();
        }

        // A new observer replaces the previous one, so a debounce armed by
        // the previous observer must not run a full scan anymore.
        if (this.countAllCssHitsTimeoutId !== null) {
            window.clearTimeout(this.countAllCssHitsTimeoutId);
            this.countAllCssHitsTimeoutId = null;
        }

        /**
         * To avoid cases where two css hits counters try to append and remove the
         * same elements one after the other, we do not append already met nodes.
         */
        const probesWeakSet = new WeakSet();
        this.observer = new MutationObserver(((mutationRecords) => {
            if (this.stopped || this.paused) {
                return;
            }

            // Collect probe elements, count them, then remove from their targets
            const probeElements: Element[] = [];
            const childrenOfProbeElements: Element[] = [];
            const potentialProbeElements: Element[] = [];

            mutationRecords.forEach((mutationRecord) => {
                if (mutationRecord.addedNodes.length === 0) {
                    return;
                }

                for (let i = 0; i < mutationRecord.addedNodes.length; i += 1) {
                    const node = mutationRecord.addedNodes[i];
                    if (!(node instanceof Element) || CssHitsCounter.isIgnoredNodeTag(node.tagName)) {
                        continue;
                    }

                    const { target } = mutationRecord;
                    if (!node.parentNode && target) {
                        // If this node has been appended to the DOM and counted once, do not add
                        // it again.
                        if (probesWeakSet.has(node)) {
                            continue;
                        }

                        // Elements removed by ExtendedCss are reported by it,
                        // so they must not be put back into the page.
                        if (this.extendedCssRemovedElements.has(node)) {
                            continue;
                        }

                        // CSS rules could be applied to the nodes inside probe element
                        // that's why we get all child elements of added node
                        const childrenOfProbe: Element[] = [];
                        ElementUtils.appendChildren(node, childrenOfProbe);

                        // Never re-insert a probe that changes the page or
                        // re-runs its side effects: resource-bearing and custom
                        // element subtrees, and form controls. A form control
                        // is still counted in place when it stays in the page
                        // (https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3684).
                        if (!CssHitsCounter.isProbeRestorable(node, childrenOfProbe)) {
                            continue;
                        }

                        // Most likely this is a "probe" element that was added and then
                        // immediately removed from DOM.
                        // We re-add it and check if any rule matched it
                        probeElements.push(node);

                        // To ensure that this "probe" node has only been added once to the DOM,
                        // we add it to the weak set.
                        probesWeakSet.add(node);

                        childrenOfProbeElements.push(...childrenOfProbe);

                        if (this.observer) {
                            this.observer.disconnect();
                        }

                        mutationRecord.target.appendChild(node);
                    } else if (node.parentNode && target) {
                        // Sometimes probe elements are appended to the DOM
                        potentialProbeElements.push(node);
                        ElementUtils.appendChildren(node, potentialProbeElements);
                    }
                }
            });

            // If the list of potential probe elements is relatively small,
            // we can count CSS hits immediately
            if (potentialProbeElements.length > 0
                && potentialProbeElements.length <= CssHitsCounter.CSS_HITS_BATCH_SIZE) {
                const result = this.countCssHitsForElements(potentialProbeElements, 0, null);
                if (result.length > 0) {
                    this.onCssHitsFoundCallback(result);
                }
            }

            const allProbeElements: Element[] = [];

            ElementUtils.addUnique(allProbeElements, childrenOfProbeElements);
            ElementUtils.addUnique(allProbeElements, probeElements);

            if (allProbeElements.length > 0) {
                const result = this.countCssHitsForElements(allProbeElements, 0, null);
                if (result.length > 0) {
                    this.onCssHitsFoundCallback(result);
                }
                /**
                 * Don't remove child elements of probe elements
                 * https://github.com/AdguardTeam/AdguardBrowserExtension/issues/1096.
                 */
                ElementUtils.removeElements(probeElements);
                this.startObserver();
            }

            // debounce counting all css hits when mutation record fires
            if (this.stopped) {
                return;
            }
            if (this.countAllCssHitsTimeoutId !== null) {
                window.clearTimeout(this.countAllCssHitsTimeoutId);
            }
            this.countAllCssHitsTimeoutId = window.setTimeout(() => {
                this.countAllCssHitsTimeoutId = null;
                this.countAllCssHits();
            }, CssHitsCounter.COUNT_ALL_CSS_HITS_TIMEOUT_MS);
        }));

        this.startObserver();
    }

    /**
     * Starts mutation observer.
     */
    private startObserver(): void {
        if (this.observer && !this.stopped) {
            // TODO: Check, maybe we should observer for 'characterData' and
            // 'characterDataOldValue' like it was in the old extension code
            this.observer.observe(document.documentElement, {
                childList: true,
                subtree: true,
                attributes: true,
            });
        }
    }

    /**
     * Reads the `--adguard-hit` marker from an element's computed style (AG-265).
     *
     * @param element Element to probe.
     *
     * @returns Rule info or `null` if no marker is present.
     */
    private static getCssHitData(element: Element): RuleInfoBasic | null {
        try {
            const value = getComputedStyle(element)
                .getPropertyValue(CssHitsCounter.MARKER_PROPERTY_NAME);
            if (!value) {
                return null;
            }
            return ElementUtils.parseInfo(value, CssHitsCounter.MARKER_PREFIX);
        } catch {
            // The marker value is page-controlled, so a malformed one, e.g.
            // `adguard%ZZ`, throws `URIError` in `decodeURIComponent`, and an
            // element may not be measurable at all. Neither must break
            // counting: a throw here aborts cosmetic application too.
            return null;
        }
    }

    /**
     * Checks if tag is ignored for both counting paths.
     *
     * @param nodeTag Tag name to check.
     *
     * @returns True if tag is ignored.
     */
    private static isIgnoredNodeTag(nodeTag: string): boolean {
        const ignoredTags = ['script'];
        return ignoredTags.includes(nodeTag.toLowerCase());
    }

    /**
     * Checks whether re-inserting a probe with the given tag changes the page
     * or re-runs its side effects.
     *
     * Baits are hidden content elements, usually `div`/`span`. Re-inserting a
     * resource-bearing or structural tag re-issues network requests, reloads a
     * frame, re-applies styles or fires custom element callbacks. A form
     * control changes the page state: a selected `option` put back into its
     * single-select unselects the current option, a checked radio unchecks the
     * radio selected in its group
     * (https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3684).
     *
     * @param nodeTag Tag name to check.
     *
     * @returns True if the tag must never be re-inserted.
     */
    private static isIgnoredProbeTag(nodeTag: string): boolean {
        const normalizedTagName = nodeTag.toLowerCase();

        return IGNORED_PROBE_TAGS.includes(normalizedTagName)
            // Custom elements run their callbacks on re-insertion.
            || normalizedTagName.includes('-');
    }

    /**
     * Checks whether a tag inside a probe's subtree makes the whole subtree
     * non-restorable.
     *
     * The list is narrower than {@link isIgnoredProbeTag}: an already executed
     * `<script>` does not run again, so baits with script children stay
     * restorable.
     *
     * @param nodeTag Tag name to check.
     *
     * @returns True if the tag makes the subtree non-restorable.
     */
    private static isRestrictedSubtreeTag(nodeTag: string): boolean {
        const normalizedTagName = nodeTag.toLowerCase();

        return RESTRICTED_PROBE_SUBTREE_TAGS.includes(normalizedTagName)
            // Custom elements inside the subtree run their callbacks too.
            || normalizedTagName.includes('-');
    }

    /**
     * Checks whether a detached element can be safely re-inserted into the
     * page to read its computed style.
     *
     * The check covers the element itself and its whole subtree: re-inserting
     * a `div` that contains an `iframe` reloads the frame, and a custom element
     * inside runs its callbacks, even though the root tag looks safe.
     *
     * @param element Detached element to check.
     * @param descendants Descendants of the element already collected by the
     * caller.
     *
     * @returns True if the element can be re-inserted.
     */
    private static isProbeRestorable(element: Element, descendants: Element[]): boolean {
        if (CssHitsCounter.isIgnoredProbeTag(element.tagName)) {
            return false;
        }

        for (let i = 0; i < descendants.length; i += 1) {
            if (CssHitsCounter.isRestrictedSubtreeTag(descendants[i].tagName)) {
                return false;
            }
        }

        return true;
    }
}
