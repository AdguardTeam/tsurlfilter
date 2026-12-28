import { type AnyCosmeticRule, CosmeticRuleType } from '../../nodes';
import {
    CLOSE_SQUARE_BRACKET,
    DOLLAR_SIGN,
    EMPTY,
    OPEN_SQUARE_BRACKET,
} from '../../shared/constants';
import { SYNTAX_ADG } from '../../vocabulary/syntax-flags';
import { UboPseudoName } from '../../vocabulary/ubo-selector-common';
import { BaseGenerator } from '../base-generator';
import { DomainListGenerator } from '../misc/domain-list-generator';
import { ModifierListGenerator } from '../misc/modifier-list-generator';

/**
 * Cosmetic rule pattern generator.
 */
export class CosmeticRulePatternGenerator extends BaseGenerator {
    /**
     * Whether the rule's modifier list comes from an AdGuard `[$…]` prefix
     * rather than from uBO pseudo-class modifiers.
     *
     * The uBO modifiers are on element hiding and CSS injection rules, and a
     * scriptlet rule can have a `:matches-path()`. Any other modifier of a
     * scriptlet or HTML filtering rule comes from the prefix, even if the
     * syntax of the body is not AdGuard.
     *
     * @param node Cosmetic rule node.
     *
     * @returns `true` if the modifiers must be generated as a `[$…]` list.
     */
    public static hasAdgModifierList(node: AnyCosmeticRule): boolean {
        if (!node.modifiers || node.modifiers.children.length === 0) {
            return false;
        }

        return node.syntax === SYNTAX_ADG
            || (node.type === CosmeticRuleType.ScriptletInjectionRule
                // The uBO `:matches-path()` after a scriptlet call.
                && !node.modifiers.children.some(({ name }) => name.value === UboPseudoName.MatchesPath))
            || node.type === CosmeticRuleType.HtmlFilteringRule;
    }

    /**
     * Generates the rule pattern from the AST.
     *
     * @param node Cosmetic rule node.
     *
     * @returns Raw rule pattern.
     *
     * @example
     * - '##.foo' → ''
     * - 'example.com,example.org##.foo' → 'example.com,example.org'
     * - '[$path=/foo/bar]example.com##.foo' → '[$path=/foo/bar]example.com'
     */
    public static generate(node: AnyCosmeticRule): string {
        let result = EMPTY;

        // AdGuard modifiers (if any)
        const { modifiers } = node;
        if (modifiers && CosmeticRulePatternGenerator.hasAdgModifierList(node)) {
            result += OPEN_SQUARE_BRACKET;
            result += DOLLAR_SIGN;
            result += ModifierListGenerator.generate(modifiers);
            result += CLOSE_SQUARE_BRACKET;
        }

        // Domain list (if any)
        result += DomainListGenerator.generate(node.domains);

        return result;
    }
}
