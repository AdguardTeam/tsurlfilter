/**
 * @file Bundles whose size and content the package check of 6.0.0 has to limit, as data.
 *
 * The check bundles each scenario with Rollup and with esbuild. A scenario must pass options that the bundler cannot
 * see: with literal options Rollup removes branches, and the result is too small.
 */

import { ContractEntry } from './contract-entries';

/**
 * Part of the library, or a dependency, that some bundles must not contain.
 */
export enum BundlePart {
    /**
     * Function that decides the kind of a rule.
     */
    Classifier = 'classifier',

    /**
     * Parser and builder for all kinds of rules.
     */
    GeneralRuleParser = 'general rule parser',

    /**
     * Parser and builder of network rules.
     */
    NetworkRules = 'network rules',

    /**
     * Parser and builder of cosmetic rules.
     */
    CosmeticRules = 'cosmetic rules',

    /**
     * Parser and builder of comment rules.
     */
    CommentRules = 'comment rules',

    /**
     * Parser of selectors and declarations.
     */
    CssParser = 'CSS parser',

    /**
     * Parser of blocks and stylesheets.
     */
    CssBlockParser = 'CSS block parser',

    /**
     * Parser that writes records, with its cursors.
     */
    StructuralParser = 'structural parser',

    /**
     * Functions and classes of the root entry that use an AST builder.
     */
    AstApi = 'AST API',

    /**
     * Builders of AST nodes.
     */
    AstBuilder = 'ast-builder/',

    /**
     * Data and helpers of AST nodes.
     */
    Ast = 'ast/',

    /**
     * Functions that visit or copy nodes.
     */
    Walker = 'walker/',

    /**
     * Functions that write rules.
     */
    Generator = 'generator/',

    /**
     * Functions that convert rules.
     */
    Converter = 'converter/',

    /**
     * Functions that check rules.
     */
    Validator = 'validator/',

    /**
     * Data of the vocabulary entry.
     */
    Vocabulary = 'vocabulary/',

    /**
     * Data of the compatibility tables.
     */
    CompatibilityData = 'compatibility tables',

    /**
     * Dependency for schemas.
     */
    Zod = 'zod',

    /**
     * Dependency for the public suffix list.
     */
    Tldts = 'tldts',

    /**
     * Dependency for wildcards.
     */
    GlobToRegexp = 'glob-to-regexp',
}

/**
 * State of a limit.
 */
export enum BudgetState {
    /**
     * The first measurement of 6.0.0 can only make the limit smaller.
     */
    Fixed = 'fixed',

    /**
     * The limit is an estimate. The first measurement of the entry replaces it.
     */
    Provisional = 'provisional',

    /**
     * The first measurement of the entry sets the limit, with 10 % on top.
     */
    ToMeasure = 'to-measure',

    /**
     * The size is reported and has no limit.
     */
    Recorded = 'recorded',
}

/**
 * Limits of one bundle in kilobytes of 1,000 bytes, `null` without a limit.
 */
export interface Budget {
    /**
     * State of the limits.
     */
    state: BudgetState;

    /**
     * Minified size and gzip size with Rollup.
     */
    rollup: readonly [number, number | null] | null;

    /**
     * Minified size and gzip size with esbuild.
     */
    esbuild: readonly [number, number | null] | null;
}

/**
 * One bundle.
 */
export interface BundleScenario {
    /**
     * Unique name.
     */
    name: string;

    /**
     * Names that the bundle imports, by entry. An empty list is an import without names, `null` imports all names.
     */
    imports: Readonly<Partial<Record<ContractEntry, readonly string[] | null>>>;

    /**
     * Limits.
     */
    budget: Budget;

    /**
     * Parts that must be missing.
     */
    forbidden: readonly BundlePart[];
}

/**
 * Creates a limit that can only become smaller.
 *
 * @param rollup Minified size and gzip size with Rollup.
 * @param esbuild Minified size and gzip size with esbuild. Optional, no limit by default.
 *
 * @returns Budget.
 */
function fixed(rollup: Budget['rollup'], esbuild: Budget['esbuild'] = null): Budget {
    return { state: BudgetState.Fixed, rollup, esbuild };
}

/**
 * Creates an estimated limit.
 *
 * @param rollup Minified size and gzip size with Rollup.
 * @param esbuild Minified size and gzip size with esbuild. Optional, no limit by default.
 *
 * @returns Budget.
 */
function provisional(rollup: Budget['rollup'], esbuild: Budget['esbuild'] = null): Budget {
    return { state: BudgetState.Provisional, rollup, esbuild };
}

/**
 * Limit of a bundle that parses rules of all kinds and builds their nodes.
 */
const RULE_PARSER_BUDGET = fixed([96, 31], [105, 35]);

const TO_MEASURE: Budget = { state: BudgetState.ToMeasure, rollup: null, esbuild: null };
const RECORDED: Budget = { state: BudgetState.Recorded, rollup: null, esbuild: null };

const HEAVY_DATA = [BundlePart.CompatibilityData, BundlePart.Tldts, BundlePart.Zod] as const;

const PARSE = [
    ...HEAVY_DATA,
    BundlePart.Walker,
    BundlePart.Generator,
    BundlePart.Converter,
    BundlePart.Validator,
] as const;

const CURSOR_ONLY = [...PARSE, BundlePart.AstBuilder, BundlePart.AstApi] as const;

const COMPILER = [...HEAVY_DATA, BundlePart.AstBuilder, BundlePart.Converter, BundlePart.Validator] as const;

const TEXT_CONVERTER = [
    BundlePart.AstBuilder,
    BundlePart.Ast,
    BundlePart.Generator,
    BundlePart.Walker,
    BundlePart.Zod,
    BundlePart.Tldts,
] as const;

const SPECIALIZED = [
    ...HEAVY_DATA,
    BundlePart.Classifier,
    BundlePart.GeneralRuleParser,
    BundlePart.Walker,
] as const;

const COMPONENT = [
    ...SPECIALIZED,
    BundlePart.NetworkRules,
    BundlePart.CosmeticRules,
    BundlePart.CommentRules,
] as const;

const COMPONENT_WITHOUT_CSS = [...COMPONENT, BundlePart.CssParser] as const;

const COMPILER_IMPORTS = {
    [ContractEntry.Cursor]: ['FilterListScanner', 'SelectorReader', 'ValueListReader'],
    [ContractEntry.Vocabulary]: ['checkCombination', 'checkModifierAt', 'checkModifierName', 'getValueGrammar'],
    [ContractEntry.Values]: ['ValueReader'],
} as const;

/**
 * Parsers of the root entry for one kind of rule or one component.
 */
export const SPECIALIZED_PARSERS = [
    'parseAppList',
    'parseCommentRule',
    'parseCosmeticRule',
    'parseCssDeclarationList',
    'parseCssSelectorList',
    'parseDomainList',
    'parseLogicalExpression',
    'parseMethodList',
    'parseModifier',
    'parseModifierList',
    'parseNetworkPattern',
    'parseNetworkRule',
    'parseScriptletCall',
    'parseStealthOptionList',
] as const;

/**
 * Values of the CSS entry. Each one has a bundle of its own.
 */
const CSS_VALUES = [
    'CssAttributeSelectorFlagValue',
    'CssAttributeSelectorOperatorValue',
    'CssDialect',
    'CssItemFlag',
    'CssItemKind',
    'CssSelectorCombinatorValue',
    'CssSelectorListReader',
    'CssSelectorPartKind',
    'CssStylesheetReader',
    'CssTokenReader',
    'CssTokenType',
    'decodeCssIdent',
    'parseCssBlockContents',
    'parseCssDeclarationList',
    'parseCssSelectorList',
    'parseCssStylesheet',
] as const;

/**
 * All bundles.
 */
export const BUNDLE_SCENARIOS: readonly BundleScenario[] = [
    {
        name: 'bare',
        imports: { [ContractEntry.Root]: [] },
        budget: fixed([0.1, null]),
        forbidden: [],
    },
    {
        name: 'version-only',
        imports: { [ContractEntry.Root]: ['AGTREE_VERSION'] },
        budget: fixed([0.1, null]),
        forbidden: [],
    },
    {
        // The bundle imports the value sets and does not use them, so a bundler has to remove them. Only plain objects
        // can be removed. The values alone are larger than the limit.
        name: 'value-sets',
        imports: { [ContractEntry.Root]: ['AdblockSyntax', 'NodeType', 'RuleKind'] },
        budget: fixed([0.1, null], [0.25, null]),
        forbidden: [],
    },
    {
        // The modules for host rules have at most 5 KB of it. The entry `./css` adds nothing to it.
        name: 'parse',
        imports: { [ContractEntry.Root]: ['parseRule'] },
        budget: RULE_PARSER_BUDGET,
        forbidden: [...PARSE, BundlePart.CssBlockParser],
    },
    {
        name: 'list',
        imports: { [ContractEntry.Root]: ['parseFilterList'] },
        budget: fixed([98, 32], [107, 36]),
        forbidden: PARSE,
    },
    {
        // The budget of `parse` and 4 KB.
        name: 'parse-all',
        imports: { [ContractEntry.Root]: ['parseRule', ...SPECIALIZED_PARSERS] },
        budget: fixed([100, null]),
        forbidden: PARSE,
    },
    {
        name: 'network-rule-only',
        imports: { [ContractEntry.Root]: ['parseNetworkRule'] },
        budget: fixed([25, 9], [29, 10.5]),
        forbidden: [
            ...SPECIALIZED,
            BundlePart.CosmeticRules,
            BundlePart.CommentRules,
            BundlePart.CssParser,
        ],
    },
    {
        name: 'cosmetic-rule-only',
        imports: { [ContractEntry.Root]: ['parseCosmeticRule'] },
        budget: fixed([74, 24.5], [84, 28]),
        forbidden: [...SPECIALIZED, BundlePart.NetworkRules, BundlePart.CommentRules],
    },
    {
        name: 'comment-rule-only',
        imports: { [ContractEntry.Root]: ['parseCommentRule'] },
        budget: fixed([25, 9], [30, 10.7]),
        forbidden: [
            ...SPECIALIZED,
            BundlePart.NetworkRules,
            BundlePart.CosmeticRules,
            BundlePart.CssParser,
        ],
    },
    {
        name: 'modifier-only',
        imports: { [ContractEntry.Root]: ['parseModifier'] },
        budget: fixed([12.5, 5], [16, 6.1]),
        forbidden: COMPONENT_WITHOUT_CSS,
    },
    {
        name: 'modifier-list-only',
        imports: { [ContractEntry.Root]: ['parseModifierList'] },
        budget: fixed([13, 5], [16, 6]),
        forbidden: COMPONENT_WITHOUT_CSS,
    },
    {
        name: 'domain-list-only',
        imports: { [ContractEntry.Root]: ['parseDomainList'] },
        budget: fixed([10, 4.1], [12, 5]),
        forbidden: COMPONENT_WITHOUT_CSS,
    },
    {
        name: 'scriptlet-call-only',
        imports: { [ContractEntry.Root]: ['parseScriptletCall'] },
        budget: fixed([23, 8], [29, 11]),
        forbidden: [...COMPONENT_WITHOUT_CSS, BundlePart.GlobToRegexp],
    },
    {
        name: 'logical-expression-only',
        imports: { [ContractEntry.Root]: ['parseLogicalExpression'] },
        budget: fixed([10, 4], [13, 5]),
        forbidden: COMPONENT_WITHOUT_CSS,
    },
    {
        name: 'css-selector-list-only',
        imports: { [ContractEntry.Root]: ['parseCssSelectorList'] },
        budget: fixed([21, 7.3], [25, 8.5]),
        forbidden: COMPONENT,
    },
    {
        name: 'network-pattern-only',
        imports: { [ContractEntry.Root]: ['parseNetworkPattern'] },
        budget: TO_MEASURE,
        forbidden: COMPONENT_WITHOUT_CSS,
    },
    {
        name: 'app-list-only',
        imports: { [ContractEntry.Root]: ['parseAppList'] },
        budget: TO_MEASURE,
        forbidden: COMPONENT_WITHOUT_CSS,
    },
    {
        name: 'method-list-only',
        imports: { [ContractEntry.Root]: ['parseMethodList'] },
        budget: TO_MEASURE,
        forbidden: COMPONENT_WITHOUT_CSS,
    },
    {
        name: 'stealth-option-list-only',
        imports: { [ContractEntry.Root]: ['parseStealthOptionList'] },
        budget: TO_MEASURE,
        forbidden: COMPONENT_WITHOUT_CSS,
    },
    {
        name: 'cursor-only',
        imports: { [ContractEntry.Cursor]: ['StructuralParser'] },
        budget: fixed([69, 23], [75, 26]),
        forbidden: CURSOR_ONLY,
    },
    {
        name: 'cursor-and-materialize',
        imports: { [ContractEntry.Cursor]: ['StructuralParser', 'materialize'] },
        budget: RULE_PARSER_BUDGET,
        forbidden: [...PARSE, BundlePart.AstApi],
    },
    {
        name: 'cursor-and-value-lists',
        imports: { [ContractEntry.Cursor]: ['StructuralParser', 'ValueListReader'] },
        budget: fixed([69, 23], [75, 26]),
        forbidden: CURSOR_ONLY,
    },
    {
        name: 'cursor-and-selectors',
        imports: { [ContractEntry.Cursor]: ['SelectorReader', 'StructuralParser'] },
        budget: TO_MEASURE,
        forbidden: CURSOR_ONLY,
    },
    {
        name: 'network-pattern-reader-only',
        imports: { [ContractEntry.Cursor]: ['NetworkPatternReader'] },
        budget: TO_MEASURE,
        forbidden: [...COMPONENT_WITHOUT_CSS, BundlePart.AstBuilder],
    },
    {
        name: 'vocabulary',
        imports: { [ContractEntry.Vocabulary]: COMPILER_IMPORTS[ContractEntry.Vocabulary] },
        budget: provisional([6, 2]),
        forbidden: [...HEAVY_DATA, BundlePart.StructuralParser, BundlePart.AstBuilder],
    },
    {
        name: 'vocabulary-and-resource-names',
        imports: { [ContractEntry.Vocabulary]: null },
        budget: provisional([18, 4]),
        forbidden: [...HEAVY_DATA, BundlePart.StructuralParser, BundlePart.AstBuilder],
    },
    {
        // One limit for the whole entry: a bundler cannot separate the methods of `ValueReader`.
        name: 'values',
        imports: { [ContractEntry.Values]: null },
        budget: provisional([6, 2]),
        forbidden: [
            ...HEAVY_DATA,
            BundlePart.StructuralParser,
            BundlePart.AstBuilder,
            BundlePart.Vocabulary,
        ],
    },
    {
        name: 'engine-compiler',
        imports: COMPILER_IMPORTS,
        budget: provisional(null, [92, 30.5]),
        forbidden: COMPILER,
    },
    {
        name: 'engine-compiler-and-resource-names',
        imports: {
            ...COMPILER_IMPORTS,
            [ContractEntry.Vocabulary]: [...COMPILER_IMPORTS[ContractEntry.Vocabulary], 'isResourceName'],
        },
        budget: provisional(null, [103, 33]),
        forbidden: COMPILER,
    },
    {
        // The time and the memory of loading the modules are recorded too.
        name: 'engine-compiler-and-converter',
        imports: { ...COMPILER_IMPORTS, [ContractEntry.Converter]: null },
        budget: RECORDED,
        forbidden: [BundlePart.Zod],
    },
    {
        name: 'converter-structural',
        imports: {
            [ContractEntry.Cursor]: ['FilterListScanner'],
            [ContractEntry.Converter]: ['ListConversionBuilder', 'StructuralConverter'],
        },
        budget: TO_MEASURE,
        forbidden: [...TEXT_CONVERTER, BundlePart.Validator],
    },
    {
        name: 'converter-text',
        imports: {
            [ContractEntry.Converter]: ['convertFilterList', 'convertRuleText', 'listConversionToText'],
        },
        budget: TO_MEASURE,
        forbidden: TEXT_CONVERTER,
    },
    {
        name: 'converter-ast',
        imports: { [ContractEntry.Converter]: ['convertRule'] },
        budget: RECORDED,
        forbidden: [BundlePart.Zod],
    },
    {
        name: 'converter',
        imports: { [ContractEntry.Converter]: null },
        budget: fixed([770, 152], [791, 157]),
        forbidden: [BundlePart.Zod],
    },
    {
        name: 'validator',
        imports: { [ContractEntry.Validator]: null },
        budget: fixed([369, 80], [379, 82]),
        forbidden: [
            BundlePart.Zod,
            BundlePart.Generator,
            BundlePart.Converter,
            BundlePart.Walker,
        ],
    },
    {
        name: 'compatibility-tables',
        imports: { [ContractEntry.CompatibilityTables]: null },
        budget: fixed([634, 111], [644, 114]),
        forbidden: [BundlePart.Zod, BundlePart.Converter, BundlePart.Generator],
    },
    {
        name: 'generator',
        imports: { [ContractEntry.Generator]: null },
        budget: fixed([15, 4.2], [18, 4.8]),
        forbidden: [...HEAVY_DATA, BundlePart.StructuralParser, BundlePart.AstBuilder],
    },
    {
        name: 'walker',
        imports: { [ContractEntry.Walker]: null },
        budget: fixed([9, 1.8], [11, 2.2]),
        forbidden: [
            ...HEAVY_DATA,
            BundlePart.StructuralParser,
            BundlePart.AstBuilder,
            BundlePart.Generator,
            BundlePart.Converter,
            BundlePart.Validator,
        ],
    },
    {
        name: 'utils',
        imports: { [ContractEntry.Utils]: null },
        budget: fixed([160, 59], [168, 60]),
        forbidden: [BundlePart.CompatibilityData, BundlePart.Zod],
    },
    {
        name: 'quote-utils',
        imports: { [ContractEntry.Utils]: ['QuoteUtils'] },
        budget: fixed([2.7, null]),
        forbidden: HEAVY_DATA,
    },
    {
        name: 'whole-api',
        imports: { [ContractEntry.Root]: null },
        budget: fixed([810, 162], [830, 167]),
        forbidden: [BundlePart.Zod],
    },
    ...CSS_VALUES.map((name): BundleScenario => ({
        name: `css-${name}`,
        imports: { [ContractEntry.Css]: [name] },
        budget: TO_MEASURE,
        forbidden: name.endsWith('Reader') ? [...COMPONENT, BundlePart.AstBuilder] : COMPONENT,
    })),
];
