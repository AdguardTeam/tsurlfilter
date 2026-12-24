/**
 * @file Cosmetic rule modifier converter from ADG to uBO.
 */

import { createModifierNode } from '../../../ast-utils/modifiers';
import { parseDomainList } from '../../../ast-utils/parsing';
import {
    type DomainList,
    ListItemNodeType,
    ListNodeType,
    type Modifier,
    type ModifierList,
} from '../../../nodes';
import { clone } from '../../../utils/clone';
import {
    ADG_APP_MODIFIER,
    ADG_DOMAINS_MODIFIER,
    ADG_PATH_MODIFIER,
    ADG_URL_MODIFIER,
    COMMA_DOMAIN_LIST_SEPARATOR,
    PIPE_MODIFIER_SEPARATOR,
    REGEX_MARKER,
    UBO_MATCHES_PATH_OPERATOR,
} from '../../../utils/constants';
import { MultiValueMap } from '../../../utils/multi-value-map';
import { RegExpUtils } from '../../../utils/regexp';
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
 * argument of a uBO operator does not need them.
 *
 * @param value Regexp in the modifier.
 *
 * @returns Regexp without the escapes.
 */
const unescapeModifierRegex = (value: string): string => value.replace(ESCAPED_MODIFIER_REGEX_CHARS, '$1');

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
     *
     * @returns An object which follows the {@link ConversionResult} interface. Its `result` property contains
     * the converted node, and its `isConverted` flag indicates whether the original node was converted.
     * If the node was not converted, the result will contain the original node with the same object reference.
     *
     * @throws If the modifier list cannot be converted.
     */
    public static convertFromAdg(
        modifierList: ModifierList,
    ): ConversionResult<{
        /**
         * The modifier list value.
         */
            modifierList: ModifierList;
            /**
             * The domains value.
             */
            domains?: DomainList;
        }> {
        const conversionMap = new MultiValueMap<number, Modifier | null>();
        let domainList: DomainList | null = null;
        let regexDomainValue: string | undefined;

        modifierList.children.forEach((modifier, index) => {
            let value: string | undefined;
            let { exception } = modifier;
            switch (modifier.name.value) {
                // Special case: ADG's $app modifier
                case ADG_APP_MODIFIER:
                    throw new Error('The $app modifier is not supported by uBO');
                // Special case: ADG's $domains modifier
                case ADG_DOMAINS_MODIFIER:
                    if (!domainList) {
                        domainList = {
                            type: ListNodeType.DomainList,
                            separator: COMMA_DOMAIN_LIST_SEPARATOR,
                            children: [],
                            start: modifier.start,
                            end: modifier.end,
                        };
                    }

                    if (!modifier?.value?.value) {
                        return;
                    }

                    domainList = parseDomainList(
                        modifier.value.value,
                        modifier.start,
                        PIPE_MODIFIER_SEPARATOR,
                    );

                    conversionMap.add(index, null);
                    break;
                // Special case: ADG's $url modifier
                case ADG_URL_MODIFIER:
                    if (!domainList) {
                        domainList = {
                            type: ListNodeType.DomainList,
                            separator: COMMA_DOMAIN_LIST_SEPARATOR,
                            children: [],
                            start: modifier.start,
                            end: modifier.end,
                        };
                    }

                    if (!modifier?.value?.value) {
                        return;
                    }

                    regexDomainValue = RegExpUtils.patternToRegexp(modifier.value.value);

                    domainList = {
                        type: ListNodeType.DomainList,
                        separator: COMMA_DOMAIN_LIST_SEPARATOR,
                        children: [
                            {
                                type: ListItemNodeType.Domain,
                                value: REGEX_MARKER + regexDomainValue + REGEX_MARKER,
                                exception: modifier?.exception ?? false,
                            },
                        ],
                        start: modifier.start,
                        end: modifier.end,
                    };

                    conversionMap.add(index, null);
                    break;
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
                        value = RegExpUtils.isRegexPattern(modifier.value.value)
                            ? unescapeModifierRegex(modifier.value.value)
                            : modifier.value.value;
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

            return createConversionResult({ modifierList: modifierListClone, domains: domainList || undefined }, true);
        }

        // Otherwise, just return the original modifier list without any changes
        return createConversionResult({ modifierList, domains: undefined }, false);
    }
}
