/**
 * @file Cosmetic rule modifier converter from ADG to uBO.
 */

import { cloneDomainListNode } from '../../../ast-utils/clone';
import { createModifierNode } from '../../../ast-utils/modifiers';
import { RuleConversionError } from '../../../errors/rule-conversion-error';
import {
    type DomainList,
    type HtmlFilteringRule,
    ListItemNodeType,
    ListNodeType,
    type Modifier,
    type ModifierList,
    type ScriptletInjectionRule,
} from '../../../nodes';
import { parseDomainList } from '../../../parser/fragments';
import { clone } from '../../../shared/clone';
import {
    ADG_APP_MODIFIER,
    ADG_DOMAINS_MODIFIER,
    ADG_PATH_MODIFIER,
    ADG_URL_MODIFIER,
    COMMA_DOMAIN_LIST_SEPARATOR,
    PIPE_MODIFIER_SEPARATOR,
    REGEX_MARKER,
    UBO_MATCHES_PATH_OPERATOR,
} from '../../../shared/constants';
import { MultiValueMap } from '../../../shared/multi-value-map';
import { RegExpUtils } from '../../../shared/regexp';
import { type ConversionResult, createConversionResult } from '../../base-interfaces/conversion-result';

/**
 * Regular expression pattern for matching the main page
 * https://github.com/gorhill/uBlock/wiki/Procedural-cosmetic-filters#subjectmatches-patharg.
 */
const UBO_MAIN_PAGE_MATCHER = '/^/$/';

/**
 * Matches the escaped special characters of a regexp in an AdGuard modifier.
 *
 * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#non-basic-rules-modifiers}
 */
const ESCAPED_MODIFIER_REGEX_CHARS = /\\([[\],\\])/g;

/**
 * Removes the escapes that AdGuard modifier lists need in a regexp. The
 * argument of a uBO operator and a uBO domain list do not need them.
 *
 * @param value Regexp in the modifier, or another value, which is not changed.
 *
 * @returns Value without the escapes.
 */
const unescapeModifierRegex = (value: string): string => (
    RegExpUtils.isRegexPattern(value) ? value.replace(ESCAPED_MODIFIER_REGEX_CHARS, '$1') : value
);

/**
 * Value of a modifier.
 */
type ModifierValue = NonNullable<Modifier['value']>;

/**
 * Converts the ADG `$domain` modifier to a uBO domain list.
 *
 * @param modifierValue Value of the modifier.
 *
 * @returns Domain list node.
 */
const convertDomainValue = (modifierValue: ModifierValue): DomainList => {
    const domainList = parseDomainList(modifierValue.value, modifierValue.start, PIPE_MODIFIER_SEPARATOR);

    domainList.separator = COMMA_DOMAIN_LIST_SEPARATOR;
    for (const domain of domainList.children) {
        domain.value = unescapeModifierRegex(domain.value);
    }

    if (modifierValue.start === undefined) {
        // The rule was parsed without positions
        for (const node of [domainList, ...domainList.children]) {
            node.start = undefined;
            node.end = undefined;
        }
    }

    return domainList;
};

/**
 * Converts the ADG `$url` modifier to a uBO domain list with a regexp.
 *
 * @param modifierValue Value of the modifier.
 *
 * @returns Domain list node.
 */
const convertUrlValue = (modifierValue: ModifierValue): DomainList => {
    const { value, start, end } = modifierValue;

    return {
        type: ListNodeType.DomainList,
        separator: COMMA_DOMAIN_LIST_SEPARATOR,
        children: [{
            type: ListItemNodeType.Domain,
            value: REGEX_MARKER + RegExpUtils.patternToRegexp(unescapeModifierRegex(value)) + REGEX_MARKER,
            exception: false,
            start,
            end,
        }],
        start,
        end,
    };
};

/**
 * Returns the value of a `$domain` or `$url` modifier, which becomes the domains of the uBO rule.
 *
 * @param modifier Modifier node.
 *
 * @returns Value of the modifier.
 *
 * @throws If the modifier has no value or it is negated.
 */
const getDomainsValue = (modifier: Modifier): ModifierValue => {
    if (!modifier.value || modifier.exception) {
        throw new RuleConversionError(`The $${modifier.name.value} modifier needs a value and cannot be negated`);
    }

    return modifier.value;
};

/**
 * Checks that a rule has no other domains than the ones in its modifier. AdGuard does not accept both or applies the
 * rule only where both match, and uBO has nothing like that.
 *
 * @param modifierName Name of the modifier.
 * @param domains Other domains of the rule.
 *
 * @throws If the rule has other domains.
 */
const assertNoOtherDomains = (modifierName: string, domains: DomainList): void => {
    if (domains.children.length > 0) {
        throw new RuleConversionError(`The $${modifierName} modifier cannot be used with other domains in uBO`);
    }
};

/**
 * Modifiers and domains of a cosmetic rule in uBO syntax.
 */
export interface UboModifiersAndDomains {
    /**
     * Modifiers of the rule.
     */
    modifiers: ModifierList;

    /**
     * Domains from the `$domain` or `$url` modifier. Missing if the rule keeps its own domains.
     */
    domains?: DomainList;
}

/**
 * Helper class for converting cosmetic rule modifiers from ADG to uBO.
 */
export class UboCosmeticRuleModifierConverter {
    /**
     * Converts a ADG cosmetic rule modifier list to uBO, if possible.
     *
     * @see {@link https://github.com/gorhill/uBlock/wiki/Procedural-cosmetic-filters#cosmetic-filter-operators}
     *
     * @param modifierList Cosmetic rule modifier list node to convert.
     * @param ruleDomains Domains of the rule before its separator.
     *
     * @returns An object which follows the {@link ConversionResult} interface. Its `result` property contains
     * the converted modifiers and domains, and its `isConverted` flag indicates whether the list was converted.
     * If the list was not converted, `modifiers` is the original list with the same object reference.
     *
     * @throws If the modifier list cannot be converted.
     */
    public static convertFromAdg(
        modifierList: ModifierList,
        ruleDomains: DomainList,
    ): ConversionResult<UboModifiersAndDomains> {
        const conversionMap = new MultiValueMap<number, Modifier | null>();
        let domains: DomainList | undefined;

        modifierList.children.forEach((modifier, index) => {
            let value: string | undefined;
            let { exception } = modifier;
            switch (modifier.name.value) {
                // Special case: ADG's $app modifier
                case ADG_APP_MODIFIER:
                    throw new RuleConversionError('The $app modifier is not supported by uBO');
                // Special case: ADG's $domain and $url modifiers
                case ADG_DOMAINS_MODIFIER:
                case ADG_URL_MODIFIER: {
                    const domainsValue = getDomainsValue(modifier);

                    assertNoOtherDomains(modifier.name.value, domains ?? ruleDomains);

                    domains = modifier.name.value === ADG_DOMAINS_MODIFIER
                        ? convertDomainValue(domainsValue)
                        : convertUrlValue(domainsValue);

                    conversionMap.add(index, null);
                    break;
                }
                // Special case: ADG's $path modifier
                case ADG_PATH_MODIFIER:
                    if (!modifier.value) {
                        value = UBO_MAIN_PAGE_MATCHER;
                    } else if (RegExpUtils.isNegatedRegexPattern(modifier.value.value)) {
                        exception = true;
                        value = unescapeModifierRegex(
                            RegExpUtils.removeNegationFromRegexPattern(modifier.value.value),
                        );
                    } else {
                        value = unescapeModifierRegex(modifier.value.value);
                    }

                    conversionMap.add(
                        index,
                        createModifierNode(
                            UBO_MATCHES_PATH_OPERATOR,
                            value,
                            exception,
                        ),
                    );
                    break;
                default:
                    break;
            }
        });

        // Check if we have any converted modifiers
        if (conversionMap.size) {
            const modifierListClone = clone(modifierList);

            // Replace the original modifiers with the converted ones
            modifierListClone.children = modifierListClone.children
                .map((modifier, index) => {
                    const convertedModifier = conversionMap.get(index);
                    return convertedModifier ?? modifier;
                })
                .flat()
                .filter((modifier): modifier is Modifier => modifier !== null);

            return createConversionResult({ modifiers: modifierListClone, ...(domains && { domains }) }, true);
        }

        // Otherwise, just return the original modifier list without any changes
        return createConversionResult({ modifiers: modifierList }, false);
    }

    /**
     * Converts the domains of an ADG rule that cannot have modifiers in uBO. Only a single `$domain` has an equivalent
     * there.
     *
     * @param rule Rule node with the domains and the modifiers.
     * @param ruleName Name of the rule type for the error message.
     *
     * @returns Domain list node of the uBO rule.
     *
     * @throws If the rule has another modifier, or other domains too, or if `$domain` has no value or it is negated.
     */
    public static convertDomains(rule: HtmlFilteringRule | ScriptletInjectionRule, ruleName: string): DomainList {
        if (!rule.modifiers?.children.length) {
            return cloneDomainListNode(rule.domains);
        }

        const [modifier, ...otherModifiers] = rule.modifiers.children;

        if (otherModifiers.length > 0 || modifier.name.value !== ADG_DOMAINS_MODIFIER) {
            throw new RuleConversionError(`uBlock Origin ${ruleName} rules do not support cosmetic rule modifiers.`);
        }

        const domainsValue = getDomainsValue(modifier);

        assertNoOtherDomains(modifier.name.value, rule.domains);

        return convertDomainValue(domainsValue);
    }
}
