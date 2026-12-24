/**
 * @file Path-in-domain converter helper.
 */

import { createModifierNode } from '../../ast-utils/modifiers';
import { RuleConversionError } from '../../errors/rule-conversion-error';
import {
    type AnyCosmeticRule,
    type AnyRule,
    ListItemNodeType,
    ListNodeType,
} from '../../nodes';
import { clone } from '../../utils/clone';
import { ADG_PATH_MODIFIER, REGEX_MARKER } from '../../utils/constants';
import { DomainPath } from '../../utils/domain-path';
import { SYNTAX_ADG } from '../../utils/syntax-flags';
import { createNodeConversionResult, type NodeConversionResult } from '../base-interfaces/conversion-result';

/**
 * Converts path-in-domain syntax to $path modifier.
 *
 * Example: `example.org/path##.ad` → `[$path=/path]example.org##.ad`.
 *
 * @param rule Rule to check and convert.
 *
 * @returns Conversion result if path-in-domain syntax found, undefined otherwise.
 *
 * @throws RuleConversionError if conflicting $path modifier exists.
 */
export function convertPathInDomainToModifier(
    rule: AnyCosmeticRule,
): NodeConversionResult<AnyRule> | undefined {
    // Only process rules with domains
    if (!rule.domains || rule.domains.children.length === 0) {
        return undefined;
    }

    const pathStarts = rule.domains.children.map(({ value }) => DomainPath.findStart(value));

    if (pathStarts.every((pathStart) => pathStart === -1)) {
        return undefined;
    }

    const domainsWithPaths: Array<{
        /**
         * The domain value.
         */
        domain: string;
        /**
         * The path value.
         */
        path: string;
        /**
         * The exception value.
         */
        exception: boolean;
    }> = [];
    const domainsWithoutPaths: Array<{
        /**
         * The domain value.
         */
        domain: string;
        /**
         * The exception value.
         */
        exception: boolean;
    }> = [];

    rule.domains.children.forEach(({ value, exception }, index) => {
        const pathStart = pathStarts[index];

        if (pathStart === -1) {
            domainsWithoutPaths.push({ domain: value, exception });
            return;
        }

        // Both parts of a regular expression are regular expressions
        const marker = DomainPath.isRegex(value) ? REGEX_MARKER : '';

        // The path `/` is a part of every path, so the rule applies to all pages
        domainsWithPaths.push({
            domain: value.slice(0, pathStart) + marker,
            path: marker + value.slice(pathStart),
            exception,
        });
    });

    /*
     * Exception domains cannot be combined with path-in-domain syntax.
     *
     * For example example.org/foo1/bar2,~example.org/${WILDCARD}/bar2##h1
     * This can’t be converted because [$path=/${WILDCARD}/bar2]example.org##h1
     * may unblock unrelated rules like: "example.org/baz1/bar2##h1".
     */
    const hasException = rule.domains.children.some((d) => d.exception);
    if (hasException) {
        // Single exception domain with path — just skip conversion
        if (rule.domains.children.length === 1) {
            return undefined;
        }
        // Domain list with both exception and path-in-domain — error
        throw new RuleConversionError('Path-in-domain syntax cannot be used with exception domains');
    }

    // Check for conflicting $path modifier
    if (rule.modifiers) {
        const hasPathModifier = rule.modifiers.children.some(
            (mod) => mod.name.value === ADG_PATH_MODIFIER,
        );
        if (hasPathModifier) {
            throw new RuleConversionError('Path specified both in domain and $path modifier');
        }
    }

    // Build a rule projection WITHOUT the original domain list. Cloning this
    // projection per path group avoids deep-copying every domain node once per
    // group, which would create Θ(D²) temporary nodes for D domains spread
    // across D distinct paths. Each clone only carries its own group's domains.
    const { domains: originalDomains, ...ruleWithoutDomains } = rule;

    /**
     * Clones the rule (excluding its domain list) and attaches the given
     * domains. When `path` is provided, the rule is marked as AdGuard syntax
     * and a `$path` modifier is appended.
     *
     * @param domainItems Domains to attach to the cloned rule.
     * @param path Optional path value for the `$path` modifier.
     *
     * @returns The cloned rule with the attached domains.
     */
    const buildRuleWithDomains = (
        domainItems: Array<{
            /**
             * The domain value.
             */
            domain: string;
            /**
             * The exception value.
             */
            exception: boolean;
        }>,
        path?: string,
    ): AnyCosmeticRule => {
        const convertedRule = clone(ruleWithoutDomains) as AnyCosmeticRule;

        convertedRule.domains = {
            type: ListNodeType.DomainList,
            separator: originalDomains.separator,
            children: domainItems.map((d) => ({
                type: ListItemNodeType.Domain,
                value: d.domain,
                exception: d.exception,
            })),
        };

        if (path !== undefined) {
            // Set syntax to Adg since we're adding AdGuard modifiers
            convertedRule.syntax = SYNTAX_ADG;

            const pathModifier = createModifierNode(ADG_PATH_MODIFIER, path);

            if (convertedRule.modifiers) {
                convertedRule.modifiers = {
                    ...convertedRule.modifiers,
                    children: [...convertedRule.modifiers.children, pathModifier],
                };
            } else {
                convertedRule.modifiers = {
                    type: 'ModifierList',
                    children: [pathModifier],
                };
            }
        }

        return convertedRule;
    };

    // Group domains by path
    const pathGroups = new Map<string, Array<{
        /**
         * The domain value.
         */
        domain: string;
        /**
         * The exception value.
         */
        exception: boolean;
    }>>();

    domainsWithPaths.forEach(({ domain, path, exception }) => {
        const group = pathGroups.get(path);

        if (!group || domain === '') {
            // A path without a domain applies to every domain
            pathGroups.set(path, [{ domain, exception }]);
        } else {
            group.push({ domain, exception });
        }
    });

    // If all domains have the same path and there are no domains without paths,
    // create a single rule with $path modifier
    if (pathGroups.size === 1 && domainsWithoutPaths.length === 0) {
        const [path, domains] = Array.from(pathGroups.entries())[0];

        return createNodeConversionResult([buildRuleWithDomains(domains, path)], true);
    }

    // Multiple paths or mixed (with/without paths) - split into multiple rules
    const convertedRules: AnyCosmeticRule[] = [];

    // Create rules for domains with paths
    pathGroups.forEach((domains, path) => {
        convertedRules.push(buildRuleWithDomains(domains, path));
    });

    // Create rule for domains without paths (if any)
    if (domainsWithoutPaths.length > 0) {
        convertedRules.push(buildRuleWithDomains(domainsWithoutPaths));
    }

    return createNodeConversionResult(convertedRules, true);
}
