/**
 * @file Parser of converted rules.
 */

import { type ParseOptions } from '../ast-builder/options';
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
 * Matches a `\\` that can escape the closing quote of a scriptlet argument, or
 * that stands before a quote in it.
 */
const UNSAFE_ESCAPE_REGEX = /\\(?:['"]|$)/;

/**
 * Parses the text of converted rules, so the returned nodes are the same as the
 * nodes that a parser gives for that text.
 */
export class ConvertedRuleParser {
    /**
     * Parses the text of the converted rules.
     *
     * @param original Original rule.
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
        if (converted.every(ConvertedRuleParser.isValidScriptletRule)) {
            return converted.map(RuleGenerator.generate);
        }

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
        read: (text: string, rule: AnyRule, options: ParseOptions) => T,
    ): T[] {
        const options = ConvertedRuleParser.getParseOptions(original);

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
     * Gets the options for the text of the converted rules. A part of the body of
     * an HTML filtering or CSS injection rule that is raw in the original rule
     * stays raw.
     *
     * @param original Original rule.
     *
     * @returns Parse options.
     */
    private static getParseOptions(original: AnyRule): ParseOptions {
        if (original.category === RuleCategory.Cosmetic) {
            if (original.type === CosmeticRuleType.HtmlFilteringRule) {
                return {
                    ...CONVERTER_PARSE_OPTIONS,
                    parseHtmlFilteringRuleBodies: original.body.type !== NodeType.Raw,
                };
            }
            if (original.type === CosmeticRuleType.CssInjectionRule) {
                return {
                    ...CONVERTER_PARSE_OPTIONS,
                    parseCssSelectorList: original.body.selectorList.type !== NodeType.Raw,
                    parseCssDeclarationList: original.body.declarationList?.type !== NodeType.Raw,
                };
            }
        }

        return CONVERTER_PARSE_OPTIONS;
    }

    /**
     * Checks whether a converted rule is a scriptlet rule with a valid text.
     *
     * The converter writes the arguments of the call in quotes and escapes the
     * quotes in them. Without a name, or with a `\\` before a quote or at the end
     * of an argument, the text can be invalid. Reading the text of every rule
     * again would take most of the time of the conversion of a list.
     *
     * @param rule Converted rule.
     *
     * @returns Whether the text of the rule needs no other check.
     */
    private static isValidScriptletRule(rule: AnyRule): boolean {
        return rule.category === RuleCategory.Cosmetic
            && rule.type === CosmeticRuleType.ScriptletInjectionRule
            && rule.modifiers === undefined
            && rule.body.children.length > 0
            && rule.body.children.every(({ children }) => !!children[0]?.value
                && !children.some((parameter) => parameter && UNSAFE_ESCAPE_REGEX.test(parameter.value)));
    }
}
