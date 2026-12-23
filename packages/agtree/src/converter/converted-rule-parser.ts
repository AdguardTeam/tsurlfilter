/**
 * @file Parser of converted rules.
 */

import { AdblockSyntaxError } from '../errors/adblock-syntax-error';
import { RuleConversionError } from '../errors/rule-conversion-error';
import { RuleGenerator } from '../generator';
import {
    type AnyRule,
    CosmeticRuleType,
    NodeType,
    RuleCategory,
} from '../nodes';

import { CONVERTER_PARSE_OPTIONS } from './parse-options';
import { sharedRuleParser } from './shared-rule-parser';

/**
 * Parses the text of converted rules, so the returned nodes are the same as the
 * nodes that a parser gives for that text.
 */
export class ConvertedRuleParser {
    /**
     * Parses the text of the converted rules.
     *
     * @param original Original rule. The bodies that are raw in this rule stay
     * raw in the converted rules.
     * @param converted Converted rules.
     *
     * @returns Nodes of the converted rules.
     *
     * @throws If the text of a converted rule is not a valid rule.
     */
    public static parse(original: AnyRule, converted: AnyRule[]): AnyRule[] {
        const isBodyRaw = ConvertedRuleParser.hasRawBody(original);
        const options = {
            ...CONVERTER_PARSE_OPTIONS,
            parseHtmlFilteringRuleBodies: !isBodyRaw,
            parseCssSelectorList: !isBodyRaw,
            parseCssDeclarationList: !isBodyRaw,
        };

        try {
            return converted.map((rule) => ConvertedRuleParser.parseText(rule, options));
        } finally {
            // Release the rule text and the grown token buffers
            sharedRuleParser.reset();
        }
    }

    /**
     * Parses the text of one converted rule.
     *
     * @param rule Converted rule.
     * @param options Parse options.
     *
     * @returns Parsed rule.
     *
     * @throws If the text is not a valid rule of the same category.
     */
    private static parseText(rule: AnyRule, options: typeof CONVERTER_PARSE_OPTIONS): AnyRule {
        const text = RuleGenerator.generate(rule);

        let parsed: AnyRule;
        try {
            parsed = sharedRuleParser.parse(text, options);
        } catch (error) {
            if (error instanceof AdblockSyntaxError) {
                throw new RuleConversionError(`The converted rule is not valid: ${error.message}`);
            }
            throw error;
        }

        if (parsed.category !== rule.category) {
            throw new RuleConversionError('The converted rule is not valid: it has another meaning');
        }

        return parsed;
    }

    /**
     * Checks whether the CSS or HTML filtering body of a rule is raw.
     *
     * @param rule Rule.
     *
     * @returns Whether the rule has a raw body.
     */
    private static hasRawBody(rule: AnyRule): boolean {
        if (rule.category !== RuleCategory.Cosmetic) {
            return false;
        }

        switch (rule.type) {
            case CosmeticRuleType.HtmlFilteringRule:
                return rule.body.type === NodeType.Raw;
            case CosmeticRuleType.CssInjectionRule:
                return rule.body.selectorList.type === NodeType.Raw;
            default:
                return false;
        }
    }
}
