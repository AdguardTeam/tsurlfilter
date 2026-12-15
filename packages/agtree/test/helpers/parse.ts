import { CssAtRulePipeline } from '../../src/ast-builder/cosmetic/atrule';
import { CssRuleAstBuilder } from '../../src/ast-builder/cosmetic/rule';
import type { ParseOptions } from '../../src/ast-builder/options';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import type { StructuralParseResult } from '../../src/ast-builder/rule-parser';
import {
    parseAppList,
    parseDomainList,
    parseMethodList,
    parseModifier,
    parseStealthOptionList,
} from '../../src/ast-utils/parsing';
import type { FilterListParseOptions } from '../../src/filter-list';
import { FilterListPipeline, FilterListScanner } from '../../src/filter-list';
import { FilterListGenerator } from '../../src/generator/filterlist-generator';
import { RuleGenerator } from '../../src/generator/rule-generator';
import type { AnyRule, FilterList } from '../../src/nodes';
import { CosmeticRuleType, NetworkRuleType, RuleCategory } from '../../src/nodes';
import { CosmeticRuleDataReader, NetworkRuleDataReader, RuleKind } from '../../src/parser';
import { createParserContext, initParserContext, type ParserContext } from '../../src/parser/context';
import { CssRuleParser } from '../../src/parser/css/rule';
import { Tokenizer } from '../../src/tokenizer/tokenizer';
import { QuoteUtils } from '../../src/utils/quotes';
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
        ignoreCosmetic: options.ignoreCosmetic,
        ignoreNetwork: options.ignoreNetwork,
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

type StructuralFacts = Partial<Omit<CursorSnapshot, 'kind' | 'type' | 'syntax' | 'unsupportedFacts'>>;

/**
 * Decodes syntactic outer quotes and escaped delimiters in a structural parameter.
 *
 * @param parameter Raw structural parameter.
 *
 * @returns Parameter value matching the AST parameter representation.
 */
function scriptletParameterValue(parameter: string): string {
    const quote = parameter[0];
    if (parameter.length < 2 || !['\'', '"', '`'].includes(quote) || parameter.at(-1) !== quote) {
        return parameter;
    }
    let backslashes = 0;
    for (let index = parameter.length - 2; index >= 0 && parameter[index] === '\\'; index -= 1) {
        backslashes += 1;
    }
    return backslashes % 2 === 0 ? QuoteUtils.removeQuotesAndUnescape(parameter) : parameter;
}

/**
 * Reads all supported fields before AST building can mutate structural state.
 *
 * @param structural Structural parser result.
 *
 * @returns Structural behavior facts.
 */
function readStructuralFacts(structural: StructuralParseResult): StructuralFacts {
    if (structural.kind === RuleKind.Network) {
        const reader = new NetworkRuleDataReader(structural.ctx);
        return {
            pattern: reader.getPattern(),
            exception: reader.exception,
            modifiers: Array.from({ length: reader.modifierCount }, (_, index) => {
                const name = `${reader.isModifierNegated(index) ? '~' : ''}${reader.getModifierName(index)}`;
                const value = reader.getModifierValue(index);
                return value === null ? name : `${name}=${value}`;
            }),
        };
    }
    if (structural.kind === RuleKind.Cosmetic) {
        const reader = new CosmeticRuleDataReader(structural.ctx);
        const parameters = reader.getScriptletParams();
        return {
            domains: reader.getDomains().map((domain) => `${domain.exception ? '~' : ''}${domain.value}`),
            exception: reader.exception,
            body: reader.getBody(),
            args: parameters.map(scriptletParameterValue),
        };
    }
    return {};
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
    const structuralFacts = readStructuralFacts(structural);
    const ast = parser.parseFromCurrentCtx(input, structural.kind, parserOptions, structural.isHostCandidate);
    const snapshot: CursorSnapshot = { ...fromAst(ast), syntax: ast.syntax };
    if (ast.category === RuleCategory.Network && ast.type === NetworkRuleType.NetworkRule) {
        Object.assign(snapshot, structuralFacts);
    } else if (ast.category === RuleCategory.Cosmetic) {
        const { args: structuralArgs, ...cosmeticFacts } = structuralFacts;
        Object.assign(snapshot, cosmeticFacts);
        if (ast.type !== CosmeticRuleType.JsInjectionRule) {
            delete snapshot.body;
        }
        if (ast.type === CosmeticRuleType.ScriptletInjectionRule) {
            if (ast.body.children.length > 1) {
                delete snapshot.args;
                snapshot.unsupportedFacts = ['args'];
            } else {
                snapshot.args = structuralArgs ?? [];
            }
        }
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

/**
 * A parser call represented in the golden input table.
 */
export interface GoldenParseInstruction {
    /**
     * Unique golden input identifier.
     */
    id: string;

    /**
     * Source text to parse.
     */
    input: string;

    /**
     * Parser entry point, defaulting to a single rule.
     */
    kind?: 'rule' | 'list' | 'domainList' | 'appList' | 'methodList'
    | 'stealthOptionList' | 'modifier' | 'atRule' | 'cssRule';

    /**
     * Planned parser options for the input.
     */
    options?: CaseOptions;

    /**
     * Whether list parsing should retain invalid rules.
     */
    tolerant?: boolean;
}

/**
 * Removes location properties from a plain AST.
 *
 * @param value AST to project.
 *
 * @returns AST without location properties.
 */
function withoutLocations(value: unknown): unknown {
    return JSON.parse(JSON.stringify(value, (key, item) => (
        key === 'start' || key === 'end' ? undefined : item
    )));
}

/**
 * Parses one golden input through its public or current fragment API.
 *
 * @param instruction Parser call to execute.
 * @param locations Whether locations are requested.
 *
 * @returns Complete plain AST.
 */
export function parseGolden(instruction: GoldenParseInstruction, locations: boolean): unknown {
    const options = { ...instruction.options, locations };
    switch (instruction.kind ?? 'rule') {
        case 'rule':
            return parseAst(instruction.input, options);
        case 'list':
            return parseList(instruction.input, options, instruction.tolerant);
        case 'domainList': {
            const result = parseDomainList(instruction.input);
            return locations ? result : withoutLocations(result);
        }
        case 'appList':
            return parseAppList(instruction.input, locations);
        case 'methodList':
            return parseMethodList(instruction.input, locations);
        case 'stealthOptionList':
            return parseStealthOptionList(instruction.input, locations);
        case 'modifier':
            return parseModifier(instruction.input, locations);
        case 'atRule':
            return new CssAtRulePipeline().parse(instruction.input, { isLocIncluded: locations });
        case 'cssRule': {
            const tokenizer = new Tokenizer(1024);
            tokenizer.setSource(instruction.input, 0);
            const ctx = createParserContext(1024);
            initParserContext(ctx, instruction.input, tokenizer, 0);
            CssRuleParser.parse(ctx, 0, ctx.tokenCount, 0);
            return CssRuleAstBuilder.parse(
                ctx,
                instruction.input,
                ctx.data,
                0,
                0,
                instruction.input.length,
                { isLocIncluded: locations },
            );
        }
        default:
            throw new Error('Unknown golden parser kind');
    }
}

/**
 * Compiles one scanned rule through the current structural readers.
 *
 * @param kind Structural rule kind.
 * @param source Complete list source.
 * @param start Rule start offset.
 * @param end Rule end offset.
 * @param ctx Current parser context.
 *
 * @returns Compiled rule text.
 */
function compileScannedRule(
    kind: RuleKind,
    source: string,
    start: number,
    end: number,
    ctx: ParserContext,
): string {
    if (kind === RuleKind.Network) {
        return new NetworkRuleDataReader(ctx).getPattern();
    }
    if (kind === RuleKind.Cosmetic) {
        return new CosmeticRuleDataReader(ctx).getBody();
    }
    return source.slice(start, end);
}

/**
 * Compiles every non-empty rule in a scanner loop.
 *
 * @param source Filter list source.
 *
 * @returns Compiled rules.
 */
export function compileFilterList(source: string): string[] {
    const compiled: string[] = [];
    new FilterListScanner().scan(source, (kind, start, end, ctx) => {
        compiled.push(compileScannedRule(kind, source, start, end, ctx));
    }, () => {});
    return compiled;
}

/**
 * Runs a fresh one-shot parse inside every scanner callback.
 *
 * @param source Filter list source.
 * @param oneShotInput Rule to parse in each callback.
 *
 * @returns Outer compiled rules and inner one-shot types.
 */
export function parseInsideScan(source: string, oneShotInput: string): {
    /**
     * The compiled value.
     */
    compiled: string[];
    /**
     * The one shot value.
     */
    oneShot: string[];
} {
    const compiled: string[] = [];
    const oneShot: string[] = [];
    new FilterListScanner().scan(source, (kind, start, end, ctx) => {
        compiled.push(compileScannedRule(kind, source, start, end, ctx));
        oneShot.push(parseAst(oneShotInput).type);
    }, () => {});
    return { compiled, oneShot };
}
