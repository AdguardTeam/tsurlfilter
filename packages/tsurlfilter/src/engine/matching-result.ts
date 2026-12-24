import { type CookieModifier } from '../modifiers/cookie-modifier';
import { type HttpHeadersItem } from '../modifiers/header-modifier';
import { type RedirectModifier } from '../modifiers/redirect-modifier';
import { STEALTH_MODE_FILTER_ID, StealthOptionName } from '../modifiers/stealth-modifier';
import { RequestType } from '../request-type';
import {
    type NetworkRule,
    NetworkRuleOption,
    resolveOwnWrittenText,
    type WrittenRuleTextResolver,
} from '../rules/network-rule';
import { logger } from '../utils/logger';

import { CosmeticOption } from './cosmetic-option';

/**
 * MatchingResult contains all the rules matching a web request, and provides methods
 * that define how a web request should be processed.
 */
export class MatchingResult {
    /**
     * BasicRule - a rule matching the request.
     * It could lead to one of the following:
     * block the request
     * unblock the request (a regular allowlist rule or a document-level allowlist rule)
     * modify the way cosmetic rules work for this request
     * modify the response (see $redirect rules).
     */
    public readonly basicRule: NetworkRule | null;

    /**
     * Rule matching the request's referrer and having one of the following modifiers:
     * - $document — this one basically disables everything;
     * - $urlblock — disables network-level rules (not cosmetic);
     * - $genericblock — disables generic network-level rules.
     *
     * Other document-level modifiers like $jsinject or $content will be ignored here as they don't do anything.
     */
    public documentRule: NetworkRule | null;

    /**
     * Set of rules modifying the response's content-security-policy
     * See $csp modifier.
     */
    public readonly cspRules: NetworkRule[] | null;

    /**
     * Set of rules modifying the request's and response's cookies
     * See $cookie modifier.
     */
    public readonly cookieRules: NetworkRule[] | null;

    /**
     * Set of rules modifying the response's content
     * See $replace modifier.
     */
    public readonly replaceRules: NetworkRule[] | null;

    /**
     * Set of rules modifying the request URL.
     * See $urltransform modifier.
     *
     * Note: $urltransform rules should be applied BEFORE $removeparam rules
     * by the consumer (e.g. tswebextension).
     */
    public readonly urlTransformRules: NetworkRule[] | null;

    /**
     * Set of rules redirecting request
     * See $redirect and $redirect-rule modifiers.
     */
    public readonly redirectRules: NetworkRule[] | null;

    /**
     * RemoveParam rules - a set of rules modifying url query parameters
     * See $removeparam modifier.
     */
    public readonly removeParamRules: NetworkRule[] | null;

    /**
     * RemoveHeader rules - a set of rules modifying headers
     * See $removeheader modifier.
     */
    public readonly removeHeaderRules: NetworkRule[] | null;

    /**
     * Permissions rules - a set of rules modifying permissions policy
     * See $permissions modifier.
     */
    public readonly permissionsRules: NetworkRule[] | null;

    /**
     * Headers rules - a set of rules for blocking rules by headers.
     */
    public readonly headerRules: NetworkRule[] | null;

    /**
     * Stealth rules - a set of allowlist rules with $stealth modifier,
     * that negates stealth mode features.
     *
     * Note that the stealth rule can be received from both rules and sourceRules.
     *
     * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#stealth-modifier}
     */
    public readonly stealthRules: NetworkRule[] | null;

    /**
     * CosmeticExceptionRule - a rule that disables cosmetic rules for the document or subdocument.
     * It is moved to it's own filed to not interfere with applying network blocking rules.
     */
    public readonly cosmeticExceptionRule: NetworkRule | null;

    /**
     * PopupRule - the highest priority matched $popup rule.
     * Document-level rules (`$all`, `$popup,document`) never enter this
     * slot, they stay in the basic rules, so a rule in this slot can
     * block the popup only by closing its tab, never by showing a
     * blocking page.
     * We should store it separately from other rules, because $popup
     * has an intersection by use cases with $all, which is stored
     * as a basic rule.
     *
     * @see {@link MatchingResult.getPopupRule} for the consumer contract.
     * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#popup-modifier}
     */
    private popupRule: NetworkRule | null;

    /**
     * Highest-priority allowlist rule with `$urlblock` among the matched rules
     * and the source rule. A higher-priority allowlist without `$urlblock` can
     * take the `basicRule` slot, so this rule is stored separately to keep the
     * document-wide allowlist reachable.
     */
    private urlblockAllowlistRule: NetworkRule | null;

    /**
     * Highest-priority document-wide allowlist rule that skipped a blocking rule
     * it outranks. Reported by `getBasicResult()` when the frame rule alone does
     * not explain why the request was allowed.
     */
    private skippedByAllowlistRule: NetworkRule | null;

    /**
     * Creates an instance of the MatchingResult struct and fills it with the rules.
     *
     * @param rules A list of network rules that match the request.
     * @param sourceRule A rule that matches the document that is a source
     * of the request, i.e. document-level exclusions.
     * @param resolveText Resolves the text of a rule as written in the filter list,
     * since indexed rules do not keep it.
     * @param sourceDocumentAllowlistRules Optional document-wide allowlist rules
     * that a higher-priority or cosmetic frame rule hides. A `$urlblock` rule
     * among them disables the blocking rules it outranks and the `$cookie`,
     * `$removeparam`, `$removeheader` and `$urltransform` rules; a
     * `$genericblock` rule disables only the generic blocking rules it
     * outranks. Other modifiers, e.g. `$csp` and `$permissions`, are not
     * affected.
     */
    constructor(
        rules: NetworkRule[],
        sourceRule: NetworkRule | null,
        resolveText: WrittenRuleTextResolver = resolveOwnWrittenText,
        sourceDocumentAllowlistRules: NetworkRule[] = [],
    ) {
        this.basicRule = null;
        this.documentRule = null;
        this.cspRules = null;
        this.cookieRules = null;
        this.replaceRules = null;
        this.urlTransformRules = null;
        this.removeParamRules = null;
        this.removeHeaderRules = null;
        this.redirectRules = null;
        this.stealthRules = null;
        this.permissionsRules = null;
        this.headerRules = null;
        this.popupRule = null;
        this.cosmeticExceptionRule = null;
        this.urlblockAllowlistRule = null;
        this.skippedByAllowlistRule = null;

        // eslint-disable-next-line no-param-reassign
        rules = MatchingResult.removeBadfilterRules(rules, resolveText);

        if (sourceRule) {
            this.documentRule = sourceRule;
        }

        if (MatchingResult.isUrlblockAllowlistRule(sourceRule)) {
            this.urlblockAllowlistRule = sourceRule;
        }

        sourceDocumentAllowlistRules.forEach((rule) => {
            if (MatchingResult.isUrlblockAllowlistRule(rule)) {
                this.urlblockAllowlistRule = MatchingResult.pickWithHigherPriority(
                    this.urlblockAllowlistRule,
                    rule,
                );
            }
        });

        const documentAllowlistRules = [this.documentRule, ...sourceDocumentAllowlistRules]
            .filter((rule): rule is NetworkRule => !!rule);

        // Iterate through the list of rules and fill the MatchingResult
        for (const rule of rules) {
            if (MatchingResult.isUrlblockAllowlistRule(rule)) {
                this.urlblockAllowlistRule = MatchingResult
                    .pickWithHigherPriority(this.urlblockAllowlistRule, rule);
            }

            if (rule.hasCosmeticOption()) {
                this.cosmeticExceptionRule = MatchingResult
                    .pickWithHigherPriority(this.cosmeticExceptionRule, rule);

                /**
                 * Some rules include both cosmetic options and network modifiers,
                 * and affect both network and cosmetic engines matching.
                 *
                 * Such rules should also compete for `basicRule` slot down below,
                 * e.g `@@||example.org$document` and `@@||nhk.or.jp^$content`.
                 *
                 * Cosmetic options rules that don't contain such modifiers should only affect cosmetic engine.
                 */
                if (!rule.isOptionEnabled(NetworkRuleOption.Urlblock)
                    && !rule.isOptionEnabled(NetworkRuleOption.Genericblock)
                    && !rule.isOptionEnabled(NetworkRuleOption.Content)
                ) {
                    continue;
                }
            }
            if (rule.isOptionEnabled(NetworkRuleOption.Cookie)) {
                (this.cookieRules ??= []).push(rule);
                continue;
            }
            if (rule.isOptionEnabled(NetworkRuleOption.Replace)) {
                (this.replaceRules ??= []).push(rule);
                continue;
            }
            if (rule.isOptionEnabled(NetworkRuleOption.Urltransform)) {
                (this.urlTransformRules ??= []).push(rule);
                continue;
            }
            if (rule.isOptionEnabled(NetworkRuleOption.RemoveParam)) {
                (this.removeParamRules ??= []).push(rule);
                continue;
            }
            if (rule.isOptionEnabled(NetworkRuleOption.RemoveHeader)) {
                (this.removeHeaderRules ??= []).push(rule);
                continue;
            }
            if (rule.isOptionEnabled(NetworkRuleOption.Redirect)) {
                (this.redirectRules ??= []).push(rule);
                continue;
            }
            if (rule.isOptionEnabled(NetworkRuleOption.Csp)) {
                (this.cspRules ??= []).push(rule);
                continue;
            }
            if (rule.isOptionEnabled(NetworkRuleOption.Stealth)) {
                (this.stealthRules ??= []).push(rule);
                continue;
            }

            if (rule.isOptionEnabled(NetworkRuleOption.Permissions)) {
                (this.permissionsRules ??= []).push(rule);
                continue;
            }

            if (rule.isOptionEnabled(NetworkRuleOption.Header)) {
                (this.headerRules ??= []).push(rule);
                continue;
            }
            if (rule.isOptionEnabled(NetworkRuleOption.Popup)
                // This check needed to split $all rules from $popup rules
                && !MatchingResult.isDocumentRule(rule)) {
                // A single-rule slot: the highest priority rule wins, so
                // `@@||x.com^$popup,important` beats `||x.com^$popup` regardless
                // of the filter list order.
                // Rules of equal priority keep the first matched one.
                this.popupRule = MatchingResult.pickWithHigherPriority(this.popupRule, rule);
                continue;
            }

            // Check blocking rules against $genericblock / $urlblock
            const blockingAllowlistRule = !rule.isAllowlist()
                ? MatchingResult.findBlockingDocumentAllowlist(rule, documentAllowlistRules)
                : null;
            if (blockingAllowlistRule) {
                this.skippedByAllowlistRule = MatchingResult.pickWithHigherPriority(
                    this.skippedByAllowlistRule,
                    blockingAllowlistRule,
                );
                continue;
            }

            this.basicRule = MatchingResult.pickWithHigherPriority(this.basicRule, rule);
        }
    }

    /**
     * Picks the rule to keep in a single-rule slot.
     *
     * Five slots keep exactly one rule and therefore compare priorities on
     * insert: `basicRule`, `cosmeticExceptionRule`, `popupRule`,
     * `urlblockAllowlistRule` and `skippedByAllowlistRule`. `getStealthRule()`
     * uses the same comparison to select one of the `stealthRules`. Without
     * the comparison the winner would be the last matched rule, i.e. the
     * result would depend on the order of rules in the filter lists. Slots
     * that keep an array select their rules in the getters.
     *
     * @param current Rule currently picked.
     * @param candidate Rule matched for the same request.
     *
     * @returns The rule with the higher priority.
     */
    private static pickWithHigherPriority(current: NetworkRule | null, candidate: NetworkRule): NetworkRule {
        if (!current || candidate.isHigherPriority(current)) {
            return candidate;
        }

        return current;
    }

    /**
     * Returns the popup rule.
     *
     * It can be either a blocking rule or an allowlist rule, so consumers
     * must check `isAllowlist()` before closing the tab.
     * The slot holds the highest priority matched `$popup` rule, so a
     * plain allowlist rule loses to an `$important` blocking one.
     * An allowlist rule here does not guarantee that the popup stays
     * open: a document-level blocking rule (`$all`, `$popup,document`)
     * can still close it.
     * A blocking rule here does not guarantee that the tab closes: the
     * popup stays open when the basic result is a document-level
     * exception (e.g. `$document`), but an `$important` document-level
     * blocker outprioritizes such an exception.
     *
     * @returns The popup rule or null if not found.
     */
    public getPopupRule(): NetworkRule | null {
        return this.popupRule;
    }

    /**
     * GetBasicResult returns a rule that should be applied to the web request.
     *
     * Possible outcomes are:
     * - returns nil -- allow the request;
     * - returns an allowlist rule -- allow the request;
     * - returns a blocking rule -- block the request;
     * - returns a redirect rule -- redirect the request.
     *
     * @returns Basic result rule.
     */
    public getBasicResult(): NetworkRule | null {
        let basic = this.basicRule;

        if (!basic) {
            // Only document-level frame rule would be returned as a basic result,
            // cause only those rules could block or modify page sub-requests.
            // Other frame rules (generichide, elemhide etc) will be used in getCosmeticOption function.
            if (this.documentRule && this.documentRule.isDocumentLevelAllowlistRule()) {
                basic = this.documentRule;
            }
        }

        // https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#replace-modifier
        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#priority-category-extra
        // $replace rules have a higher priority than other basic rules (including exception rules).
        // So if a request corresponds to two different rules one of which has the $replace modifier,
        // this rule will be applied.
        if (this.replaceRules) {
            const isReplaceOrContent = basic?.isOptionEnabled(NetworkRuleOption.Replace)
                || basic?.isOptionEnabled(NetworkRuleOption.Content);
            // If basic rule is an exception with $replace or $content modifier,
            // then basic rule will disable $replace rules.
            if (basic?.isAllowlist() && isReplaceOrContent) {
                return basic;
            }

            // Otherwise null is returned to allow the request, because we need
            // to get response first to then apply the $replace rules to
            // the response.
            return null;
        }

        // Redirect rules have a high priority
        // https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#redirect-modifier
        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#priority-category-6
        const redirectRule = this.getRedirectRule();
        if (redirectRule && (!basic || !basic.isHigherPriority(redirectRule))) {
            return redirectRule;
        }

        // When no blocking rule decided the request, report the hidden
        // document-wide allowlist that skipped it, so the filtering log shows
        // the rule that actually allowed the request.
        if (!this.basicRule && this.skippedByAllowlistRule) {
            basic = this.skippedByAllowlistRule;
        }

        if (!basic) {
            basic = this.popupRule;
        }

        // A cosmetic exception (`$elemhide`, `$generichide`, `$specifichide`,
        // `$jsinject`) only disables cosmetic rules: it must not allow, block,
        // redirect or replace a request that a network rule has already decided.
        // It is reported only when no network rule decides the request, and
        // instead of a plain allowlist rule it outranks, so that the filtering
        // log keeps showing it.
        //
        // A document-level allowlist (`$document`, `$urlblock`, `$genericblock`,
        // `$content`) stays the basic result: `isFilteringDisabled()` of the
        // frame's sub-requests depends on it.
        if (this.cosmeticExceptionRule
            && (!basic
                || (basic.isAllowlist()
                    && !basic.isDocumentLevelAllowlistRule()
                    && this.cosmeticExceptionRule.isHigherPriority(basic)))) {
            return this.cosmeticExceptionRule;
        }

        return basic;
    }

    /**
     * Returns a rule that should block a document request.
     *
     * @returns Document blocking rule if any, null otherwise.
     */
    public getDocumentBlockingResult(): NetworkRule | null {
        if (!this.basicRule || this.basicRule.isDocumentLevelAllowlistRule()) {
            return null;
        }

        // Document-level blocking rules are the only ones that can block 'document' requests
        if (MatchingResult.isDocumentRule(this.basicRule)) {
            return this.basicRule;
        }

        return null;
    }

    /**
     * Returns a single stealth rule corresponding to the given option.
     * If no option is given, returns a rule that disables stealth completely if any.
     * If several rules match, returns the highest-priority one, keeping the first
     * matched rule on equal priority.
     *
     * @param stealthOption Stealth option name.
     *
     * @returns Stealth rule or null.
     */
    public getStealthRule(stealthOption?: StealthOptionName): NetworkRule | null {
        if (!this.stealthRules) {
            return null;
        }

        let result: NetworkRule | null = null;

        for (const rule of this.stealthRules) {
            const stealthModifier = rule.getStealthModifier();
            if (!stealthModifier) {
                logger.debug(`[tsurl.MatchingResult.getStealthRule]: stealth rule without stealth modifier: ${rule}`);
                continue;
            }

            const matches = stealthOption
                ? stealthModifier.hasStealthOption(stealthOption)
                // $stealth rules without values are globally disabling stealth mode
                : stealthModifier.isValueless();

            if (matches) {
                result = MatchingResult.pickWithHigherPriority(result, rule);
            }
        }

        return result;
    }

    /**
     * Returns a single rule with $header modifier,
     * that should be applied to the web request, if any.
     *
     * Function is intended to be called on onHeadersReceived event as an alternative to getBasicResult,
     * it returns only a blocking or allowlist rule without modifiers which could modify the request.
     * Request modifying rules with $header modifier are handled in a corresponding service.
     *
     * TODO: filterAdvancedModifierRules may not be optimal for sorting rules with $header modifier,
     * as $header is not an advanced modifier.
     *
     * @param responseHeaders Response headers.
     *
     * @returns Header result rule or null.
     */
    public getResponseHeadersResult(responseHeaders: HttpHeadersItem[] | undefined): NetworkRule | null {
        if (!responseHeaders || responseHeaders.length === 0) {
            return null;
        }

        const { basicRule, documentRule } = this;
        let { headerRules } = this;

        if (!headerRules) {
            return null;
        }

        if (!basicRule) {
            if (documentRule && documentRule.isDocumentLevelAllowlistRule()) {
                return null;
            }
        } else if (basicRule.isAllowlist()) {
            return null;
        }

        headerRules = headerRules.filter((rule) => rule.matchResponseHeaders(responseHeaders));

        // Handle allowlist rules with $header modifier,
        // filtering out blocking rules which are allowlisted
        const rules = MatchingResult.filterAdvancedModifierRules(
            headerRules,
            (bRule) => ((aRule): boolean => {
                const bHeaderData = bRule.getHeaderModifierMatcher();
                const aHeaderData = aRule.getHeaderModifierMatcher();
                return bHeaderData?.header === aHeaderData?.header
                    && bHeaderData?.value?.toString() === aHeaderData?.value?.toString();
            }),
        );

        return MatchingResult.getHighestPriorityRule(rules);
    }

    /**
     * Returns a bit-flag with the list of cosmetic options.
     *
     * @returns Cosmetic option mask.
     */
    public getCosmeticOption(): CosmeticOption {
        const { basicRule, documentRule, cosmeticExceptionRule } = this;

        let rule = cosmeticExceptionRule || basicRule;

        // We choose a non-empty rule and the one of the two with the higher
        // priority in order to accurately calculate cosmetic options.
        if ((!rule && documentRule) || (rule && documentRule?.isHigherPriority(rule))) {
            rule = documentRule;
        }

        if (!rule || !rule.isAllowlist()) {
            return CosmeticOption.CosmeticOptionAll;
        }

        let option = CosmeticOption.CosmeticOptionAll;

        if (rule.isOptionEnabled(NetworkRuleOption.Elemhide)) {
            option ^= CosmeticOption.CosmeticOptionGenericCSS;
            option ^= CosmeticOption.CosmeticOptionSpecificCSS;
        }

        if (rule.isOptionEnabled(NetworkRuleOption.Generichide)) {
            option ^= CosmeticOption.CosmeticOptionGenericCSS;
        }

        if (rule.isOptionEnabled(NetworkRuleOption.Specifichide)) {
            option ^= CosmeticOption.CosmeticOptionSpecificCSS;
        }

        if (rule.isOptionEnabled(NetworkRuleOption.Jsinject)) {
            option ^= CosmeticOption.CosmeticOptionJS;
        }

        if (rule.isOptionEnabled(NetworkRuleOption.Content)) {
            option ^= CosmeticOption.CosmeticOptionHtml;
        }

        return option;
    }

    /**
     * Return an array of replace rules.
     *
     * @returns An array of replace rules.
     */
    public getReplaceRules(): NetworkRule[] {
        if (!this.replaceRules) {
            return [];
        }

        // TODO: Look up for allowlist $content rule

        return MatchingResult.filterAdvancedModifierRules(
            this.replaceRules,
            (rule) => ((x): boolean => x.getAdvancedModifierValue() === rule.getAdvancedModifierValue()),
        );
    }

    /**
     * Returns an array of urltransform rules.
     *
     * Rules that a document-wide allowlist rule outranks are excluded.
     *
     * Note: $urltransform rules should be applied BEFORE $removeparam rules
     * by the consumer (e.g. tswebextension).
     *
     * @returns An array of urltransform rules.
     */
    public getUrlTransformRules(): NetworkRule[] {
        if (!this.urlTransformRules) {
            return [];
        }

        return MatchingResult.filterAdvancedModifierRules(
            MatchingResult.excludeOutrankedByDocumentAllowlist(
                this.urlTransformRules,
                this.urlblockAllowlistRule,
            ),
            (rule) => ((x): boolean => x.getAdvancedModifierValue() === rule.getAdvancedModifierValue()),
        );
    }

    /**
     * Filters array of rules according to allowlist rules contained.
     * Empty advanced modifier allowlists everything.
     *
     * This function result will be called for testing if rule `x` allowlists rule `r`.
     *
     * @param rules Array of rules.
     * @param allowlistPredicate Allowlist criteria.
     *
     * @returns Filtered array of rules.
     */
    private static filterAdvancedModifierRules(
        rules: NetworkRule[],
        allowlistPredicate: (r: NetworkRule) => ((x: NetworkRule) => boolean),
    ): NetworkRule[] {
        const blockingRules: NetworkRule[] = [];
        const allowlistRules: NetworkRule[] = [];

        for (const rule of rules) {
            if (rule.isAllowlist()) {
                allowlistRules.push(rule);
            } else {
                blockingRules.push(rule);
            }
        }

        if (blockingRules.length === 0) {
            return [];
        }

        if (allowlistRules.length === 0) {
            return blockingRules;
        }

        const allowlistRuleWithEmptyOption = allowlistRules
            .find((allowlistRule) => allowlistRule.getAdvancedModifierValue() === '');

        const result: NetworkRule[] = [];
        blockingRules.forEach((blockRule) => {
            if (allowlistRuleWithEmptyOption
                && !blockRule.isHigherPriority(allowlistRuleWithEmptyOption)) {
                result.push(allowlistRuleWithEmptyOption);
                return;
            }

            const allowlistingRule = allowlistRules.find((a) => {
                return !blockRule.isHigherPriority(a) && allowlistPredicate.call(this, blockRule)(a);
            });

            if (allowlistingRule) {
                result.push(allowlistingRule);
            } else {
                result.push(blockRule);
            }
        });

        return result.filter((item, pos) => result.indexOf(item) === pos);
    }

    /**
     * Returns an array of csp rules.
     *
     * @returns An array of csp rules.
     */
    public getCspRules(): NetworkRule[] {
        if (!this.cspRules) {
            return [];
        }

        const blockingRules: NetworkRule[] = [];
        const allowlistedRulesByDirective = new Map<string, NetworkRule>();

        for (const rule of this.cspRules) {
            if (rule.isAllowlist()) {
                if (!rule.getAdvancedModifierValue()) { // Global allowlist rule
                    return [rule];
                }

                MatchingResult.putWithPriority(rule, undefined, allowlistedRulesByDirective);
            } else {
                blockingRules.push(rule);
            }
        }

        const rulesByDirective = new Map<string, NetworkRule>();

        // Collect allowlist and blocking CSP rules in one array
        blockingRules.forEach((rule) => {
            if (rule.getAdvancedModifierValue()) {
                const allowlistRule = allowlistedRulesByDirective.get(rule.getAdvancedModifierValue()!);
                MatchingResult.putWithPriority(rule, allowlistRule, rulesByDirective);
            }
        });

        return Array.from(rulesByDirective.values());
    }

    /**
     * Checks if a network rule is sub document rule.
     *
     * @param rule Rule to check.
     *
     * @returns `true` if the rule is sub document rule.
     */
    private static isSubDocumentRule(rule: NetworkRule): boolean {
        return (rule.getPermittedRequestTypes() & RequestType.SubDocument) === RequestType.SubDocument;
    }

    /**
     * Checks if a network rule is document rule.
     *
     * @param rule Rule to check.
     *
     * @returns True if the rule is document rule, false otherwise.
     */
    private static isDocumentRule(rule: NetworkRule): boolean {
        return (rule.getPermittedRequestTypes() & RequestType.Document) === RequestType.Document;
    }

    /**
     * Returns an array of permission policy rules.
     *
     * @returns An array of permission policy rules.
     */
    public getPermissionsPolicyRules(): NetworkRule[] {
        if (!this.permissionsRules) {
            return [];
        }

        const allowlistRules: NetworkRule[] = [];
        const blockingRules: NetworkRule[] = [];

        let globalAllowlistRule: NetworkRule | null = null;
        let globalSubDocAllowlistRule: NetworkRule | null = null;

        for (let i = 0; i < this.permissionsRules.length; i += 1) {
            const rule = this.permissionsRules[i];

            if (rule.isAllowlist()) {
                // Global allowlist rule, where $permissions modifier doesn't have a value
                if (!rule.getAdvancedModifierValue()) {
                    if (MatchingResult.isSubDocumentRule(rule)) {
                        if (!globalSubDocAllowlistRule) {
                            // e.g. @@||example.com^$subdocument,permissions
                            globalSubDocAllowlistRule = rule;
                        }
                    } else if (!globalAllowlistRule) {
                        // e.g. @@||example.com^$permissions
                        globalAllowlistRule = rule;
                    }
                } else {
                    allowlistRules.push(rule);
                }
            } else {
                blockingRules.push(rule);
            }
        }

        if (globalAllowlistRule) {
            return [globalAllowlistRule];
        }

        const result: Set<NetworkRule> = new Set();

        blockingRules.forEach((rule) => {
            if (MatchingResult.isSubDocumentRule(rule) && globalSubDocAllowlistRule) {
                result.add(globalSubDocAllowlistRule);
                return;
            }

            const allowlistRule = allowlistRules.find(
                (a) => !rule.isHigherPriority(a) && rule.getAdvancedModifierValue() === a.getAdvancedModifierValue()
                && MatchingResult.isSubDocumentRule(a) === MatchingResult.isSubDocumentRule(rule),
            );

            if (allowlistRule) {
                result.add(allowlistRule);
            } else {
                result.add(rule);
            }
        });

        return Array.from(result);
    }

    /**
     * Returns a redirect rule or null if redirect rules are empty.
     * $redirect-rule is only returned if there's a blocking rule also matching
     * this request.
     *
     * @returns Redirect rule or null if not found.
     */
    private getRedirectRule(): NetworkRule | null {
        if (!this.redirectRules) {
            return null;
        }

        // Apply allowlist $redirect rules.
        let result = MatchingResult.filterAdvancedModifierRules(
            this.redirectRules,
            (rule) => ((x): boolean => x.getAdvancedModifierValue() === rule.getAdvancedModifierValue()),
        );

        // Filters only not allowlist rules.
        result = result.filter((r) => !r.isAllowlist());

        // Splits $redirect and $redirect-rule into separate arrays.
        const conditionalRedirectRules: NetworkRule[] = [];
        const allWeatherRedirectRules: NetworkRule[] = [];
        result.forEach((rule) => {
            const redirectModifier = rule.getAdvancedModifier() as RedirectModifier;
            if (redirectModifier.isRedirectingOnlyBlocked) {
                conditionalRedirectRules.push(rule);
            } else {
                allWeatherRedirectRules.push(rule);
            }
        });

        if (allWeatherRedirectRules.length > 0) {
            return MatchingResult.getHighestPriorityRule(allWeatherRedirectRules);
        }

        if (conditionalRedirectRules.length > 0 && this.basicRule && !this.basicRule.isAllowlist()) {
            return MatchingResult.getHighestPriorityRule(conditionalRedirectRules);
        }

        return null;
    }

    /**
     * Returns an array of cookie rules.
     *
     * A document-wide allowlist rule (`$urlblock` or `$document`) disables all
     * cookie rules, including `$important` cookie rules.
     *
     * @returns An array of cookie rules.
     */
    public getCookieRules(): NetworkRule[] {
        if (!this.cookieRules) {
            return [];
        }

        if (this.urlblockAllowlistRule) {
            return [];
        }

        const allowlistPredicate = (rule: NetworkRule) => (
            (allowlistRule: NetworkRule): boolean => {
                const allowlistRuleCookieModifier = allowlistRule.getAdvancedModifier() as CookieModifier;
                const ruleCookieModifier = rule.getAdvancedModifier() as CookieModifier;

                if (allowlistRule.getAdvancedModifierValue() === rule.getAdvancedModifierValue()) {
                    return true;
                }

                // Matches by cookie name
                if (allowlistRuleCookieModifier.matches(ruleCookieModifier.getCookieName())) {
                    return true;
                }

                return false;
            }
        );

        const stealthDisablesAll = !!this.getStealthRule();
        const thirdPartyCookiesDisabled = stealthDisablesAll
            || !!this.getStealthRule(StealthOptionName.ThirdPartyCookies);
        const firstPartyCookiesDisabled = stealthDisablesAll
            || !!this.getStealthRule(StealthOptionName.FirstPartyCookies);

        let filtered = MatchingResult.filterAdvancedModifierRules(this.cookieRules, allowlistPredicate);

        // Cookie rule may also be disabled by a valueless $stealth rule or a stealth rule
        // with corresponding `1p-cookie` or `3p-cookie` value
        // If corresponding $stealth rule is found, such cookie rule does not get into resulting array
        filtered = filtered.filter((cookieRule) => {
            if (cookieRule.getFilterListId() !== STEALTH_MODE_FILTER_ID) {
                return true;
            }

            if (cookieRule.isOptionEnabled(NetworkRuleOption.ThirdParty)) {
                return !thirdPartyCookiesDisabled;
            }

            return !firstPartyCookiesDisabled;
        });

        return filtered.concat([...this.cookieRules.filter((r) => r.isAllowlist())]);
    }

    /**
     * Finds the highest-priority document-wide allowlist rule that disables
     * the blocking rule.
     *
     * @param rule Blocking rule to check.
     * @param documentAllowlistRules Document-wide allowlist rules of the match.
     *
     * @returns The allowlist rule that skips the blocking rule, or null.
     */
    private static findBlockingDocumentAllowlist(
        rule: NetworkRule,
        documentAllowlistRules: NetworkRule[],
    ): NetworkRule | null {
        let result: NetworkRule | null = null;

        for (const allowlistRule of documentAllowlistRules) {
            if (!allowlistRule.isHigherPriority(rule)) {
                continue;
            }

            const blocks = allowlistRule.isOptionEnabled(NetworkRuleOption.Urlblock)
                || (allowlistRule.isOptionEnabled(NetworkRuleOption.Genericblock)
                    && rule.isGeneric());
            if (blocks) {
                result = MatchingResult.pickWithHigherPriority(result, allowlistRule);
            }
        }

        return result;
    }

    /**
     * Checks if the rule is an allowlist rule with `$urlblock`, which disables
     * network filtering for the whole document while cosmetic filtering stays
     * on.
     *
     * @param rule Rule to check.
     *
     * @returns True if the rule disables network filtering for the whole document.
     */
    private static isUrlblockAllowlistRule(rule: NetworkRule | null): rule is NetworkRule {
        return !!rule
            && rule.isAllowlist()
            && rule.isOptionEnabled(NetworkRuleOption.Urlblock);
    }

    /**
     * Removes the rules that a document-wide allowlist rule outranks. A rule
     * with `$important` that outranks the allowlist still applies.
     *
     * @param rules Rules to filter.
     * @param allowlistCandidate Highest-priority `$urlblock` allowlist rule
     * of the matching result, not necessarily the basic rule.
     *
     * @returns Rules that are not outranked by the document-wide allowlist rule.
     */
    private static excludeOutrankedByDocumentAllowlist(
        rules: NetworkRule[],
        allowlistCandidate: NetworkRule | null,
    ): NetworkRule[] {
        if (!allowlistCandidate) {
            return rules;
        }

        return rules.filter((rule) => !allowlistCandidate.isHigherPriority(rule));
    }

    /**
     * Returns an array of removeparam rules.
     *
     * @returns Array of removeparam rules.
     */
    public getRemoveParamRules(): NetworkRule[] {
        if (!this.removeParamRules) {
            return [];
        }

        return MatchingResult.filterAdvancedModifierRules(
            MatchingResult.excludeOutrankedByDocumentAllowlist(
                this.removeParamRules,
                this.urlblockAllowlistRule,
            ),
            // eslint-disable-next-line arrow-body-style
            (rule) => ((x): boolean => {
                return x.isHigherPriority(rule) && x.getAdvancedModifierValue() === rule.getAdvancedModifierValue();
            }),
        );
    }

    /**
     * Returns an array of removeheader rules.
     *
     * @returns An array of removeheader rules.
     */
    public getRemoveHeaderRules(): NetworkRule[] {
        if (!this.removeHeaderRules) {
            return [];
        }

        return MatchingResult.filterAdvancedModifierRules(
            MatchingResult.excludeOutrankedByDocumentAllowlist(
                this.removeHeaderRules,
                this.urlblockAllowlistRule,
            ),
            (rule) => ((x): boolean => x.getAdvancedModifierValue() === rule.getAdvancedModifierValue()),
        );
    }

    /**
     * Decides which rule should be put into the given map.
     * Compares priorities of the two given rules with the equal CSP directive and the rule that may already in the map.
     *
     * @param rule CSP rule (not null).
     * @param allowlistRule CSP allowlist rule (may be null).
     * @param map Rules mapped by csp directive.
     */
    // eslint-disable-next-line max-len
    private static putWithPriority(rule: NetworkRule, allowlistRule: NetworkRule | undefined, map: Map<string, NetworkRule>): void {
        const cspDirective = rule.getAdvancedModifierValue();
        const currentRule = cspDirective ? map.get(cspDirective) : null;

        let newRule = rule;
        if (currentRule && !rule.isHigherPriority(currentRule)) {
            newRule = currentRule;
        }

        if (allowlistRule && allowlistRule.isHigherPriority(newRule)) {
            newRule = allowlistRule;
        }

        map.set(cspDirective!, newRule);
    }

    /**
     * Looks if there are any matching $badfilter rules and removes
     * matching bad filters from the array (see the $badfilter description for more info).
     *
     * @param rules Rules to filter.
     * @param resolveText Resolves the text of a rule as written in the filter list,
     *   since indexed rules do not keep it.
     *
     * @returns Filtered rules.
     */
    public static removeBadfilterRules(
        rules: NetworkRule[],
        resolveText: WrittenRuleTextResolver = resolveOwnWrittenText,
    ): NetworkRule[] {
        const badfilterRules: NetworkRule[] = [];
        for (const rule of rules) {
            if (rule.isOptionEnabled(NetworkRuleOption.Badfilter)) {
                badfilterRules.push(rule);
            }
        }

        if (badfilterRules.length > 0) {
            return rules.filter((rule) => {
                if (rule.isOptionEnabled(NetworkRuleOption.Badfilter)) {
                    return false;
                }

                const isRuleNegated = badfilterRules.some((badfilter) => badfilter.negatesBadfilter(rule, resolveText));

                return !isRuleNegated;
            });
        }

        return rules;
    }

    /**
     * Returns the highest priority rule from the given array.
     * Keeps the first rule on equal priority and does not modify the array.
     *
     * @param rules Array of network rules.
     *
     * @returns Highest priority rule or null if the array is empty.
     */
    public static getHighestPriorityRule(rules: NetworkRule[]): NetworkRule | null {
        let result: NetworkRule | null = null;

        for (const rule of rules) {
            result = MatchingResult.pickWithHigherPriority(result, rule);
        }

        return result;
    }
}
