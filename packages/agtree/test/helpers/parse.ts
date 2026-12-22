import type { ParserCapacity } from '../../src/ast-builder/capacity';
import { DeclarationListAstBuilder } from '../../src/ast-builder/cosmetic/declaration-list/declaration-list';
import { SelectorListAstBuilder } from '../../src/ast-builder/cosmetic/selector-list/selector-list';
import { LogicalExpressionAstBuilder } from '../../src/ast-builder/misc/logical-expression';
import { ModifierListAstBuilder } from '../../src/ast-builder/misc/modifier-list';
import { ParameterListAstBuilder } from '../../src/ast-builder/misc/parameter-list';
import type { ParseOptions } from '../../src/ast-builder/options';
import { RuleParserPipeline, type StructuralParseResult } from '../../src/ast-builder/rule-parser';
import { parseMethodList, parseStealthOptionList } from '../../src/ast-utils/parsing';
import { isCssWhitespace } from '../../src/css/tokenizer/css-token-utils';
import { CapacityOverflowError, REGION_TOKENS } from '../../src/errors/capacity-overflow-error';
import { FilterListPipeline } from '../../src/filter-list/pipeline';
import { FilterListScanner } from '../../src/filter-list/scanner';
import type { FilterListParseOptions } from '../../src/filter-list/types';
import { FilterListGenerator } from '../../src/generator/filterlist-generator';
import { RuleGenerator } from '../../src/generator/rule-generator';
import { MAX_TOKEN_CAPACITY } from '../../src/limits';
import type {
    AnyExpressionNode,
    AnyRule,
    CssDeclarationList,
    FilterList,
    MethodList,
    ModifierList,
    ParameterList,
    ScriptletInjectionRuleBody,
    SelectorList,
    StealthOptionList,
} from '../../src/nodes';
import { CosmeticRuleType, NetworkRuleType, RuleCategory } from '../../src/nodes';
import { CosmeticRuleDataReader, NetworkRuleDataReader, RuleKind } from '../../src/parser';
import {
    createParserContext,
    initParserContext,
    type ParserContext,
    tokenStart,
} from '../../src/parser/context';
import { DEFAULT_MAX_DECLARATIONS } from '../../src/parser/css/declaration-list/constants';
import { DeclarationListParser } from '../../src/parser/css/declaration-list/declaration-list';
import { DEFAULT_MAX_COMPLEX } from '../../src/parser/css/selector-list/constants';
import { SelectorListParser } from '../../src/parser/css/selector-list/selector-list';
import { LogicalExpressionParser } from '../../src/parser/misc/logical-expression';
import { ModifierListParser } from '../../src/parser/misc/modifier-list';
import { ParameterListParser } from '../../src/parser/misc/parameter-list';
import { NR_MODIFIER_RECORDS_OFFSET } from '../../src/parser/network/constants';
import { TokenType } from '../../src/tokenizer/token-types';
import { Tokenizer } from '../../src/tokenizer/tokenizer';
import { QuoteUtils } from '../../src/utils/quotes';
import { type CursorSnapshot, fromAst } from '../cases/_facts';
import { type CaseOptions, DialectConfiguration } from '../cases/_schema';

/**
 * Scriptlet and hint parameter-list dialects.
 */
export enum ParameterComponentDialect {
    Adg = 'adg',
    Ubo = 'ubo',
    Abp = 'abp',
}

/**
 * Case options plus planned options exercised only by corpus runners.
 */
export type CaseParseOptions = CaseOptions & {
    /**
     * Planned raw-source retention option.
     */
    raws?: boolean;
};

/**
 * Maps planned case options and a dialect set to the current parser API.
 *
 * @param options Planned case options.
 * @param configuration Dialect configuration.
 *
 * @returns Current parser options.
 */
export function mapCaseOptions(
    options: CaseParseOptions = {},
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
 * Current reusable rule parser type used by safety-net runners.
 */
export type AstParser = RuleParserPipeline;

/**
 * Current reusable list parser type used by safety-net runners.
 */
export type ListParser = FilterListPipeline;

/**
 * Creates a rule parser with optional initial capacities.
 *
 * @param capacity Initial parser capacities.
 *
 * @returns Reusable rule parser.
 */
export function createAstParser(capacity?: ParserCapacity): AstParser {
    return new RuleParserPipeline(capacity);
}

/**
 * Creates a reusable filter list parser.
 *
 * @returns Reusable list parser.
 */
export function createListParser(): ListParser {
    return new FilterListPipeline();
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
    options: CaseParseOptions = {},
    configuration = DialectConfiguration.Default,
): AnyRule {
    return createAstParser().parse(input, mapCaseOptions(options, configuration));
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
        const modifiers = Array.from({ length: reader.modifierCount }, (_, index) => {
            const name = `${reader.isModifierNegated(index) ? '~' : ''}${reader.getModifierName(index)}`;
            const value = reader.getModifierValue(index);
            return value === null ? name : `${name}=${value}`;
        });
        return {
            pattern: reader.getPattern(),
            exception: reader.exception,
            ...(modifiers.length > 0 ? { modifiers } : {}),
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
    options: CaseParseOptions = {},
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
    options: CaseParseOptions = {},
    tolerant = false,
    configuration = DialectConfiguration.Default,
): FilterList {
    const parserOptions: FilterListParseOptions = {
        ...mapCaseOptions(options, configuration),
        tolerant,
    };
    return createListParser().parse(input, parserOptions);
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
 * Parses a modifier-list component.
 *
 * @param input Component text.
 * @param locations Whether to include locations.
 *
 * @returns Parsed modifier list.
 */
export function parseModifierListComponent(input: string, locations = false): ModifierList {
    const tokenizer = new Tokenizer(1024);
    tokenizer.setSource(input, 0);
    const ctx = createParserContext(1024);
    initParserContext(ctx, input, tokenizer, 0);
    ModifierListParser.parse(ctx, 0, NR_MODIFIER_RECORDS_OFFSET, 0);
    const result = ModifierListAstBuilder.parse(input, ctx.data, locations);
    if (!result) {
        throw new Error('Modifier-list component parser returned no list');
    }
    return result;
}

/**
 * Parses a method-list component.
 *
 * @param input Component text.
 * @param locations Whether to include locations.
 *
 * @returns Parsed method list.
 */
export function parseMethodComponent(input: string, locations = false): MethodList {
    return parseMethodList(input, locations);
}

/**
 * Parses a stealth-option-list component.
 *
 * @param input Component text.
 * @param locations Whether to include locations.
 *
 * @returns Parsed stealth option list.
 */
export function parseStealthComponent(input: string, locations = false): StealthOptionList {
    return parseStealthOptionList(input, locations);
}

/**
 * Tokenizes a CSS component and initializes its parser context.
 *
 * @param input Complete component source.
 *
 * @returns Initialized component parser context.
 */
function createCssComponentContext(input: string): ParserContext {
    const tokenizer = new Tokenizer(1024);
    tokenizer.setSource(input, 0);
    while (!tokenizer.eof()) {
        const requested = Math.min(tokenizer.types.length * 2, MAX_TOKEN_CAPACITY);
        if (requested <= tokenizer.types.length) {
            throw new CapacityOverflowError(REGION_TOKENS, requested, MAX_TOKEN_CAPACITY);
        }
        tokenizer.growCapacity(requested);
        tokenizer.setSource(input, 0);
    }
    const ctx = createParserContext(1024);
    initParserContext(ctx, input, tokenizer, 0);
    return ctx;
}

/**
 * Parses a selector-list component.
 *
 * @param input Component text.
 * @param locations Whether to include locations.
 *
 * @returns Parsed selector list.
 */
export function parseSelectorComponent(input: string, locations = false): SelectorList {
    const ctx = createCssComponentContext(input);
    let startTi = 0;
    let endTi = ctx.tokenCount;
    while (startTi < endTi && isCssWhitespace(ctx.types[startTi])) {
        startTi += 1;
    }
    while (endTi > startTi && isCssWhitespace(ctx.types[endTi - 1])) {
        endTi -= 1;
    }
    SelectorListParser.parse(ctx, startTi, endTi, 0);
    return SelectorListAstBuilder.parse(
        input,
        ctx.data,
        0,
        DEFAULT_MAX_COMPLEX,
        tokenStart(ctx, startTi),
        endTi > startTi ? ctx.ends[endTi - 1] : tokenStart(ctx, startTi),
        { isLocIncluded: locations },
    );
}

/**
 * Parses a declaration-list component.
 *
 * @param input Component text.
 * @param locations Whether to include locations.
 *
 * @returns Parsed declaration list.
 */
export function parseDeclarationComponent(input: string, locations = false): CssDeclarationList {
    const source = `x{${input}}`;
    const ctx = createCssComponentContext(source);
    const closeBraceTi = ctx.tokenCount - 1;
    let startTi = 2;
    let endTi = closeBraceTi;
    while (startTi < endTi && isCssWhitespace(ctx.types[startTi])) {
        startTi += 1;
    }
    while (endTi > startTi && isCssWhitespace(ctx.types[endTi - 1])) {
        endTi -= 1;
    }
    DeclarationListParser.parse(ctx, startTi, endTi, 0);
    const listStart = startTi < endTi ? tokenStart(ctx, startTi) : tokenStart(ctx, closeBraceTi);
    const listEnd = startTi < endTi ? ctx.ends[endTi - 1] : listStart;
    return DeclarationListAstBuilder.parse(
        source,
        ctx.data,
        0,
        DEFAULT_MAX_DECLARATIONS,
        listStart,
        listEnd,
        { isLocIncluded: locations },
    );
}

/**
 * Parses a preprocessor logical expression component.
 *
 * @param input Component text.
 * @param locations Whether to include locations.
 *
 * @returns Parsed logical expression.
 */
export function parseLogicalComponent(input: string, locations = false): AnyExpressionNode {
    const tokenizer = new Tokenizer(1024);
    tokenizer.setSource(input, 0);
    const ctx = createParserContext(1024);
    initParserContext(ctx, input, tokenizer, 0);
    LogicalExpressionParser.parse(ctx, 0, ctx.tokenCount, ctx.data);
    return LogicalExpressionAstBuilder.parse(input, ctx.data, locations);
}

/**
 * Parses a scriptlet or hint parameter-list component.
 *
 * @param input Component text.
 * @param dialect Parameter-list dialect.
 * @param locations Whether to include locations.
 *
 * @returns Parsed parameter list.
 */
export function parseParameterComponent(
    input: string,
    dialect: ParameterComponentDialect,
    locations = false,
): ParameterList {
    const tokenizer = new Tokenizer(1024);
    tokenizer.setSource(input, 0);
    const ctx = createParserContext(1024);
    initParserContext(ctx, input, tokenizer, 0);
    const separator = dialect === ParameterComponentDialect.Abp ? TokenType.Whitespace : TokenType.Comma;
    ParameterListParser.parse(
        ctx,
        0,
        ctx.tokenCount,
        0,
        input.length,
        ctx.data,
        separator,
        dialect === ParameterComponentDialect.Adg,
    );
    return ParameterListAstBuilder.parse(input, ctx.data, locations);
}

/**
 * Parses a complete scriptlet-call body through its dialect rule parser.
 *
 * @param input Scriptlet body text.
 * @param dialect Scriptlet dialect.
 * @param locations Whether to include locations.
 *
 * @returns Parsed scriptlet body.
 */
export function parseScriptletComponent(
    input: string,
    dialect: ParameterComponentDialect,
    locations = false,
): ScriptletInjectionRuleBody {
    let separator = '##';
    if (dialect === ParameterComponentDialect.Adg) {
        separator = '#%#';
    } else if (dialect === ParameterComponentDialect.Abp) {
        separator = '#$#';
    }
    const rule = parseAst(`example.com${separator}${input}`, { locations });
    if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
        throw new Error('Scriptlet component parser selected another rule family');
    }
    return rule.body;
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
    compiled: string[];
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
