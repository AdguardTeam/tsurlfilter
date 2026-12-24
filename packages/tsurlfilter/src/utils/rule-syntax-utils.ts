import { getHostname } from 'tldts';

import { type AnyRule, RuleCategory } from '@adguard/agtree';
import { RawRuleConverter } from '@adguard/agtree/converter';
import { getErrorMessage } from '@adguard/logger';

import { COMMA_SEPARATOR, DomainModifier, PIPE_SEPARATOR } from '../modifiers/domain-modifier';
import { CosmeticRule } from '../rules/cosmetic-rule';
import { NetworkRule } from '../rules/network-rule';
import { RuleFactory } from '../rules/rule-factory';
import { sharedRuleParser } from '../rules/shared-parser';

import { logger } from './logger';

/**
 * Names of the modifier that limits a rule to domains.
 */
const DOMAIN_MODIFIER_NAMES = new Set(['domain', 'from']);

/**
 * Module with miscellaneous syntax utils exposed in API.
 */
export class RuleSyntaxUtils {
    /**
     * Dummy filter ID.
     */
    private static DUMMY_FILTER_ID = 0;

    /**
     * Gets the permitted domains of a rule in any syntax.
     *
     * @param ruleText Rule text.
     *
     * @returns Permitted domains of the rules that AdGuard loads for this text, or
     * the domains in the text if there are none. A user can also have rules that do
     * not work, and `example.com##^responseheader(a)` has its domain in the pattern
     * of the converted rule.
     */
    private static getPermittedDomains(ruleText: string): string[] {
        try {
            const domains = RawRuleConverter.convertToAdg(ruleText).result
                .map((text) => RuleFactory.createRule(text, RuleSyntaxUtils.DUMMY_FILTER_ID))
                .flatMap((rule) => (
                    rule instanceof NetworkRule || rule instanceof CosmeticRule
                        ? rule.getPermittedDomains() ?? []
                        : []
                ));

            if (domains.length > 0) {
                return domains;
            }
        } catch (e) {
            logger.debug(`[tsurl.RuleSyntaxUtils.getPermittedDomains]: cannot convert the rule: ${ruleText}, got ${getErrorMessage(e)}`);
        }

        try {
            return RuleSyntaxUtils.getWrittenDomains(sharedRuleParser.parse(ruleText));
        } catch (e) {
            logger.debug(`[tsurl.RuleSyntaxUtils.getPermittedDomains]: cannot read the domains of the rule: ${ruleText}, got ${getErrorMessage(e)}`);
            return [];
        }
    }

    /**
     * Gets the permitted domains that are written in a rule.
     *
     * @param rule Rule node.
     *
     * @returns Domains of the domain list and of the domain modifiers.
     *
     * @throws If a domain is invalid.
     */
    private static getWrittenDomains(rule: AnyRule): string[] {
        if (rule.category !== RuleCategory.Network && rule.category !== RuleCategory.Cosmetic) {
            return [];
        }

        const isCosmetic = rule.category === RuleCategory.Cosmetic;
        const lists = 'modifiers' in rule
            ? (rule.modifiers?.children ?? [])
                .filter(({ name, value }) => DOMAIN_MODIFIER_NAMES.has(name.value) && value)
                .map(({ value }) => new DomainModifier(value!.value, PIPE_SEPARATOR, isCosmetic))
            : [];

        if (isCosmetic && rule.domains.children.length > 0) {
            lists.push(new DomainModifier(rule.domains, COMMA_SEPARATOR));
        }

        return lists.flatMap((list) => list.getPermittedDomains() ?? []);
    }

    /**
     * Checks if rule can be matched by domain. The rule can be in the syntax of
     * AdGuard, uBlock Origin or Adblock Plus.
     *
     * @param ruleText Rule text.
     * @param domain Domain to check.
     *
     * @returns True if the rule can be matched by the domain, false otherwise.
     */
    public static isRuleForDomain(ruleText: string, domain: string): boolean {
        return DomainModifier.isDomainOrSubdomainOfAny(domain, RuleSyntaxUtils.getPermittedDomains(ruleText));
    }

    /**
     * Checks if rule can be matched by URL. The rule can be in the syntax of
     * AdGuard, uBlock Origin or Adblock Plus.
     *
     * @param ruleText Rule text.
     * @param url URL to check.
     *
     * @returns True if the rule can be matched by the URL, false otherwise.
     */
    public static isRuleForUrl(ruleText: string, url: string): boolean {
        const domain = getHostname(url);

        if (!domain) {
            return false;
        }

        return this.isRuleForDomain(ruleText, domain);
    }
}
