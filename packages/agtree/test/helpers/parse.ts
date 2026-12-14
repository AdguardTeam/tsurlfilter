import type { ParseOptions } from '../../src/ast-builder/options';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import type { FilterListParseOptions } from '../../src/filter-list';
import { FilterListPipeline } from '../../src/filter-list';
import { FilterListGenerator } from '../../src/generator/filterlist-generator';
import { RuleGenerator } from '../../src/generator/rule-generator';
import type { AnyRule, FilterList } from '../../src/nodes';
import { NetworkRuleType, RuleCategory } from '../../src/nodes';
import { CosmeticRuleDataReader, NetworkRuleDataReader } from '../../src/parser';
import { type CursorSnapshot, fromAst } from '../cases/_facts';
import { type CaseOptions, DialectConfiguration } from '../cases/_schema';

/**
 * Maps planned case options and a dialect set to the current parser API.
 *
 * @param options Planned case options.
 * @param configuration Dialect configuration.
 *
 * @returns Current parser options.
 */
export function mapCaseOptions(
    options: CaseOptions = {},
    configuration = DialectConfiguration.Default,
): ParseOptions {
    const ubo = configuration !== DialectConfiguration.AdGuard
        && configuration !== DialectConfiguration.Abp
        && configuration !== DialectConfiguration.AdGuardAbp;
    const abp = configuration !== DialectConfiguration.AdGuard
        && configuration !== DialectConfiguration.Ubo
        && configuration !== DialectConfiguration.AdGuardUbo;
    return {
        isLocIncluded: options.locations,
        parseHostRules: options.hostRules,
        parseCssSelectorList: options.bodies?.selectors,
        parseCssDeclarationList: options.bodies?.declarations,
        parseHtmlFilteringRuleBodies: options.bodies?.html,
        parseUboSpecificRules: ubo,
        parseAbpSpecificRules: abp,
    };
}

/**
 * Parses one rule through the current AST API.
 *
 * @param input Rule text.
 * @param options Planned parse options.
 * @param configuration Dialect configuration.
 *
 * @returns Parsed rule.
 */
export function parseAst(
    input: string,
    options: CaseOptions = {},
    configuration = DialectConfiguration.Default,
): AnyRule {
    return new RuleParserPipeline().parse(input, mapCaseOptions(options, configuration));
}

/**
 * Parses one rule through today's structural-reader cursor adapter.
 *
 * @param input Rule text.
 * @param options Planned parse options.
 * @param configuration Dialect configuration.
 *
 * @returns Comparable cursor snapshot.
 */
export function parseCursor(
    input: string,
    options: CaseOptions = {},
    configuration = DialectConfiguration.Default,
): CursorSnapshot {
    const parser = new RuleParserPipeline();
    const parserOptions = mapCaseOptions(options, configuration);
    const structural = parser.parseStructural(input, parserOptions);
    const ast = parser.parseFromCurrentCtx(input, structural.kind, parserOptions, structural.isHostCandidate);
    const snapshot: CursorSnapshot = { ...fromAst(ast), syntax: ast.syntax };
    if (ast.category === RuleCategory.Network && ast.type === NetworkRuleType.NetworkRule) {
        const reader = new NetworkRuleDataReader(structural.ctx);
        snapshot.pattern = reader.getPattern();
        snapshot.exception = reader.exception;
        snapshot.modifiers = Array.from({ length: reader.modifierCount }, (_, index) => {
            const name = `${reader.isModifierNegated(index) ? '~' : ''}${reader.getModifierName(index)}`;
            const value = reader.getModifierValue(index);
            return value === null ? name : `${name}=${value}`;
        });
    } else if (ast.category === RuleCategory.Cosmetic) {
        const reader = new CosmeticRuleDataReader(structural.ctx);
        snapshot.domains = reader.getDomains().map((domain) => `${domain.exception ? '~' : ''}${domain.value}`);
        snapshot.exception = reader.exception;
    }
    return snapshot;
}

/**
 * Parses a filter list through the current list API.
 *
 * @param input List text.
 * @param options Planned parse options.
 * @param tolerant Whether invalid rules become AST nodes.
 * @param configuration Dialect configuration.
 *
 * @returns Parsed filter list.
 */
export function parseList(
    input: string,
    options: CaseOptions = {},
    tolerant = false,
    configuration = DialectConfiguration.Default,
): FilterList {
    const parserOptions: FilterListParseOptions = {
        ...mapCaseOptions(options, configuration),
        tolerant,
    };
    return new FilterListPipeline().parse(input, parserOptions);
}

/**
 * Generates one rule.
 *
 * @param ast Rule to generate.
 *
 * @returns Generated rule text.
 */
export function generateRule(ast: AnyRule): string {
    return RuleGenerator.generate(ast);
}

/**
 * Generates a filter list.
 *
 * @param ast List to generate.
 *
 * @returns Generated list text.
 */
export function generateList(ast: FilterList): string {
    return FilterListGenerator.generate(ast, false);
}
