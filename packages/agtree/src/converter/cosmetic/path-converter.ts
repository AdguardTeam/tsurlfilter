/**
 * @file Path-in-domain converter helper.
 */

import { createModifierNode } from '../../ast-utils/modifiers';
import { RuleConversionError } from '../../errors/rule-conversion-error';
import {
    type AnyCosmeticRule,
    type AnyRule,
    CosmeticRuleType,
    ListItemNodeType,
    ListNodeType,
    NodeType,
} from '../../nodes';
import { clone } from '../../utils/clone';
import {
    ADG_PATH_MODIFIER,
    COMMA,
    ESCAPE_CHARACTER,
    REGEX_MARKER,
} from '../../utils/constants';
import { DomainPath } from '../../utils/domain-path';
import { REGEX_END } from '../../utils/regexp';
import { RegExpSyntax } from '../../utils/regexp-syntax';
import { SYNTAX_ADG } from '../../utils/syntax-flags';
import { createNodeConversionResult, type NodeConversionResult } from '../base-interfaces/conversion-result';

/**
 * Matches a comma, which can be escaped.
 */
const ANY_COMMA = /\\?,/g;

/**
 * Matches the end of the domain in an HTML filtering rule, as `$` in the other rules. AdGuard apps do not find the `$$`
 * after another `$`.
 */
const HTML_RULE_REGEX_END = '(?!.)';

/**
 * Escapes a regular expression of the domain list for the `$path` modifier, which removes the `\` before `[`, `]`, `,`
 * and `\`, e.g. `/\/\[a\]/` is `$path=/\/\x5Ba\x5D/`.
 *
 * @param regex Regular expression between slashes.
 *
 * @returns Value of the modifier.
 */
const toPathValue = (regex: string): string => RegExpSyntax.encodeBrackets(RegExpSyntax.unescape(regex, COMMA))
    .replace(ANY_COMMA, `${ESCAPE_CHARACTER}${COMMA}`);

/**
 * Converts path-in-domain syntax to $path modifier.
 *
 * Example: `example.org/path##.ad` → `[$path=/path]example.org##.ad`.
 *
 * @param rule Rule to check and convert.
 *
 * @returns Conversion result if path-in-domain syntax found, undefined otherwise.
 *
 * @throws RuleConversionError if conflicting $path modifier exists, or if a regular expression cannot be divided into
 * a domain and a path, e.g. `/(example\.org\/path)/`.
 */
export function convertPathInDomainToModifier(
    rule: AnyCosmeticRule,
): NodeConversionResult<AnyRule> | undefined {
    // Only process rules with domains
    if (!rule.domains || rule.domains.children.length === 0) {
        return undefined;
    }

    const parts = rule.domains.children.map(({ value }) => DomainPath.split(value));

    if (parts.every(({ path }) => path === undefined)) {
        return undefined;
    }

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
     * @param domains Domains to attach to the cloned rule. None of them is an exception.
     * @param path Optional path value for the `$path` modifier.
     *
     * @returns The cloned rule with the attached domains.
     */
    const buildRuleWithDomains = (
        domains: readonly string[],
        path?: string,
    ): AnyCosmeticRule => {
        const convertedRule = clone(ruleWithoutDomains) as AnyCosmeticRule;

        convertedRule.domains = {
            type: ListNodeType.DomainList,
            separator: originalDomains.separator,
            children: domains.map((value) => ({
                type: ListItemNodeType.Domain,
                value,
                exception: false,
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
                    type: NodeType.ModifierList,
                    children: [pathModifier],
                };
            }
        }

        return convertedRule;
    };

    const isHtmlRule = rule.type === CosmeticRuleType.HtmlFilteringRule;

    // Group domains by the value of the `$path` modifier
    const pathGroups = new Map<string, string[]>();
    const domainsWithoutPaths: string[] = [];

    parts.forEach(({ domain: host, path }, index) => {
        const domain = isHtmlRule
            ? host.replace(`${REGEX_END}${REGEX_MARKER}`, `${HTML_RULE_REGEX_END}${REGEX_MARKER}`)
            : host;

        if (path === undefined) {
            domainsWithoutPaths.push(domain);
            return;
        }

        const { value } = originalDomains.children[index];
        const isRegex = DomainPath.isRegex(value);

        if (isRegex && !DomainPath.hasValidParts(value)) {
            throw new RuleConversionError(`Path of the regular expression cannot be separated: '${value}'`);
        }

        const pathValue = isRegex ? toPathValue(path) : path;
        const group = pathGroups.get(pathValue);

        if (!group || domain === '') {
            // A path without a domain applies to every domain
            pathGroups.set(pathValue, [domain]);
        } else {
            group.push(domain);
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
