/**
 * @file Cosmetic rule converter.
 */

import { RuleConversionError } from '../../errors/rule-conversion-error';
import {
    type AnyCosmeticRule,
    type AnyRule,
    CosmeticRuleSeparator,
    CosmeticRuleType,
    type ModifierList,
    RuleCategory,
} from '../../nodes';
import { clone } from '../../shared/clone';
import { COMMA } from '../../shared/constants';
import { DomainPath } from '../../shared/domain-path';
import { RegExpSyntax } from '../../shared/regexp-syntax';
import { StringUtils } from '../../shared/string';
import {
    isUnknown,
    SYNTAX_ABP,
    SYNTAX_ADG,
    SYNTAX_UBO,
    type SyntaxFlags,
} from '../../vocabulary/syntax-flags';
import {
    type ConversionResult,
    createNodeConversionResult,
    type NodeConversionResult,
} from '../base-interfaces/conversion-result';
import { RuleConverterBase } from '../base-interfaces/rule-converter-base';

import { CssInjectionRuleConverter } from './css';
import { ElementHidingRuleConverter } from './element-hiding';
import { HeaderRemovalRuleConverter } from './header-removal';
import { HtmlRuleConverter } from './html';
import { MediaQueryConverter } from './media-query';
import { convertPathInDomainToModifier } from './path-converter';
import { AdgCosmeticRuleModifierConverter } from './rule-modifiers/adg';
import { UboCosmeticRuleModifierConverter, type UboModifiersAndDomains } from './rule-modifiers/ubo';
import { ScriptletRuleConverter } from './scriptlet';

const ABP_MODIFIERS_NOT_SUPPORTED = 'ABP does not support cosmetic rule modifiers';

/**
 * Cosmetic rule converter class (also known as "non-basic rule converter").
 *
 * @todo Implement `convertToAbp`.
 */
export class CosmeticRuleConverter extends RuleConverterBase {
    /**
     * Converts a cosmetic rule to AdGuard syntax, if possible.
     *
     * @param rule Rule node to convert.
     *
     * @returns An object which follows the {@link NodeConversionResult} interface. Its `result` property contains
     * the array of converted rule nodes, and its `isConverted` flag indicates whether the original rule was converted.
     * If the rule was not converted, the result array will contain the original node with the same object reference.
     *
     * @throws If the rule is invalid or cannot be converted.
     */
    public static convertToAdg(rule: AnyCosmeticRule): NodeConversionResult<AnyRule> {
        // eslint-disable-next-line no-bitwise
        if (rule.type === CosmeticRuleType.ElementHidingRule && rule.syntax & SYNTAX_UBO) {
            const mediaRule = MediaQueryConverter.convert(rule);
            if (mediaRule) {
                return CosmeticRuleConverter.convertToAdg(mediaRule);
            }
        }

        let subconverterResult: NodeConversionResult<AnyRule>;

        // Convert cosmetic rule based on its type
        switch (rule.type) {
            case CosmeticRuleType.ElementHidingRule:
                subconverterResult = ElementHidingRuleConverter.convertToAdg(rule);
                break;

            case CosmeticRuleType.ScriptletInjectionRule:
                subconverterResult = ScriptletRuleConverter.convertToAdg(rule);
                break;

            case CosmeticRuleType.CssInjectionRule:
                subconverterResult = CssInjectionRuleConverter.convertToAdg(rule);
                break;

            case CosmeticRuleType.HtmlFilteringRule:
                // Handle special case: uBO response header filtering rule
                // TODO: Optimize double CSS tokenization here
                subconverterResult = HeaderRemovalRuleConverter.convertToAdg(rule);

                if (subconverterResult.isConverted) {
                    break;
                }

                subconverterResult = HtmlRuleConverter.convertToAdg(rule);
                break;

            // Note: Currently, only ADG supports JS injection rules, so we don't need to convert them
            case CosmeticRuleType.JsInjectionRule:
                subconverterResult = createNodeConversionResult([rule], false);
                break;

            default:
                throw new RuleConversionError('Unsupported cosmetic rule type');
        }

        let convertedModifiers: ConversionResult<ModifierList> | undefined;

        // Convert cosmetic rule modifiers, if any
        if (rule.modifiers) {
            if (rule.syntax & SYNTAX_UBO) {
                convertedModifiers = AdgCosmeticRuleModifierConverter.convertFromUbo(rule.modifiers);
            } else if (rule.syntax & SYNTAX_ABP) {
                // TODO: Implement once ABP starts supporting cosmetic rule modifiers
                throw new RuleConversionError(ABP_MODIFIERS_NOT_SUPPORTED);
            }
        }

        // Track if any conversion happened
        const wasConverted = subconverterResult.isConverted
            || (convertedModifiers?.isConverted ?? false);

        if (wasConverted) {
            // Add modifier list to the subconverter result rules
            subconverterResult.result.forEach((subconverterRule) => {
                if (convertedModifiers && subconverterRule.category === RuleCategory.Cosmetic) {
                    // eslint-disable-next-line no-param-reassign
                    subconverterRule.modifiers = convertedModifiers.result;
                }
            });
        }

        // Apply path-in-domain conversion to all rules
        const rulesToProcess = wasConverted ? subconverterResult.result : [rule];
        const finalRules: AnyRule[] = [];
        let pathConversionHappened = false;

        for (const ruleToProcess of rulesToProcess) {
            // The converters above can keep a uBO rule as it is, and it cannot have a modifier
            if (ruleToProcess.category === RuleCategory.Cosmetic && ruleToProcess.syntax !== SYNTAX_UBO) {
                const pathConversionResult = convertPathInDomainToModifier(ruleToProcess);

                if (pathConversionResult) {
                    finalRules.push(...pathConversionResult.result);
                    pathConversionHappened = true;
                } else {
                    finalRules.push(ruleToProcess);
                }
            } else {
                finalRules.push(ruleToProcess);
            }
        }

        // Return result with combined conversion status
        return CosmeticRuleConverter.convertRegexDomains(
            createNodeConversionResult(finalRules, wasConverted || pathConversionHappened),
            SYNTAX_ADG,
            CosmeticRuleConverter.convertRegexDomainToAdg,
        );
    }

    /**
     * Converts a regular expression in a domain list to AdGuard syntax.
     *
     * @param regex Regular expression between slashes, e.g. `/ads{1,2}\.org$/`.
     * @param ruleType Type of the rule.
     *
     * @returns Regular expression with the same meaning.
     */
    private static convertRegexDomainToAdg(regex: string, ruleType: CosmeticRuleType): string {
        // AdGuard apps divide the list at the other commas
        const escaped = StringUtils.escapeCharacter(regex, COMMA);

        // AdGuard apps do not find the `$$` of an HTML filtering rule after another `$`
        return ruleType === CosmeticRuleType.HtmlFilteringRule ? RegExpSyntax.encodeEnds(escaped) : escaped;
    }

    /**
     * Converts the regular expressions in the domain lists of the converted rules.
     *
     * @param conversion Result of the other conversions.
     * @param syntax Target syntax. A rule that has only another syntax was kept as it is.
     * @param convertRegex Function that converts a regular expression between slashes.
     *
     * @returns The same object if there is nothing to convert.
     */
    private static convertRegexDomains(
        conversion: NodeConversionResult<AnyRule>,
        syntax: SyntaxFlags,
        convertRegex: (regex: string, ruleType: CosmeticRuleType) => string,
    ): NodeConversionResult<AnyRule> {
        let isChanged = false;

        const result = conversion.result.map((rule) => {
            if (rule.category !== RuleCategory.Cosmetic || !(isUnknown(rule.syntax) || rule.syntax & syntax)) {
                return rule;
            }

            let convertedRule = rule;

            rule.domains.children.forEach(({ value }, index) => {
                const convertedValue = DomainPath.isRegex(value) ? convertRegex(value, rule.type) : value;

                if (convertedValue !== value) {
                    // The rule can still be the original one
                    convertedRule = convertedRule === rule ? clone(rule) : convertedRule;
                    convertedRule.domains.children[index].value = convertedValue;
                    isChanged = true;
                }
            });

            return convertedRule;
        });

        return isChanged ? createNodeConversionResult(result, true) : conversion;
    }

    /**
     * Converts a cosmetic rule to uBlock Origin syntax, if possible.
     *
     * @param rule Rule node to convert.
     *
     * @returns An object which follows the {@link NodeConversionResult} interface. Its `result` property contains
     * the array of converted rule nodes, and its `isConverted` flag indicates whether the original rule was converted.
     * If the rule was not converted, the result array will contain the original node with the same object reference.
     *
     * @throws If the rule is invalid or cannot be converted.
     */
    public static convertToUbo(rule: AnyCosmeticRule): NodeConversionResult<AnyRule> {
        // Skip conversion if the rule is already exclusively in uBO format.
        // A bitwise check (`rule.syntax & SYNTAX_UBO`) is not enough here: rules
        // that are common to several products (e.g. SYNTAX_ALL) also have the uBO
        // bit set, yet may still need normalization when targeting uBO. Requiring
        // an exact match keeps the behavior aligned with the sub-converters, which
        // treat "already uBO" as the only no-op case.
        if (rule.syntax === SYNTAX_UBO) {
            return createNodeConversionResult([rule], false);
        }

        return CosmeticRuleConverter.convertRegexDomains(
            CosmeticRuleConverter.convertPartsToUbo(rule),
            SYNTAX_UBO,
            // uBlock Origin reads `{1\,2}` as plain text
            (regex) => RegExpSyntax.unescape(regex, COMMA),
        );
    }

    /**
     * Converts the modifiers of a cosmetic rule to uBlock Origin syntax.
     *
     * @param rule Rule node with the modifiers.
     *
     * @returns Properties of the converted rule, or `null` if they stay the same.
     *
     * @throws If the modifiers cannot be converted.
     */
    private static convertModifiersToUbo(rule: AnyCosmeticRule): UboModifiersAndDomains | null {
        if (!rule.modifiers) {
            return null;
        }

        if (rule.syntax & SYNTAX_ABP) {
            // TODO: Implement once ABP starts supporting cosmetic rule modifiers
            throw new RuleConversionError(ABP_MODIFIERS_NOT_SUPPORTED);
        }

        const { result, isConverted } = UboCosmeticRuleModifierConverter.convertFromAdg(rule.modifiers, rule.domains);

        return isConverted ? result : null;
    }

    /**
     * Converts a cosmetic rule to uBlock Origin syntax, except for the regular expressions in its domain list.
     *
     * @param rule Rule node to convert.
     *
     * @returns Result of the conversion.
     *
     * @throws If the rule is invalid or cannot be converted.
     */
    private static convertPartsToUbo(rule: AnyCosmeticRule): NodeConversionResult<AnyRule> {
        // TODO: Add support for other cosmetic rule types
        switch (rule.type) {
            case CosmeticRuleType.HtmlFilteringRule:
                return HtmlRuleConverter.convertToUbo(rule);
            case CosmeticRuleType.ElementHidingRule: {
                // The sub-converter handles the selectors and the separator
                const elemHideResult = ElementHidingRuleConverter.convertToUbo(rule);
                const convertedModifiers = CosmeticRuleConverter.convertModifiersToUbo(rule);

                if (!convertedModifiers) {
                    return elemHideResult;
                }

                return createNodeConversionResult([{
                    // The sub-converter gives the original node back if it converts nothing
                    ...(elemHideResult.isConverted ? elemHideResult.result[0] : clone(rule)),
                    ...convertedModifiers,
                    syntax: SYNTAX_UBO,
                }], true);
            }
            case CosmeticRuleType.ScriptletInjectionRule:
                return ScriptletRuleConverter.convertToUbo(rule);
            case CosmeticRuleType.JsInjectionRule:
                throw new RuleConversionError(
                    'uBO does not support JS injection rules',
                );
            default:
                break;
        }

        const result = {
            ...clone(rule),
            ...CosmeticRuleConverter.convertModifiersToUbo(rule),
            syntax: SYNTAX_UBO,
        };

        // Handle separator to uBO format
        result.separator.value = rule.exception
            ? CosmeticRuleSeparator.ElementHidingException
            : CosmeticRuleSeparator.ElementHiding;

        return createNodeConversionResult([result], true);
    }
}
