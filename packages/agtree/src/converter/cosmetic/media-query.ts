/**
 * @file Converter of the uBO `:matches-media()` operator.
 */

import { UboPseudoName } from '../../common/ubo-selector-common';
import { RuleConversionError } from '../../errors/rule-conversion-error';
import {
    CosmeticRuleSeparator,
    CosmeticRuleType,
    type CssInjectionRule,
    type ElementHidingRule,
    type Modifier,
    NodeType,
} from '../../nodes';

/**
 * Style of a hidden element.
 */
const HIDING_DECLARATION = 'display: none !important;';

/**
 * Converts element hiding rules with the uBO `:matches-media()` operator to CSS
 * injection rules, because AdGuard has media queries only in CSS injection
 * rules.
 */
export class MediaQueryConverter {
    /**
     * Converts an element hiding rule that has a `:matches-media()` operator.
     *
     * @param rule Element hiding rule in uBO syntax.
     *
     * @returns CSS injection rule in uBO syntax, or `null` if the rule has no
     * `:matches-media()` operator.
     *
     * @throws If the operator has no AdGuard equivalent.
     */
    public static convert(rule: ElementHidingRule): CssInjectionRule | null {
        const operator = rule.modifiers?.children.find(MediaQueryConverter.isMediaOperator);
        if (!operator) {
            return null;
        }

        if (!operator.value?.value) {
            throw new RuleConversionError(`':${UboPseudoName.MatchesMedia}()' needs a media query`);
        }

        const modifiers = rule.modifiers!.children.filter((modifier) => modifier !== operator);

        const result: CssInjectionRule = {
            category: rule.category,
            type: CosmeticRuleType.CssInjectionRule,
            syntax: rule.syntax,
            exception: rule.exception,
            domains: rule.domains,
            separator: {
                type: NodeType.Value,
                value: rule.exception
                    ? CosmeticRuleSeparator.ElementHidingException
                    : CosmeticRuleSeparator.ElementHiding,
            },
            body: {
                type: NodeType.CssInjectionRuleBody,
                mediaQueryList: { type: NodeType.Value, value: operator.value.value },
                selectorList: rule.body.selectorList,
                declarationList: { type: NodeType.Raw, value: HIDING_DECLARATION },
            },
        };

        if (operator.exception) {
            result.body.mediaQueryNegated = true;
        }

        if (modifiers.length > 0) {
            result.modifiers = { type: NodeType.ModifierList, children: modifiers };
        }

        return result;
    }

    /**
     * Checks whether a modifier is the `:matches-media()` operator.
     *
     * @param modifier Modifier.
     *
     * @returns Whether the modifier is a `:matches-media()` operator.
     */
    private static isMediaOperator(modifier: Modifier): boolean {
        return modifier.name.value === UboPseudoName.MatchesMedia;
    }
}
