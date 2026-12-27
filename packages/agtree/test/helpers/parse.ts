import type { ParserCapacity } from '../../src/ast-builder/capacity';
import { CommentAstBuilder } from '../../src/ast-builder/comment/comment';
import { CssInjectionAstBuilder } from '../../src/ast-builder/cosmetic/css-injection';
import { DeclarationListAstBuilder } from '../../src/ast-builder/cosmetic/declaration-list/declaration-list';
import { ElementHidingAstBuilder } from '../../src/ast-builder/cosmetic/element-hiding';
import { HtmlFilteringAstBuilder } from '../../src/ast-builder/cosmetic/html-filtering';
import { JsInjectionAstBuilder } from '../../src/ast-builder/cosmetic/js-injection';
import { CssRuleAstBuilder } from '../../src/ast-builder/cosmetic/rule';
import { ScriptletInjectionAstBuilder } from '../../src/ast-builder/cosmetic/scriptlet-injection';
import { SelectorListAstBuilder } from '../../src/ast-builder/cosmetic/selector-list/selector-list';
import { UboCssInjectionAstBuilder } from '../../src/ast-builder/cosmetic/ubo-css-injection';
import { LogicalExpressionAstBuilder } from '../../src/ast-builder/misc/logical-expression';
import { ModifierListAstBuilder } from '../../src/ast-builder/misc/modifier-list';
import { ParameterListAstBuilder } from '../../src/ast-builder/misc/parameter-list';
import { HostRuleAstBuilder } from '../../src/ast-builder/network/host-rule';
import { NetworkRuleAstBuilder } from '../../src/ast-builder/network/network-rule';
import type { ParseOptions } from '../../src/ast-builder/options';
import { RuleParserPipeline, type StructuralParseResult } from '../../src/ast-builder/rule-parser';
import {
    parseAppList,
    parseDomainList,
    parseMethodList,
    parseModifier,
    parseStealthOptionList,
} from '../../src/ast-utils/parsing';
import { ProductCode, type SpecificProductCode } from '../../src/compatibility-tables/platform';
import { isCssWhitespace } from '../../src/css/tokenizer/css-token-utils';
import { AdblockSyntaxError } from '../../src/errors/adblock-syntax-error';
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
    AppList,
    CssDeclarationList,
    CssInjectionRuleBody,
    CssRule,
    CssRuleParseOptions,
    DomainList,
    DomainListSeparator,
    FilterList,
    MethodList,
    Modifier,
    ModifierList,
    Node,
    ParameterList,
    ScriptletInjectionRuleBody,
    SelectorList,
    StealthOptionList,
} from '../../src/nodes';
import { CosmeticRuleType, NetworkRuleType, RuleCategory } from '../../src/nodes';
import { CosmeticRuleDataReader, NetworkRuleDataReader, RuleKind } from '../../src/parser';
import { CommentParser } from '../../src/parser/comment/classifier';
import {
    createParserContext,
    initParserContext,
    type ParserContext,
    tokenStart,
} from '../../src/parser/context';
import {
    CR_FLAG_BODY_ADG_SCRIPTLET,
    CR_FLAG_BODY_UBO_CSS_INJECTION,
    CR_FLAG_BODY_UBO_SCRIPTLET,
    CR_FLAGS_OFFSET,
    CR_SEP_KIND_ABP_SNIPPET,
    CR_SEP_KIND_ADG_CSS_INJECTION,
    CR_SEP_KIND_ADG_HTML_FILTERING,
    CR_SEP_KIND_ADG_JS,
    CR_SEP_KIND_MASK,
    CR_SEP_KIND_SHIFT,
    CR_SEP_KIND_UBO_HTML_FILTERING,
} from '../../src/parser/cosmetic/constants';
import { CssAtRuleParser } from '../../src/parser/css/atrule';
import { DEFAULT_MAX_DECLARATIONS } from '../../src/parser/css/declaration-list/constants';
import { DeclarationListParser } from '../../src/parser/css/declaration-list/declaration-list';
import { CssRuleParser } from '../../src/parser/css/rule';
import { DEFAULT_MAX_CHILDREN, DEFAULT_MAX_COMPLEX } from '../../src/parser/css/selector-list/constants';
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
 * Options that parse the CSS and HTML parts of a rule.
 */
export const ALL_BODIES = { selectors: true, declarations: true, html: true } as const;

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

/**
 * Parses one rule with a caller-owned pipeline.
 *
 * @param parser Reusable rule parser.
 * @param input Rule text.
 * @param options Planned parse options.
 * @param configuration Dialect configuration.
 *
 * @returns Parsed rule.
 */
export function parseAstWithParser(
    parser: AstParser,
    input: string,
    options: CaseParseOptions = {},
    configuration = DialectConfiguration.Default,
): AnyRule {
    return parser.parse(input, mapCaseOptions(options, configuration));
}

/**
 * Parses through the specialized builder for the family selected by `parseRule`.
 *
 * @param input Rule text.
 * @param archetype Rule returned by the general parser.
 * @param options Planned parse options.
 * @param configuration Dialect configuration.
 *
 * @returns Rule from the specialized parser.
 */
export function parseSpecializedRule(
    input: string,
    archetype: AnyRule,
    options: CaseParseOptions = {},
    configuration = DialectConfiguration.Default,
): AnyRule {
    const parserOptions = mapCaseOptions(options, configuration);
    const parser = createAstParser();
    const structural = parser.parseStructural(input, parserOptions);
    const { ctx } = structural;
    if (archetype.category === RuleCategory.Comment) {
        // The builder reads the records of a comment, not of another category
        if (structural.kind !== RuleKind.Comment) {
            CommentParser.parse(ctx);
        }
        return CommentAstBuilder.parse(input, ctx.data, 0, parserOptions);
    }
    if (archetype.category === RuleCategory.Network) {
        if (archetype.type === NetworkRuleType.HostRule) {
            const host = HostRuleAstBuilder.parse(input, parserOptions);
            if (!host) {
                throw new AdblockSyntaxError('Host parser rejected the input', 0, input.length);
            }
            return host;
        }
        return NetworkRuleAstBuilder.parse(input, ctx.data, 0, parserOptions);
    }
    if (archetype.category !== RuleCategory.Cosmetic) {
        return parser.parseFromCurrentCtx(input, structural.kind, parserOptions, structural.isHostCandidate);
    }
    switch (archetype.type) {
        case CosmeticRuleType.ElementHidingRule:
            return ElementHidingAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, parserOptions);
        case CosmeticRuleType.CssInjectionRule:
            if ((ctx.data[CR_FLAGS_OFFSET] & CR_FLAG_BODY_UBO_CSS_INJECTION) !== 0) {
                return UboCssInjectionAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, ctx.maxDomains, parserOptions);
            }
            return CssInjectionAstBuilder.parse(
                input,
                ctx.data,
                0,
                ctx.maxMods,
                ctx.maxDomains,
                parserOptions,
                ctx,
            );
        case CosmeticRuleType.HtmlFilteringRule:
            return HtmlFilteringAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, parserOptions);
        case CosmeticRuleType.JsInjectionRule:
            return JsInjectionAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, parserOptions);
        case CosmeticRuleType.ScriptletInjectionRule: {
            const separator = archetype.separator.value;
            let product = ProductCode.Ubo;
            if (separator.includes('%')) {
                product = ProductCode.Adg;
            } else if (separator.includes('$')) {
                product = ProductCode.Abp;
            }
            return ScriptletInjectionAstBuilder.parse(
                input,
                ctx.data,
                0,
                ctx.maxMods,
                ctx.maxDomains,
                product,
                parserOptions,
            );
        }
        default:
            throw new Error('No specialized parser for the cosmetic rule');
    }
}

/**
 * Cosmetic AST-builder families encoded by structural parser flags.
 */
enum StructuralCosmeticFamily {
    ElementHiding = 'element-hiding',
    CssInjection = 'css-injection',
    UboCssInjection = 'ubo-css-injection',
    HtmlFiltering = 'html-filtering',
    JsInjection = 'js-injection',
    ScriptletInjection = 'scriptlet-injection',
}

/**
 * Independent AST-builder selection derived from successful structural data.
 */
interface StructuralFamilyDescriptor {
    /**
     * Top-level structural rule kind.
     */
    kind: RuleKind;

    /**
     * Whether host parsing should be attempted before network parsing.
     */
    hostCandidate: boolean;

    /**
     * Selected cosmetic builder, or `null` for non-cosmetic rules.
     */
    cosmetic: StructuralCosmeticFamily | null;

    /**
     * Scriptlet dialect, or `null` for other families.
     */
    product: SpecificProductCode | null;
}

/**
 * Derives an independent builder family from structural flags.
 *
 * @param structural Successful structural parse result.
 * @param options Current parser options.
 *
 * @returns Builder family descriptor.
 */
function describeStructuralFamily(
    structural: StructuralParseResult,
    options: ParseOptions,
): StructuralFamilyDescriptor {
    const descriptor: StructuralFamilyDescriptor = {
        kind: structural.kind,
        hostCandidate: structural.isHostCandidate,
        cosmetic: null,
        product: null,
    };
    if (structural.kind !== RuleKind.Cosmetic) {
        return descriptor;
    }
    const flags = structural.ctx.data[CR_FLAGS_OFFSET];
    // Structural dispatch flags use the production bit layout.
    // eslint-disable-next-line no-bitwise
    const separator = (flags >>> CR_SEP_KIND_SHIFT) & CR_SEP_KIND_MASK;
    if (separator === CR_SEP_KIND_ADG_JS) {
        // eslint-disable-next-line no-bitwise
        if (flags & CR_FLAG_BODY_ADG_SCRIPTLET) {
            descriptor.cosmetic = StructuralCosmeticFamily.ScriptletInjection;
            descriptor.product = ProductCode.Adg;
        } else {
            descriptor.cosmetic = StructuralCosmeticFamily.JsInjection;
        }
    } else if (separator === CR_SEP_KIND_ADG_CSS_INJECTION) {
        descriptor.cosmetic = StructuralCosmeticFamily.CssInjection;
    } else if (separator === CR_SEP_KIND_ADG_HTML_FILTERING || separator === CR_SEP_KIND_UBO_HTML_FILTERING) {
        descriptor.cosmetic = StructuralCosmeticFamily.HtmlFiltering;
    } else if (separator === CR_SEP_KIND_ABP_SNIPPET) {
        descriptor.cosmetic = StructuralCosmeticFamily.ScriptletInjection;
        descriptor.product = ProductCode.Abp;
        // eslint-disable-next-line no-bitwise
    } else if (flags & CR_FLAG_BODY_UBO_SCRIPTLET) {
        descriptor.cosmetic = StructuralCosmeticFamily.ScriptletInjection;
        descriptor.product = ProductCode.Ubo;
        // eslint-disable-next-line no-bitwise
    } else if (flags & CR_FLAG_BODY_UBO_CSS_INJECTION) {
        descriptor.cosmetic = StructuralCosmeticFamily.UboCssInjection;
    } else {
        descriptor.cosmetic = StructuralCosmeticFamily.ElementHiding;
    }
    if (descriptor.product === ProductCode.Abp && options.parseAbpSpecificRules === false) {
        throw new Error('ABP snippet rules are disabled by parseAbpSpecificRules option');
    }
    if (descriptor.product === ProductCode.Ubo && options.parseUboSpecificRules === false) {
        throw new Error('uBO scriptlet rules are disabled by parseUboSpecificRules option');
    }
    return descriptor;
}

/**
 * Runs the cosmetic builder selected by a structural family descriptor.
 *
 * @param input Rule text.
 * @param structural Successful structural parse result.
 * @param descriptor Selected builder family.
 * @param options Current parser options.
 *
 * @returns Cosmetic rule from the independent AST builder.
 */
function parseDescribedCosmetic(
    input: string,
    structural: StructuralParseResult,
    descriptor: StructuralFamilyDescriptor,
    options: ParseOptions,
): AnyRule {
    const { ctx } = structural;
    switch (descriptor.cosmetic) {
        case StructuralCosmeticFamily.ElementHiding:
            return ElementHidingAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, options);
        case StructuralCosmeticFamily.CssInjection:
            return CssInjectionAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, ctx.maxDomains, options, ctx);
        case StructuralCosmeticFamily.UboCssInjection:
            return UboCssInjectionAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, ctx.maxDomains, options);
        case StructuralCosmeticFamily.HtmlFiltering:
            return HtmlFilteringAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, options);
        case StructuralCosmeticFamily.JsInjection:
            return JsInjectionAstBuilder.parse(input, ctx.data, 0, ctx.maxMods, options);
        case StructuralCosmeticFamily.ScriptletInjection:
            return ScriptletInjectionAstBuilder.parse(
                input,
                ctx.data,
                0,
                ctx.maxMods,
                ctx.maxDomains,
                descriptor.product!,
                options,
            );
        default:
            throw new Error('Structural data did not select a cosmetic AST builder');
    }
}

/**
 * Selects a specialized parser from structural data after a general rejection.
 *
 * @param input Rule text.
 * @param options Planned parse options.
 * @param configuration Dialect configuration.
 *
 * @returns Rule from the structurally selected specialized parser.
 */
export function parseStructuralSpecializedRule(
    input: string,
    options: CaseParseOptions = {},
    configuration = DialectConfiguration.Default,
): AnyRule {
    const parserOptions = mapCaseOptions(options, configuration);
    const parser = createAstParser();
    const structural = parser.parseStructural(input, parserOptions);
    const descriptor = describeStructuralFamily(structural, parserOptions);
    if (descriptor.kind === RuleKind.Comment) {
        return CommentAstBuilder.parse(input, structural.ctx.data, 0, parserOptions);
    }
    if (descriptor.kind === RuleKind.Network) {
        if (parserOptions.parseHostRules && descriptor.hostCandidate) {
            const host = HostRuleAstBuilder.parse(input, parserOptions);
            if (host) {
                return host;
            }
        }
        return NetworkRuleAstBuilder.parse(input, structural.ctx.data, 0, parserOptions);
    }
    return parseDescribedCosmetic(input, structural, descriptor, parserOptions);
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
    let index = 1;
    while (index < parameter.length && parameter[index] !== quote) {
        index += parameter[index] === '\\' ? 2 : 1;
    }
    return index === parameter.length - 1 ? QuoteUtils.removeQuotesAndUnescape(parameter) : parameter;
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
 * Parses a filter list with a caller-owned pipeline.
 *
 * @param parser Reusable list parser.
 * @param input List text.
 * @param options Planned parse options.
 * @param tolerant Whether invalid rules become AST nodes.
 * @param configuration Dialect configuration.
 *
 * @returns Parsed filter list.
 */
export function parseListWithParser(
    parser: ListParser,
    input: string,
    options: CaseParseOptions = {},
    tolerant = false,
    configuration = DialectConfiguration.Default,
): FilterList {
    const parserOptions: FilterListParseOptions = {
        ...mapCaseOptions(options, configuration),
        tolerant,
    };
    return parser.parse(input, parserOptions);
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
 * Parses a domain-list component.
 *
 * @param input Component text.
 * @param start Absolute source start.
 * @param separator Domain separator.
 *
 * @returns Parsed domain list.
 */
export function parseDomainComponent(input: string, start = 0, separator: DomainListSeparator = '|'): DomainList {
    return parseDomainList(input, start, separator);
}

/**
 * Parses a modifier component.
 *
 * @param input Component text.
 * @param locations Whether to include locations.
 *
 * @returns Parsed modifier.
 */
export function parseModifierComponent(input: string, locations = false): Modifier {
    return parseModifier(input, locations);
}

/**
 * Tokenizes a component and initializes its parser context.
 *
 * @param input Complete component source.
 *
 * @returns Initialized parser context.
 */
function createComponentContext(input: string): ParserContext {
    const tokenizer = new Tokenizer(1024);
    tokenizer.setSource(input, 0);
    const ctx = createParserContext(1024);
    initParserContext(ctx, input, tokenizer, 0);
    return ctx;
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
    const ctx = createComponentContext(input);
    ModifierListParser.parse(ctx, 0, NR_MODIFIER_RECORDS_OFFSET, 0);
    const result = ModifierListAstBuilder.parse(input, ctx.data, locations);
    if (!result) {
        throw new Error('Modifier-list component parser returned no list');
    }
    return result;
}

/**
 * Parses an app-list component.
 *
 * @param input Component text.
 * @param locations Whether to include locations.
 *
 * @returns Parsed app list.
 */
export function parseAppComponent(input: string, locations = false): AppList {
    return parseAppList(input, locations);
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
 * Parses a complete source as a selector list. Unlike `parseSelectorComponent`,
 * it leaves surrounding whitespace to the parser.
 *
 * @param input Selector list source.
 * @param locations Whether to include locations.
 * @param adgEscapes Whether `""` escapes a quote in a double-quoted attribute value.
 *
 * @returns Parsed selector list.
 */
export function parseSelectorFragment(input: string, locations = false, adgEscapes = false): SelectorList {
    const ctx = createCssComponentContext(input);
    SelectorListParser.parse(ctx, 0, ctx.tokenCount, 0, DEFAULT_MAX_COMPLEX, DEFAULT_MAX_CHILDREN, adgEscapes);
    return SelectorListAstBuilder.parse(
        input,
        ctx.data,
        0,
        DEFAULT_MAX_COMPLEX,
        0,
        input.length,
        { isLocIncluded: locations },
    );
}

/**
 * Parses a complete source as a declaration list. Unlike
 * `parseDeclarationComponent`, it leaves surrounding whitespace to the parser
 * and reports ranges relative to the input.
 *
 * @param input Declaration list source.
 * @param locations Whether to include locations.
 *
 * @returns Parsed declaration list.
 */
export function parseDeclarationFragment(input: string, locations = false): CssDeclarationList {
    const ctx = createCssComponentContext(input);
    DeclarationListParser.parse(ctx, 0, ctx.tokenCount, 0);
    return DeclarationListAstBuilder.parse(
        input,
        ctx.data,
        0,
        DEFAULT_MAX_DECLARATIONS,
        0,
        input.length,
        { isLocIncluded: locations },
    );
}

/**
 * Parses a complete source as one CSS rule.
 *
 * @param input CSS rule source.
 * @param options CSS rule parse options.
 * @param baseOffset Offset of the rule in its original source.
 *
 * @returns Parsed CSS rule.
 */
export function parseCssRuleFragment(input: string, options: CssRuleParseOptions = {}, baseOffset = 0): CssRule {
    const ctx = createCssComponentContext(input);
    ctx.data = new Int32Array(CssRuleParser.MIN_DATA_SLOTS);
    CssRuleParser.parse(ctx, 0, ctx.tokenCount, 0);
    return CssRuleAstBuilder.parse(ctx, input, ctx.data, 0, baseOffset, baseOffset + input.length, options);
}

/**
 * Reads a complete source as one CSS at-rule. No rule has such a node, so it builds none.
 *
 * @param input CSS at-rule source.
 *
 * @throws {AdblockSyntaxError} If the source is no at-rule.
 */
export function checkCssAtRuleFragment(input: string): void {
    const ctx = createCssComponentContext(input);
    ctx.data = new Int32Array(CssAtRuleParser.MIN_DATA_SLOTS);
    CssAtRuleParser.parse(ctx, 0, ctx.tokenCount, 0);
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
    const ctx = createComponentContext(input);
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
    const ctx = createComponentContext(input);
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
 * Returns the rule that {@link parseScriptletComponent} parses. The ranges of
 * its errors and nodes refer to this text.
 *
 * @param input Scriptlet body text.
 * @param dialect Scriptlet dialect.
 *
 * @returns Rule text.
 */
export function scriptletComponentSource(input: string, dialect: ParameterComponentDialect): string {
    let separator = '##';
    if (dialect === ParameterComponentDialect.Adg) {
        separator = '#%#';
    } else if (dialect === ParameterComponentDialect.Abp) {
        separator = '#$#';
    }
    return `example.com${separator}${input}`;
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
    const rule = parseAst(scriptletComponentSource(input, dialect), { locations });
    if (rule.type !== CosmeticRuleType.ScriptletInjectionRule) {
        throw new Error('Scriptlet component parser selected another rule family');
    }
    return rule.body;
}

/**
 * Source range of a node: its type, its source text, and its offsets.
 */
export type NodeRange = [type: string, text: string, start: number, end: number];

/**
 * Lists the source range of a node and of every located node below it.
 *
 * @param input Source of the node.
 * @param node Node parsed with locations.
 *
 * @returns Source ranges, parents before their children.
 */
export function listSourceRanges(input: string, node: Node): NodeRange[] {
    const { type, start, end } = node;
    const own: NodeRange[] = start !== undefined && end !== undefined
        ? [[type, input.slice(start, end), start, end]]
        : [];
    const children = Object.values(node)
        .flat()
        .filter((value): value is Node => typeof value === 'object' && value !== null && 'type' in value);
    return own.concat(children.flatMap((child) => listSourceRanges(input, child)));
}

/**
 * Parses a CSS injection body through its rule parser.
 *
 * @param input CSS injection body text.
 * @param options Planned parse options.
 * @param separator Rule separator. `#$?#` requires a declaration block, while
 *   `#$#` falls back to an ABP snippet without one.
 *
 * @returns Parsed CSS injection body.
 */
export function parseCssInjectionComponent(
    input: string,
    options: CaseParseOptions = {},
    separator: '#$?#' | '#$#' = '#$?#',
): CssInjectionRuleBody {
    const rule = parseAst(`example.com${separator}${input}`, options);
    if (rule.type !== CosmeticRuleType.CssInjectionRule) {
        throw new Error('CSS injection component parser selected another rule family');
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
