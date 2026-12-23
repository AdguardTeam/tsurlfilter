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
import { RuleKind } from '../parser';

import { CONVERTER_PARSE_OPTIONS } from './parse-options';
import { sharedRuleParser } from './shared-rule-parser';

/**
 * Rule category of each structural rule kind.
 */
const CATEGORY_BY_KIND = {
    [RuleKind.Network]: RuleCategory.Network,
    [RuleKind.Comment]: RuleCategory.Comment,
    [RuleKind.Cosmetic]: RuleCategory.Cosmetic,
} as const;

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
        return ConvertedRuleParser.run(original, converted, (text, rule, options) => {
            const parsed = sharedRuleParser.parse(text, options);
            ConvertedRuleParser.checkCategory(rule, parsed.category);

            return parsed;
        });
    }

    /**
     * Generates the text of the converted rules and checks that it is valid.
     * It gives the same errors as {@link parse}, but does not build nodes.
     *
     * @param original Original rule.
     * @param converted Converted rules.
     *
     * @returns Texts of the converted rules.
     *
     * @throws If the text of a converted rule is not a valid rule.
     */
    public static generate(original: AnyRule, converted: AnyRule[]): string[] {
        return ConvertedRuleParser.run(original, converted, (text, rule, options) => {
            const { kind } = sharedRuleParser.parseStructural(text, options);
            ConvertedRuleParser.checkCategory(rule, CATEGORY_BY_KIND[kind]);

            return text;
        });
    }

    /**
     * Reads the text of every converted rule with the shared parser.
     *
     * @param original Original rule.
     * @param converted Converted rules.
     * @param read Function that reads the text of one converted rule.
     *
     * @returns Results of the function.
     *
     * @throws If the text of a converted rule is not a valid rule.
     */
    private static run<T>(
        original: AnyRule,
        converted: AnyRule[],
        read: (text: string, rule: AnyRule, options: typeof CONVERTER_PARSE_OPTIONS) => T,
    ): T[] {
        const isBodyRaw = ConvertedRuleParser.hasRawBody(original);
        const options = {
            ...CONVERTER_PARSE_OPTIONS,
            parseHtmlFilteringRuleBodies: !isBodyRaw,
            parseCssSelectorList: !isBodyRaw,
            parseCssDeclarationList: !isBodyRaw,
        };

        try {
            return converted.map((rule) => read(RuleGenerator.generate(rule), rule, options));
        } catch (error) {
            if (error instanceof AdblockSyntaxError) {
                throw new RuleConversionError(`The converted rule is not valid: ${error.message}`);
            }
            throw error;
        } finally {
            // Release the rule text and the grown token buffers
            sharedRuleParser.reset();
        }
    }

    /**
     * Checks that the parser reads the converted rule as the same kind of rule.
     *
     * @param rule Converted rule.
     * @param category Category given by the parser.
     *
     * @throws If the categories are different.
     */
    private static checkCategory(rule: AnyRule, category: AnyRule['category']): void {
        if (category !== rule.category) {
            throw new RuleConversionError('The converted rule is not valid: it has another meaning');
        }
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
