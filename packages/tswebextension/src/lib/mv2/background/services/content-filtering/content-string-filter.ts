import { CosmeticRuleType } from '@adguard/agtree';
import { type CosmeticRule, type NetworkRule, type ReplaceModifier } from '@adguard/tsurlfilter';

import { type ApplyCosmeticRuleEvent, FilteringEventType, type FilteringLog } from '../../../../common/filtering-log';
import { type RuleInfo } from '../../../../common/rule-info';
import { logger } from '../../../../common/utils/logger';
import { nanoid } from '../../../../common/utils/nanoid';
import { getRuleTexts, type RuleTextProvider } from '../../../../common/utils/rule-text-provider';
import { getDomain } from '../../../../common/utils/url';
import { type RequestContext } from '../../request';

import { DocumentParser, documentParser, HtmlParseMode } from './doc-parser';
import { EntityHandler } from './entity-handler';
import { HtmlRuleSelector } from './rule/html-rule-selector';

const XHTML_CONTENT_TYPE = 'application/xhtml+xml';

export interface ContentStringFilterInterface {
    /**
     * Applies Html and Replace rules to content string.
     */
    applyRules: (content: string) => string;
}

/**
 * Content string filter.
 */
export class ContentStringFilter implements ContentStringFilterInterface {
    context: RequestContext;

    htmlRules: CosmeticRule[] | null;

    replaceRules: NetworkRule[] | null;

    filteringLog: FilteringLog;

    engineApi: RuleTextProvider;

    /**
     * Creates an instance of ContentStringFilter.
     *
     * @param context Request context.
     * @param htmlRules Html rules.
     * @param replaceRules Replace rules.
     * @param filteringLog Filtering log.
     * @param ruleTextProvider Rule text provider.
     */
    constructor(
        context: RequestContext,
        htmlRules: CosmeticRule[] | null,
        replaceRules: NetworkRule[] | null,
        filteringLog: FilteringLog,
        ruleTextProvider: RuleTextProvider,
    ) {
        this.context = context;
        this.htmlRules = htmlRules;
        this.replaceRules = replaceRules;
        this.filteringLog = filteringLog;
        this.engineApi = ruleTextProvider;
    }

    /**
     * Applies Html and Replace rules to content string.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules}
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#replace-modifier}
     *
     * @param content Content string.
     *
     * @returns Modified content string.
     */
    public applyRules(content: string): string {
        if (this.htmlRules && this.htmlRules.length > 0 && this.isHtmlContentType()) {
            content = this.applyHtmlRules(content);
        }

        if (this.replaceRules
            && this.replaceRules.length > 0
            // response content is over 10MB, ignore it
            // AG-41962
            && content.length <= 10 * 1024 * 1024
        ) {
            content = this.applyReplaceRules(content);
        }

        return content;
    }

    /**
     * Checks if the response content type is HTML-like.
     *
     * HTML filtering rules should only be applied to HTML documents,
     * not to other content types like JavaScript or CSS that may be
     * loaded as top-level Document requests (e.g. navigating directly
     * to a .js file in the browser).
     *
     * @returns True if the content type is HTML or if no content type header is present.
     */
    private isHtmlContentType(): boolean {
        const { contentTypeHeader } = this.context;

        if (!contentTypeHeader) {
            return true;
        }

        return contentTypeHeader.startsWith('text/html')
            || contentTypeHeader.startsWith(XHTML_CONTENT_TYPE);
    }

    /**
     * Applies Html rules to content string.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules}
     *
     * @param content Content string.
     *
     * @returns Modified content string.
     *
     * @throws Re-throws errors from default HTML filtering.
     */
    private applyHtmlRules(content: string): string {
        let mode = /<noscript/i.test(content) ? HtmlParseMode.NoscriptText : HtmlParseMode.Default;
        if (mode === HtmlParseMode.NoscriptText && this.context.contentTypeHeader?.startsWith(XHTML_CONTENT_TYPE)) {
            if (!documentParser.canFilterXhtml(content)) {
                return content;
            }
            mode = HtmlParseMode.Default;
        }

        let events: ApplyCosmeticRuleEvent[];
        let html: string | null;
        try {
            // Only genuine references get a marker. A literal &amp;#x2764; must
            // never be decoded into a heart when the document is serialized.
            const prefix = mode === HtmlParseMode.NoscriptText && content.includes('&#x')
                ? `adg-hex-${nanoid()}-`
                : '';
            if (prefix && content.includes(prefix)) {
                return content;
            }
            const source = prefix ? EntityHandler.escapeEntities(content, prefix) : content;
            const doc = documentParser.parse(source, mode);
            if (!doc) {
                return content;
            }

            const marked = source !== content ? EntityHandler.exposeReferences(doc, prefix) : null;
            events = this.removeHtmlMatches(doc);
            if (!events.length) {
                return content;
            }

            marked?.forEach((value, node) => {
                node.nodeValue = value;
            });
            html = ContentStringFilter.serializeHtml(doc, mode);
            if (html === null) {
                return content;
            }
            if (prefix) {
                html = html.replaceAll(prefix, '&#x');
            }
            if (mode === HtmlParseMode.NoscriptText && !ContentStringFilter.isEquivalentHtml(doc, html, prefix)) {
                return content;
            }
        } catch (error) {
            if (mode === HtmlParseMode.Default) {
                throw error;
            }
            return content;
        }

        events.forEach((event) => this.filteringLog.publishEvent(event));
        return html;
    }

    /**
     * Applies selectors sequentially and defers events until the response is accepted.
     *
     * @param doc Detached response document.
     *
     * @returns Deletion events in rule order.
     */
    private removeHtmlMatches(doc: Document): ApplyCosmeticRuleEvent[] {
        const events: ApplyCosmeticRuleEvent[] = [];
        const deleted: Set<Element> = new Set();

        for (let i = 0; i < this.htmlRules!.length; i += 1) {
            const rule = this.htmlRules![i];
            const selectorList = rule.getHtmlSelectorList();

            if (!selectorList) {
                logger.info(`[tsweb.ContentStringFilter.removeHtmlMatches]: ignoring rule with invalid HTML selector: ${rule.getContent()}`);
                continue;
            }

            const elements = new HtmlRuleSelector(selectorList).getMatchedElements(doc);
            for (let j = 0; j < elements.length; j += 1) {
                const element = elements[j];
                if (element.parentNode && !deleted.has(element)) {
                    element.parentNode.removeChild(element);

                    const {
                        tabId,
                        requestUrl,
                        timestamp,
                        contentType,
                    } = this.context;

                    const ruleType = rule.getType();
                    const { appliedRuleText, originalRuleText } = getRuleTexts(rule, this.engineApi);

                    events.push({
                        type: FilteringEventType.ApplyCosmeticRule,
                        data: {
                            tabId,
                            eventId: nanoid(),
                            element: element.innerHTML,
                            frameUrl: requestUrl,
                            filterId: rule.getFilterListId(),
                            ruleIndex: rule.getIndex(),
                            appliedRuleText,
                            originalRuleText,
                            frameDomain: getDomain(requestUrl) as string,
                            requestType: contentType,
                            timestamp,
                            cssRule: ruleType === CosmeticRuleType.ElementHidingRule
                                    || ruleType === CosmeticRuleType.CssInjectionRule,
                            scriptRule: ruleType === CosmeticRuleType.ScriptletInjectionRule
                                    || ruleType === CosmeticRuleType.JsInjectionRule,
                            contentRule: ruleType === CosmeticRuleType.HtmlFilteringRule,
                        },
                    });

                    deleted.add(element);
                }
            }
        }

        return events;
    }

    /**
     * Serializes the document without escaping raw noscript text or transforming its entities.
     *
     * @param doc Filtered document.
     * @param mode Mode used for the input.
     *
     * @returns Serialized HTML, or null if the literal text cannot be restored unambiguously.
     */
    private static serializeHtml(doc: Document, mode: HtmlParseMode): string | null {
        // Preserve the doctype so the browser uses the same compatibility mode.
        // eslint-disable-next-line no-undef
        const doctype = doc.doctype ? `${new XMLSerializer().serializeToString(doc.doctype)}\r\n` : '';
        const root = doc.documentElement;
        if (mode === HtmlParseMode.Default) {
            // A rule matching the entire document may remove its root.
            return doctype + EntityHandler.revertEntities(root?.outerHTML || '');
        }

        // Keep document comments in order, including those before the doctype.
        const serialize = (): string => Array.from(doc.childNodes, (node) => {
            if (node === root) {
                return root.outerHTML;
            }
            if (node === doc.doctype) {
                return doctype;
            }
            return `<!--${node.nodeValue}-->`;
        }).join('');

        const elements = DocumentParser.getHtmlNoscriptElements(doc);
        if (!elements.length) {
            return serialize();
        }

        const texts = elements.map((element) => element.textContent ?? '');
        const prefix = `adg-${nanoid()}-`;
        let serialized: string;
        try {
            elements.forEach((element, index) => {
                element.textContent = `${prefix}${index}!`;
            });
            serialized = serialize();
        } finally {
            elements.forEach((element, index) => {
                element.textContent = texts[index];
            });
        }

        // nanoid uses only URL-safe characters. A replacement callback keeps dollar
        // sequences literal and never scans the inserted text for more markers.
        const seen = new Set<number>();
        let ambiguous = false;
        const html = serialized.replace(new RegExp(`${prefix}([0-9]+)!`, 'g'), (_, id: string) => {
            const index = Number(id);
            if (seen.has(index) || index >= texts.length || String(index) !== id) {
                ambiguous = true;
                return '';
            }
            seen.add(index);
            return texts[index];
        });

        return !ambiguous && seen.size === texts.length ? html : null;
    }

    /**
     * Compare normalized trees, including template contents which are not child nodes.
     *
     * @param expected Filtered tree.
     * @param actual Tree parsed from the final string.
     *
     * @returns Whether the two trees and all their template contents agree.
     */
    private static equalTrees(expected: Document | DocumentFragment, actual: Document | DocumentFragment): boolean {
        expected.normalize();
        actual.normalize();
        if (!expected.isEqualNode(actual)) {
            return false;
        }

        const templates = actual.querySelectorAll('template');
        return Array.from(expected.querySelectorAll('template')).every((template, index) => (
            !(template instanceof HTMLTemplateElement)
                || ContentStringFilter.equalTrees(template.content, templates[index].content)
        ));
    }

    /**
     * Reparse in the original mode even when the last noscript element was removed.
     *
     * @param doc Filtered document with literal text restored.
     * @param html Final HTML passed to subsequent rules.
     * @param prefix Marker used for numeric references in the filtered tree.
     *
     * @returns Whether reparsing preserves the document and its compatibility mode.
     */
    private static isEquivalentHtml(doc: Document, html: string, prefix: string): boolean {
        // Reuse the same marker so a literal reference rewritten as a numeric one fails the comparison.
        const source = prefix ? EntityHandler.escapeEntities(html, prefix) : html;
        const parsed = documentParser.parse(source, HtmlParseMode.NoscriptText);
        if (!parsed || doc.compatMode !== parsed.compatMode) {
            return false;
        }

        // The HTML parser supplies missing document elements. Discard only empty
        // replacements for elements the rules actually removed, from the inside out.
        for (const key of ['head', 'body', 'documentElement'] as const) {
            const element = parsed[key];
            if (!doc[key] && element && !element.hasAttributes() && !element.hasChildNodes()) {
                element.remove();
            }
        }
        return ContentStringFilter.equalTrees(doc, parsed);
    }

    /**
     * Applies "replace" rules to content string.
     *
     * @param content Content string.
     *
     * @returns Modified content string.
     */
    private applyReplaceRules(content: string): string {
        const appliedRules = [];

        let modifiedContent = content;

        for (let i = 0; i < this.replaceRules!.length; i += 1) {
            const replaceRule = this.replaceRules![i];
            const replaceRuleInfo: RuleInfo = {
                filterId: replaceRule.getFilterListId(),
                ruleIndex: replaceRule.getIndex(),
                ...getRuleTexts(replaceRule, this.engineApi),
            };
            if (replaceRule.isAllowlist()) {
                appliedRules.push(replaceRuleInfo);
            } else {
                const advancedModifier = replaceRule.getAdvancedModifier() as ReplaceModifier;
                modifiedContent = advancedModifier.getApplyFunc()(modifiedContent);
                appliedRules.push(replaceRuleInfo);
            }
        }

        const { tabId, eventId } = this.context;

        if (appliedRules.length > 0) {
            this.filteringLog.publishEvent({
                type: FilteringEventType.ReplaceRuleApply,
                data: {
                    tabId,
                    eventId,
                    rules: appliedRules,
                },
            });
        }

        return modifiedContent;
    }
}
