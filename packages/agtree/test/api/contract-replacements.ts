/**
 * @file What replaces every symbol that consumers import from AGTree 5.x (AGLint: from 3.4), as data.
 *
 * `contract-replacements.test.ts` checks that every replacement is part of the contract. The migration guide of 6.0.0
 * is written from this table.
 */

/**
 * Packages whose imports the table covers.
 */
export enum Consumer {
    Tsurlfilter = '@adguard/tsurlfilter',
    Tswebextension = '@adguard/tswebextension',
    DnrConverter = '@adguard/dnr-converter',
    DnrRulesets = '@adguard/dnr-rulesets',
    Scriptlets = '@adguard/scriptlets',
    Aglint = '@adguard/aglint',
}

/**
 * One symbol of 5.x.
 */
export interface ReplacedSymbol {
    /**
     * Name that consumers import today.
     */
    symbol: string;

    /**
     * Packages that import it, in sources or tests.
     */
    consumers: readonly Consumer[];

    /**
     * Names of the contract to use instead, in alphabetical order. Empty for a symbol that is removed.
     */
    replacements: readonly string[];

    /**
     * What the names alone do not say. Optional, except for a symbol that is removed.
     */
    note?: string;
}

const PRODUCT_EXPRESSIONS_NOTE = 'Expressions over products belong to the consumer.';
const CURSOR_ENTRY_NOTE = 'It moves to the entry `./cursor`.';
const PRODUCT_NAMES_NOTE = 'The names are identifiers. Texts for users belong to the consumer.';
const RULE_PARSER_NOTE = 'An instance or the function; there are no static methods and no entry `./parser`.';
const SYNTAX_NOTE = '`syntax` is one value, so it is compared, not masked.';

/**
 * All symbols, in alphabetical order.
 */
export const REPLACED_SYMBOLS: readonly ReplacedSymbol[] = [
    {
        symbol: 'ADBLOCK_URL_SEPARATOR',
        consumers: [Consumer.DnrConverter],
        replacements: ['ADBLOCK_URL_SEPARATOR'],
    },
    {
        symbol: 'ADBLOCK_URL_SEPARATOR_REGEX',
        consumers: [Consumer.DnrConverter],
        replacements: ['ADBLOCK_URL_SEPARATOR_REGEX'],
    },
    {
        symbol: 'ADBLOCK_URL_START',
        consumers: [Consumer.DnrConverter],
        replacements: ['ADBLOCK_URL_START'],
    },
    {
        symbol: 'ADBLOCK_URL_START_REGEX',
        consumers: [Consumer.DnrConverter],
        replacements: ['ADBLOCK_URL_START_REGEX'],
    },
    {
        symbol: 'ADG_SCRIPTLET_MASK',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['generateScriptletCall'],
        note: 'The generator writes the marker. A consumer that builds the text without a node owns the constant.',
    },
    {
        symbol: 'AGTREE_VERSION',
        consumers: [Consumer.Tswebextension, Consumer.Aglint],
        replacements: ['AGTREE_BUILD_ID', 'AGTREE_VERSION'],
        note: 'Use the build identifier as the key of a cache, because it also changes between development builds.',
    },
    {
        symbol: 'AdblockProduct',
        consumers: [Consumer.Aglint],
        replacements: ['ProductGroup', 'productGroups'],
        note: 'The product families are the groups `AdgAny`, `UboAny` and `AbpAny`.',
    },
    {
        symbol: 'AdblockSyntax',
        consumers: [Consumer.Scriptlets, Consumer.Aglint],
        replacements: ['AdblockSyntax', 'Dialect'],
        note: 'The members have the names of their values: `Adg` is `AdGuard`. The values stay.',
    },
    {
        symbol: 'AdblockSyntaxError',
        consumers: [Consumer.Tsurlfilter, Consumer.Aglint],
        replacements: ['AdblockSyntaxError'],
        note: 'It has a `code`. The library creates it, so tests cannot call the constructor.',
    },
    {
        symbol: 'AdgScriptletInjectionBodyGenerator',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['generateScriptletCall'],
    },
    {
        symbol: 'AnyCosmeticRule',
        consumers: [Consumer.Tsurlfilter, Consumer.Tswebextension, Consumer.Aglint],
        replacements: ['AnyCosmeticRule'],
    },
    {
        symbol: 'AnyExpressionNode',
        consumers: [Consumer.Aglint],
        replacements: ['AnyExpressionNode'],
    },
    {
        symbol: 'AnyNetworkRule',
        consumers: [Consumer.Aglint],
        replacements: ['AnyNetworkRule'],
    },
    {
        symbol: 'AnyPlatform',
        consumers: [Consumer.Aglint],
        replacements: ['ProductCode', 'ProductQuery'],
        note: 'A set of products is an array of `ProductCode`, not a bit mask.',
    },
    {
        symbol: 'AnyRule',
        consumers: [
            Consumer.Tsurlfilter,
            Consumer.Tswebextension,
            Consumer.DnrConverter,
            Consumer.DnrRulesets,
            Consumer.Scriptlets,
            Consumer.Aglint,
        ],
        replacements: ['AnyRule', 'Rule'],
        note: 'Strict functions return `Rule`, which has no `InvalidRule`.',
    },
    {
        symbol: 'BOM',
        consumers: [Consumer.DnrConverter],
        replacements: ['FilterList', 'firstLineStart'],
        note: 'Only the start of a text is special. The list and the function handle it.',
    },
    {
        symbol: 'COMMA_DOMAIN_LIST_SEPARATOR',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['DomainListSeparator'],
    },
    {
        symbol: 'CR',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['FilterListScanner', 'findLineEnd'],
    },
    {
        symbol: 'CommentRuleType',
        consumers: [Consumer.Aglint],
        replacements: ['CommentRuleType'],
    },
    {
        symbol: 'ConfigCommentRule',
        consumers: [Consumer.Aglint],
        replacements: [],
        note: '`! aglint …` is a `CommentRule`. AGLint parses its configuration comments itself.',
    },
    {
        symbol: 'ConversionSourceMap',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['ListConversion', 'StoredConversionSourceMap'],
    },
    {
        symbol: 'CosmeticRule',
        consumers: [Consumer.DnrRulesets, Consumer.Aglint],
        replacements: ['AnyCosmeticRule', 'CosmeticRuleBase'],
    },
    {
        symbol: 'CosmeticRuleBodyGenerator',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrRulesets],
        replacements: ['generateCosmeticRuleBody'],
    },
    {
        symbol: 'CosmeticRuleDataReader',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['CosmeticCursor', 'StructuralParser'],
    },
    {
        symbol: 'CosmeticRuleSeparator',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['CosmeticRuleSeparator'],
        note: 'One member per text: `AbpSnippet` and `AdgCssInjection` are `CssInjection`.',
    },
    {
        symbol: 'CosmeticRuleSeparatorKind',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['CosmeticCursor', 'CosmeticRuleType'],
        note: 'Read `ruleType` and `isException`.',
    },
    {
        symbol: 'CosmeticRuleSeparatorUtils',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['CosmeticCursor', 'CosmeticRuleBase'],
        note: 'Read `exception` of the node, or `isException` of the cursor. An extended CSS separator contains `?`.',
    },
    {
        symbol: 'CosmeticRuleType',
        consumers: [Consumer.Tsurlfilter, Consumer.Tswebextension, Consumer.DnrRulesets, Consumer.Scriptlets],
        replacements: ['CosmeticRuleType'],
    },
    {
        symbol: 'CssInjectionRuleBody',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['CssInjectionRuleBody', 'getCssInjectionMarkers'],
        note: 'The field `remove` is gone. The function reads it from the declarations. The new field '
            + '`mediaQueryPlace` can be `null`.',
    },
    {
        symbol: 'Domain',
        consumers: [Consumer.Aglint],
        replacements: ['Domain'],
        note: 'It has a `kind`.',
    },
    {
        symbol: 'DomainItem',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['Domain'],
    },
    {
        symbol: 'DomainList',
        consumers: [Consumer.Tsurlfilter, Consumer.Aglint],
        replacements: ['DomainList'],
    },
    {
        symbol: 'DomainListParser',
        consumers: [Consumer.Aglint],
        replacements: ['parseDomainList'],
    },
    {
        symbol: 'DomainUtils',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter, Consumer.Aglint],
        replacements: ['DomainUtils'],
    },
    {
        symbol: 'ExpressionOperatorNode',
        consumers: [Consumer.Aglint],
        replacements: ['ExpressionOperatorNode'],
        note: '`right` is `null` for `!`, and always there.',
    },
    {
        symbol: 'ExpressionVariableNode',
        consumers: [Consumer.Aglint],
        replacements: ['ExpressionVariableNode'],
    },
    {
        symbol: 'FilterList',
        consumers: [Consumer.DnrRulesets, Consumer.Aglint],
        replacements: ['FilterList'],
        note: 'It has the new fields `byteOrderMark` and `trailingLineBreak`, so code that creates a list sets them.',
    },
    {
        symbol: 'FilterListConversionError',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['ConversionDiagnostic'],
        note: 'Conversion never throws because of a rule.',
    },
    {
        symbol: 'FilterListConversionResult',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['ListConversion', 'listConversionToText'],
        note: 'It is keyed by line. TSUrlFilter builds its map from offsets to original rules.',
    },
    {
        symbol: 'FilterListParseOptions',
        consumers: [Consumer.DnrConverter],
        replacements: ['FilterListParseOptions'],
    },
    {
        symbol: 'FilterListParser',
        consumers: [Consumer.Aglint],
        replacements: ['FilterListParser', 'parseFilterList'],
        note: RULE_PARSER_NOTE,
    },
    {
        symbol: 'FilterListPipeline',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter, Consumer.DnrRulesets],
        replacements: ['FilterListParser', 'FilterListScanner', 'parseFilterList'],
    },
    {
        symbol: 'GenericPlatform',
        consumers: [Consumer.Scriptlets, Consumer.Aglint],
        replacements: ['ProductCode', 'ProductGroup'],
        note: 'A check takes one product. A query of a table takes a product or a group. There is no group for Safari, '
            + 'for Chromium and for all products, so a consumer lists their `ProductCode` values itself.',
    },
    {
        symbol: 'Hint',
        consumers: [Consumer.Aglint],
        replacements: ['Hint'],
    },
    {
        symbol: 'HintCommentRule',
        consumers: [Consumer.Aglint],
        replacements: ['HintCommentRule'],
    },
    {
        symbol: 'HostRule',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['HostRule'],
        note: '`ip` is `null` when the text has no address.',
    },
    {
        symbol: 'JsInjectionRule',
        consumers: [Consumer.DnrRulesets, Consumer.Aglint],
        replacements: ['JsInjectionRule'],
        note: '`body` is a `Value`.',
    },
    {
        symbol: 'LF',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter],
        replacements: ['FilterListScanner', 'findLineEnd'],
    },
    {
        symbol: 'Modifier',
        consumers: [Consumer.Aglint],
        replacements: ['Modifier', 'OperatorPlace'],
        note: 'The new field `place` is `null`, except for an operator of uBlock Origin in a selector.',
    },
    {
        symbol: 'ModifierList',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['ModifierList'],
        note: 'A cosmetic rule always has one, which is empty without modifiers. An absent value of a modifier is '
            + '`null`, not `undefined`.',
    },
    {
        symbol: 'NATIVE_CSS_PSEUDO_CLASSES',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['NATIVE_CSS_PSEUDO_CLASSES'],
    },
    {
        symbol: 'NEGATION_MARKER',
        consumers: [Consumer.DnrConverter],
        replacements: ['NetworkCursor', 'ValueListReader'],
        note: 'Negation is a flag of every item: `exception`, `isModifierNegated`, `isItemNegated`.',
    },
    {
        symbol: 'NetworkRule',
        consumers: [Consumer.Tsurlfilter, Consumer.Tswebextension, Consumer.DnrConverter, Consumer.Aglint],
        replacements: ['NetworkRule', 'generateNetworkPattern'],
        note: '`pattern` has three forms. The function writes the text of each.',
    },
    {
        symbol: 'NetworkRuleDataReader',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['NetworkCursor', 'StructuralParser'],
    },
    {
        symbol: 'NetworkRuleType',
        consumers: [
            Consumer.Tsurlfilter,
            Consumer.Tswebextension,
            Consumer.DnrConverter,
            Consumer.Scriptlets,
            Consumer.Aglint,
        ],
        replacements: ['NetworkRuleType'],
    },
    {
        symbol: 'Node',
        consumers: [Consumer.Aglint],
        replacements: ['AnyNode', 'Node'],
    },
    {
        symbol: 'NodeType',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['NodeType'],
    },
    {
        symbol: 'PIPE_MODIFIER_SEPARATOR',
        consumers: [Consumer.Tsurlfilter, Consumer.Tswebextension],
        replacements: ['DomainListSeparator'],
    },
    {
        symbol: 'PLATFORM_NEGATION',
        consumers: [Consumer.Aglint],
        replacements: [],
        note: PRODUCT_EXPRESSIONS_NOTE,
    },
    {
        symbol: 'PLATFORM_SEPARATOR',
        consumers: [Consumer.Aglint],
        replacements: [],
        note: PRODUCT_EXPRESSIONS_NOTE,
    },
    {
        symbol: 'ParameterList',
        consumers: [Consumer.Aglint],
        replacements: ['ParameterList'],
        note: 'It has no holes: an omitted parameter is an empty `Parameter`.',
    },
    {
        symbol: 'ParseOptions',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['ParseOptions'],
        note: 'The options have new names. `skip` replaces `ignoreNetwork` and `ignoreCosmetic`, and the cursor of '
            + 'a rule that it left out is a `SkippedCursor`.',
    },
    {
        symbol: 'PlatformsByProduct',
        consumers: [Consumer.Aglint],
        replacements: ['productGroups'],
    },
    {
        symbol: 'PreProcessorCommentRule',
        consumers: [Consumer.Aglint],
        replacements: ['PreProcessorCommentRule'],
    },
    {
        symbol: 'ProductCode',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['ProductCode', 'ProductGroup'],
        note: 'The name has a new meaning: one concrete product, not a product family.',
    },
    {
        symbol: 'QuoteType',
        consumers: [Consumer.Tsurlfilter, Consumer.Aglint],
        replacements: ['QuoteType'],
    },
    {
        symbol: 'QuoteUtils',
        consumers: [Consumer.Tsurlfilter, Consumer.Scriptlets, Consumer.Aglint],
        replacements: ['QuoteUtils', 'unescapeParameter'],
        note: '`Parameter.value` has no quotes, so nothing removes them. An empty name is an empty string, and '
            + 'an empty call has no parameters. `unescapeParameter` gives the value that a scriptlet receives.',
    },
    {
        symbol: 'REMOVE_PROPERTY',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['getCssInjectionMarkers'],
        note: 'A consumer that reads declarations without a node compares with `remove` itself.',
    },
    {
        symbol: 'Raw',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['Raw'],
        note: 'Its `kind` names the node type that the text would give.',
    },
    {
        symbol: 'RawFilterListConverter',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['convertFilterList', 'listConversionToText'],
    },
    {
        symbol: 'RawRuleConverter',
        consumers: [Consumer.Tsurlfilter, Consumer.Tswebextension],
        replacements: ['convertRuleText'],
    },
    {
        symbol: 'RegExpUtils',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter, Consumer.Aglint],
        replacements: ['RegExpUtils'],
    },
    {
        symbol: 'RegexValueRegion',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['RegexValueRegion'],
    },
    {
        symbol: 'RuleCategory',
        consumers: [
            Consumer.Tsurlfilter,
            Consumer.Tswebextension,
            Consumer.DnrConverter,
            Consumer.DnrRulesets,
            Consumer.Scriptlets,
            Consumer.Aglint,
        ],
        replacements: ['RuleKind'],
        note: 'The values stay, except `Raw`, which is `Skipped`.',
    },
    {
        symbol: 'RuleConverter',
        consumers: [Consumer.DnrConverter, Consumer.Scriptlets],
        replacements: ['ConversionTarget', 'convertRule'],
        note: 'It returns a status and never throws because of the rule. `Unsupported` and `Invalid` have an empty '
            + '`result`, so a consumer that relies on an exception must check the status.',
    },
    {
        symbol: 'RuleGenerator',
        consumers: [
            Consumer.Tsurlfilter,
            Consumer.Tswebextension,
            Consumer.DnrConverter,
            Consumer.Scriptlets,
            Consumer.Aglint,
        ],
        replacements: ['generateRule'],
    },
    {
        symbol: 'RuleKind',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['RuleKind'],
        note: 'The members are strings.',
    },
    {
        symbol: 'RuleParser',
        consumers: [Consumer.Tswebextension, Consumer.Scriptlets, Consumer.Aglint],
        replacements: ['RuleParser', 'parseRule'],
        note: RULE_PARSER_NOTE,
    },
    {
        symbol: 'RuleParserPipeline',
        consumers: [Consumer.Tsurlfilter, Consumer.Tswebextension, Consumer.DnrConverter],
        replacements: ['RuleParser', 'StructuralParser', 'materialize'],
    },
    {
        symbol: 'SPECIAL_PSEUDO_CLASS_NAMES',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['SPECIAL_PSEUDO_CLASS_NAMES'],
        note: '`isExtendedCssPseudoClass` is no replacement, because it is `true` for more names, such as `xpath`.',
    },
    {
        symbol: 'SYNTAX_ADG',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter],
        replacements: ['AdblockSyntax'],
        note: SYNTAX_NOTE,
    },
    {
        symbol: 'SYNTAX_ALL',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['ParseOptions'],
        note: 'All dialects are accepted by default.',
    },
    {
        symbol: 'ScriptletInjectionRule',
        consumers: [Consumer.Scriptlets, Consumer.Aglint],
        replacements: ['ScriptletInjectionRule'],
    },
    {
        symbol: 'ScriptletInjectionRuleBody',
        consumers: [Consumer.Aglint],
        replacements: ['ScriptletInjectionRuleBody'],
    },
    {
        symbol: 'SelectorCombinatorValue',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['CssSelectorCombinatorValue'],
    },
    {
        symbol: 'SpecificPlatform',
        consumers: [Consumer.Aglint],
        replacements: ['ProductCode'],
        note: 'The codes are numbers from 1, not bits.',
    },
    {
        symbol: 'Value',
        consumers: [Consumer.Aglint],
        replacements: ['Value'],
        note: '`kind` is gone. Text that was not parsed is a `Raw`.',
    },
    {
        symbol: 'ValueKind',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['NetworkRule'],
        note: 'Read `isRegexPattern`.',
    },
    {
        symbol: 'collectRegexValueRegions',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['collectRegexValueRegions'],
    },
    {
        symbol: 'conversionSourceMapValidator',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['parseConversionSourceMap'],
        note: 'It is a function, not a zod schema. TSUrlFilter, which exports the schema, owns it from now on.',
    },
    {
        symbol: 'createEmptyConversionSourceMap',
        consumers: [Consumer.Tsurlfilter],
        replacements: [],
        note: 'It belongs to the adapter of TSUrlFilter for its old data.',
    },
    {
        symbol: 'defaultParserOptions',
        consumers: [Consumer.Scriptlets, Consumer.Aglint],
        replacements: ['ParseOptions'],
        note: 'Every option has a default, so there is no object to copy.',
    },
    {
        symbol: 'findLineEnd',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter],
        replacements: ['findLineEnd'],
        note: CURSOR_ENTRY_NOTE,
    },
    {
        symbol: 'findNetworkRuleSeparatorIndex',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter],
        replacements: ['NetworkCursor', 'StructuralParser'],
        note: '`patternEnd` and `modifierNameStart(0)` enclose the separator.',
    },
    {
        symbol: 'firstLineStart',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter],
        replacements: ['firstLineStart'],
        note: CURSOR_ENTRY_NOTE,
    },
    {
        symbol: 'getAllPlatformNames',
        consumers: [Consumer.Aglint],
        replacements: ['productNames'],
    },
    {
        symbol: 'getCssInjectionMarkers',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['getCssInjectionMarkers'],
    },
    {
        symbol: 'getHumanReadablePlatformName',
        consumers: [Consumer.Aglint],
        replacements: ['productNames'],
        note: PRODUCT_NAMES_NOTE,
    },
    {
        symbol: 'getHumanReadableProductName',
        consumers: [Consumer.Aglint],
        replacements: ['productNames'],
        note: PRODUCT_NAMES_NOTE,
    },
    {
        symbol: 'getModifierAliases',
        consumers: [Consumer.DnrConverter],
        replacements: ['getModifierAliases'],
        note: 'It also returns the names from the compatibility tables, such as `strict3p`. The tables alone are no '
            + 'replacement, because they do not know that `inline-font` becomes `csp`.',
    },
    {
        symbol: 'getPlatformsByProduct',
        consumers: [Consumer.Aglint],
        replacements: ['productGroups'],
    },
    {
        symbol: 'getProductSpecificPlatforms',
        consumers: [Consumer.Aglint],
        replacements: ['productGroups'],
    },
    {
        symbol: 'hasNativeCssPseudoClass',
        consumers: [Consumer.Tswebextension],
        replacements: ['hasNativeCssPseudoClass'],
    },
    {
        symbol: 'hasProduct',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['AdblockSyntax'],
        note: SYNTAX_NOTE,
    },
    {
        symbol: 'isModifierListStart',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['isModifierListStart'],
    },
    {
        symbol: 'modifierValidator',
        consumers: [Consumer.Aglint],
        replacements: ['checkModifierName', 'getModifierCheckMessage', 'validateModifier'],
        note: 'It checks one product. For a group, the consumer needs at least one product that supports the modifier.',
    },
    {
        symbol: 'modifiersCompatibilityTable',
        consumers: [Consumer.Scriptlets, Consumer.Aglint],
        replacements: ['checkModifierName', 'modifiersCompatibilityTable'],
    },
    {
        symbol: 'parseDomainList',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter],
        replacements: ['ValueListReader', 'parseDomainList'],
        note: 'The signature is new: `separator`, `start` and `end` are options, and `separator` is required.',
    },
    {
        symbol: 'parseRawPlatforms',
        consumers: [Consumer.Aglint],
        replacements: ['productGroups', 'productNames'],
        note: PRODUCT_EXPRESSIONS_NOTE,
    },
    {
        symbol: 'platformToAdblockProduct',
        consumers: [Consumer.Aglint],
        replacements: ['productGroups'],
    },
    {
        symbol: 'redirectsCompatibilityTable',
        consumers: [Consumer.Scriptlets],
        replacements: ['isResourceName', 'redirectsCompatibilityTable'],
        note: 'The prefix `abp-resource:` is a part of the names of Adblock Plus. AdGuard names do not have it.',
    },
    {
        symbol: 'scriptletsCompatibilityTable',
        consumers: [Consumer.Aglint],
        replacements: ['isResourceName', 'scriptletsCompatibilityTable'],
        note: '`getFirst` is `translate`. `query` is stricter: the product itself must declare the name. '
            + '`getAllMultiple` is `getAll`.',
    },
    {
        symbol: 'skipLineBreak',
        consumers: [Consumer.Tsurlfilter, Consumer.DnrConverter],
        replacements: ['skipLineBreak'],
        note: CURSOR_ENTRY_NOTE,
    },
    {
        symbol: 'splitHostRule',
        consumers: [Consumer.Tsurlfilter],
        replacements: ['HostRule', 'NetworkCursor', 'materialize'],
        note: 'With `hostRules: true`, `materialize` decides about a rule for which `isHostCandidate` is `true`.',
    },
    {
        symbol: 'stringifyPlatforms',
        consumers: [Consumer.Aglint],
        replacements: ['productNames'],
        note: PRODUCT_EXPRESSIONS_NOTE,
    },
];
