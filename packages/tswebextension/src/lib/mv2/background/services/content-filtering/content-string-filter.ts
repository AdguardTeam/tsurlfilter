import { CosmeticRuleType } from '@adguard/agtree';
import { type CosmeticRule, type NetworkRule, type ReplaceModifier } from '@adguard/tsurlfilter';

import { type ApplyCosmeticRuleEvent, FilteringEventType, type FilteringLog } from '../../../../common/filtering-log';
import { type RuleInfo } from '../../../../common/rule-info';
import { logger } from '../../../../common/utils/logger';
import { nanoid } from '../../../../common/utils/nanoid';
import { getRuleTexts, type RuleTextProvider } from '../../../../common/utils/rule-text-provider';
import { getDomain } from '../../../../common/utils/url';
import { type RequestContext } from '../../request';

import { documentParser } from './doc-parser';
import { HtmlSerializer } from './html-serializer';
import { HtmlRuleSelector } from './rule/html-rule-selector';

export interface ContentStringFilterInterface {
    /**
     * Applies Html and Replace rules to content string.
     */
    applyRules: (content: string, canEncode?: (value: string) => boolean) => string;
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
     * @param canEncode Checks whether a string can be encoded in the response charset.
     *
     * @returns Modified content string.
     */
    public applyRules(content: string, canEncode?: (value: string) => boolean): string {
        if (this.htmlRules && this.htmlRules.length > 0 && this.isHtmlContentType()) {
            content = this.applyHtmlRules(content, canEncode);
        }

        if (this.replaceRules
            && this.replaceRules.length > 0
            // response content is over 10MB, ignore it
            // AG-41962
            && content.length <= 10 * 1024 * 1024
        ) {
            content = this.applyReplaceRules(content, canEncode);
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
            || contentTypeHeader.startsWith('application/xhtml+xml');
    }

    /**
     * Applies Html rules to content string.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules}
     *
     * @param content Content string.
     * @param canEncode Checks whether a string can be encoded in the response charset.
     *
     * @returns Modified content string.
     */
    private applyHtmlRules(content: string, canEncode?: (value: string) => boolean): string {
        const doc = documentParser.parse(content);

        if (!doc) {
            return content;
        }

        const deleted: Set<Element> = new Set();
        const events: ApplyCosmeticRuleEvent[] = [];

        for (let i = 0; i < this.htmlRules!.length; i += 1) {
            const rule = this.htmlRules![i];
            const selectorList = rule.getHtmlSelectorList();

            if (!selectorList) {
                logger.info(`[tsweb.ContentStringFilter.applyHtmlRules]: ignoring rule with invalid HTML selector: ${rule.getContent()}`);
                continue;
            }

            const elements = new HtmlRuleSelector(selectorList).getMatchedElements(doc);
            for (let j = 0; j < elements.length; j += 1) {
                const element = elements[j];
                if (element.parentNode && doc.contains(element) && !deleted.has(element)) {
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

        if (deleted.size > 0) {
            const serializedHtml = HtmlSerializer.serialize(doc, canEncode);
            if (canEncode && !canEncode(serializedHtml)) {
                logger.warn('[tsweb.ContentStringFilter.applyHtmlRules]: skipping HTML filtering because the result cannot be encoded safely');
                return content;
            }
            events.forEach((event) => this.filteringLog.publishEvent(event));
            return serializedHtml;
        }

        return content;
    }

    /**
     * Applies "replace" rules to content string.
     *
     * @param content Content string.
     * @param canEncode Checks whether a string can be encoded in the response charset.
     *
     * @returns Modified content string.
     */
    private applyReplaceRules(content: string, canEncode?: (value: string) => boolean): string {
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

        if (modifiedContent !== content && canEncode && !canEncode(modifiedContent)) {
            logger.warn('[tsweb.ContentStringFilter.applyReplaceRules]: skipping replacement because the result cannot be encoded safely');
            return content;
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
