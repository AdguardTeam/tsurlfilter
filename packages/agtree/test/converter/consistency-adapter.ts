import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import type { ConversionResult, NodeConversionResult } from '../../src/converter/base-interfaces/conversion-result';
import { FilterListConverter } from '../../src/converter/filter-list';
import type { FilterListConversionResult } from '../../src/converter/filter-list-conversion-result';
import { CONVERTER_PARSE_OPTIONS } from '../../src/converter/parse-options';
import { RawFilterListConverter } from '../../src/converter/raw-filter-list';
import { RawRuleConverter } from '../../src/converter/raw-rule';
import { RuleConverter } from '../../src/converter/rule';
import { FilterListGenerator } from '../../src/generator/filter-list-generator';
import { RuleGenerator } from '../../src/generator/rule-generator';
import type { AnyRule, FilterList } from '../../src/nodes';
import { FilterListPipeline } from '../../src/parser/filter-list-parser';

/**
 * Conversion targets supported by the consistency runner.
 */
export enum ConversionTarget {
    /**
     * AdGuard syntax.
     */
    AdGuard = 'adg',

    /**
     * The uBlock Origin syntax.
     */
    Ubo = 'ubo',
}

/**
 * Adapter for running the same consistency checks against converter designs.
 */
export interface ConverterConsistencyAdapter {
    /**
     * Parses one rule at the converter's required detail level.
     */
    parseRule(source: string): AnyRule;

    /**
     * Converts one parsed rule.
     */
    convertRule(rule: AnyRule, target: ConversionTarget): NodeConversionResult<AnyRule>;

    /**
     * Converts one rule through the text adapter.
     */
    convertRawRule(source: string, target: ConversionTarget): ConversionResult<string, string[]>;

    /**
     * Parses a tolerant list at the converter's required detail level.
     */
    parseList(source: string): FilterList;

    /**
     * Converts one parsed list.
     */
    convertList(list: FilterList, target: ConversionTarget): ConversionResult<FilterList>;

    /**
     * Converts one list through the text adapter.
     */
    convertRawList(source: string, target: ConversionTarget): FilterListConversionResult;

    /**
     * Generates one rule node.
     */
    generateRule(rule: AnyRule): string;

    /**
     * Generates one list node.
     */
    generateList(list: FilterList): string;
}

/**
 * Checks that the current adapter supports the requested target.
 *
 * @param target Conversion target.
 */
function assertCurrentTarget(target: ConversionTarget): void {
    if (target !== ConversionTarget.AdGuard && target !== ConversionTarget.Ubo) {
        throw new RangeError(`Unsupported conversion target: ${target}`);
    }
}

/**
 * Current AST and text converter adapter.
 */
export const currentConverterAdapter: ConverterConsistencyAdapter = {
    parseRule(source) {
        return new RuleParserPipeline().parse(source, CONVERTER_PARSE_OPTIONS);
    },
    convertRule(rule, target) {
        assertCurrentTarget(target);
        return target === ConversionTarget.Ubo
            ? RuleConverter.convertToUbo(rule)
            : RuleConverter.convertToAdg(rule);
    },
    convertRawRule(source, target) {
        assertCurrentTarget(target);
        return target === ConversionTarget.Ubo
            ? RawRuleConverter.convertToUbo(source) as ConversionResult<string, string[]>
            : RawRuleConverter.convertToAdg(source);
    },
    parseList(source) {
        return new FilterListPipeline().parse(source, { ...CONVERTER_PARSE_OPTIONS, tolerant: true });
    },
    convertList(list, target) {
        assertCurrentTarget(target);
        return target === ConversionTarget.Ubo
            ? FilterListConverter.convertToUbo(list) as ConversionResult<FilterList>
            : FilterListConverter.convertToAdg(list, true);
    },
    convertRawList(source, target) {
        assertCurrentTarget(target);
        return target === ConversionTarget.Ubo
            ? RawFilterListConverter.convertToUbo(source) as unknown as FilterListConversionResult
            : RawFilterListConverter.convertToAdg(source);
    },
    generateRule(rule) {
        return RuleGenerator.generate(rule);
    },
    generateList(list) {
        return FilterListGenerator.generate(list, false);
    },
};
