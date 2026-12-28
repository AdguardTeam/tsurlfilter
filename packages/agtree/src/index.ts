/**
 * @file AGTree entry point.
 */

// Parser
export { RuleGenerator } from './generator/rule-generator';
export { FilterListGenerator } from './generator/filter-list-generator';

// New pipeline parser (supports element hiding and other cosmetic rules)
export { RuleParserPipeline } from './ast-builder/rule-parser';
export type { StructuralParseResult } from './ast-builder/rule-parser';
export type { ParseOptions } from './options/parse-options';
export type { ParserCapacity } from './ast-builder/capacity';

// Backwards-compatible parser API (consumed by @adguard/scriptlets v2.x).
// AGTree v4 exported these from the package root; re-export them here for
// drop-in import compatibility. They are also available from the
// `./parser` subpath (which `@adguard/scriptlets` imports them from) and from
// `./compat`, which is the preferred import for new code (D-14).
/**
 * @deprecated Use {@link RuleParserPipeline} from `@adguard/agtree`, or the
 * `@adguard/agtree/compat` subpath. Kept for the v4 import shape until
 * `@adguard/scriptlets` ships a v6-compatible build.
 */
export { RuleParser, defaultParserOptions } from './compat/rule-parser';
/**
 * @deprecated Use {@link ParseOptions} from `@adguard/agtree`.
 */
export type { LegacyParserOptions, OnParseError } from './compat/rule-parser';

// Structural parser surface (encapsulated readers + classification)
export { RuleKind } from './parser';
export {
    CosmeticRuleDataReader,
    CosmeticRuleSeparatorKind,
    type HostRuleParts,
    isHostRuleCandidate,
    NetworkRuleDataReader,
    splitHostRule,
    type DomainItem,
    type TextRange,
} from './parser';

// AST-building convenience helpers
export {
    parseDomainList,
    parseModifier,
    parseAppList,
    parseMethodList,
    parseStealthOptionList,
} from './parser/fragments';

// Filter list scanner and pipeline
export { FilterListScanner, FilterListPipeline } from './filter-list';
export type {
    ScanCallback,
    EmptyLineCallback,
    ScanErrorCallback,
    FilterListParseOptions,
} from './filter-list';
// Re-export the intended AST node vocabulary from `./nodes` as an explicit
// allow-list. Internal helpers (`AnyNode`, `NetworkRuleBase`, `ListItem`,
// `InvalidRuleError`, `UboSelector`, `PipeSeparator`,
// `CommaSeparator`, and the `Css*ParseOptions` option types) are intentionally
// kept out of the public surface. Named re-exports (instead of `export *`) keep
// the surface intentional and surface any future name clash at compile time.
export {
    // Discriminant enums (value + type)
    OperatorValue,
    ValueKind,
    CommentMarker,
    RuleCategory,
    ListNodeType,
    ListItemNodeType,
    CommentRuleType,
    CosmeticRuleType,
    CosmeticRuleSeparator,
    NodeType,
    AttributeSelectorOperatorValue,
    AttributeSelectorFlagValue,
    SelectorCombinatorValue,
    NetworkRuleType,
} from './nodes';
export type {
    // Base nodes
    Node,
    Location,
    LocationRange,
    Value,
    Raw,
    Parameter,
    ParameterList,
    FilterList,
    RuleBase,
    // Logical expressions
    AnyExpressionNode,
    ExpressionVariableNode,
    ExpressionOperatorNode,
    ExpressionParenthesisNode,
    // Rule unions and base rules
    AnyRule,
    InvalidRule,
    RawRule,
    EmptyRule,
    // Comment rules
    AnyCommentRule,
    CommentBase,
    CommentRule,
    MetadataCommentRule,
    PreProcessorCommentRule,
    Agent,
    AgentCommentRule,
    Hint,
    HintCommentRule,
    // Modifiers
    ModifierList,
    Modifier,
    // List items and lists
    App,
    Domain,
    Method,
    StealthOption,
    DomainList,
    AppList,
    MethodList,
    StealthOptionList,
    DomainListSeparator,
    // Cosmetic rules
    AnyCosmeticRule,
    CosmeticRule,
    CssInjectionRule,
    CssInjectionRuleBody,
    ElementHidingRule,
    ElementHidingRuleBody,
    ScriptletInjectionRule,
    ScriptletInjectionRuleBody,
    HtmlFilteringRule,
    HtmlFilteringRuleBody,
    JsInjectionRule,
    // CSS nodes and selectors
    CssDeclaration,
    CssDeclarationList,
    CssBlock,
    CssRule,
    CssAtRule,
    CssAtRulePrelude,
    TypeSelector,
    ClassSelector,
    IdSelector,
    AttributeSelectorWithoutValue,
    AttributeSelectorWithValue,
    AttributeSelector,
    PseudoClassSelector,
    SelectorCombinator,
    ComplexSelector,
    SimpleSelector,
    SelectorList,
    // Network rules
    AnyNetworkRule,
    NetworkRule,
    HostRule,
    HostnameList,
} from './nodes';
export { AdblockSyntaxError } from './errors/adblock-syntax-error';
export {
    CapacityOverflowError,
    type CapacityRegion,
} from './errors/capacity-overflow-error';
export {
    MAX_DOMAIN_CAPACITY,
    MAX_MODIFIER_CAPACITY,
    MAX_SCRIPTLET_BODY_CAPACITY,
    MAX_TOKEN_CAPACITY,
} from './limits';
export { NotImplementedError } from './errors/not-implemented-error';
export { RuleConversionError } from './errors/rule-conversion-error';

// Validator
export { modifierValidator } from './validator';

// Export converter's entry point
export * from './converter';

// Utils
export {
    ADG_SCRIPTLET_MASK,
    COMMA_DOMAIN_LIST_SEPARATOR,
    NEGATION_MARKER,
    HINT_MARKER,
    IF,
    INCLUDE,
    MODIFIERS_SEPARATOR,
    MODIFIER_ASSIGN_OPERATOR,
    PIPE_MODIFIER_SEPARATOR,
    NETWORK_RULE_EXCEPTION_MARKER,
    NETWORK_RULE_SEPARATOR,
    PREPROCESSOR_MARKER,
    SAFARI_CB_AFFINITY,
    UBO_SCRIPTLET_MASK,
} from './shared/constants';
export { AdblockSyntax, AdblockProduct, getHumanReadableProductName } from './vocabulary/dialects';
export {
    combineSyntax,
    hasAllProducts,
    hasProduct,
    isUnknown,
    SYNTAX_ABP,
    SYNTAX_ADG,
    SYNTAX_ALL,
    SYNTAX_UBO,
    SYNTAX_UNKNOWN,
} from './vocabulary/syntax-flags';
export type { SyntaxFlags } from './vocabulary/syntax-flags';
export { type CosmeticRuleSeparatorFinderResult, CosmeticRuleSeparatorUtils } from './utils/cosmetic-rule-separator';
export { DomainUtils } from './shared/domain';
export { type VariableTable, LogicalExpressionUtils } from './ast/logical-expression';
export {
    ADBLOCK_URL_START,
    ADBLOCK_URL_START_REGEX,
    ADBLOCK_URL_SEPARATOR,
    ADBLOCK_URL_SEPARATOR_REGEX,
    ADBLOCK_WILDCARD,
    ADBLOCK_WILDCARD_REGEX,
    type RegexLiteralParts,
    SPECIAL_REGEX_SYMBOLS,
    RegExpUtils,
} from './shared/regexp';
export {
    QuoteType,
    QuoteUtils,
} from './shared/quotes';
export { type Position, PositionProvider } from './shared/position-provider';
export { RuleCategorizer } from './utils/categorizer';
export { SPECIAL_PSEUDO_CLASS_NAMES } from './vocabulary/special-pseudo-classes';

// CSS utilities
export { hasNativeCssPseudoClass } from './vocabulary/css';

// Constants
export { NATIVE_CSS_PSEUDO_CLASSES } from './vocabulary/css-pseudo-classes';
export { REMOVE_PROPERTY } from './shared/css-text';

// Compatibility tables

export {
    ExtendedCssPseudoClassArgumentType,
    ExtendedCssPseudoClassParentheses,
    Platform,
    PlatformExpressionEvaluator,
    ProductCode,
    ValidationContext,
    extendedCssPseudoClassesCompatibilityTable,
    modifiersCompatibilityTable,
    redirectsCompatibilityTable,
    scriptletsCompatibilityTable,
} from './compatibility-tables';
export type { ValidationIssue } from './compatibility-tables';

// Backwards-compatible platform bitmask enums (consumed by @adguard/scriptlets
// v2.x). Deprecated in favour of the Platform class above.
// TODO: remove these legacy enums once @adguard/scriptlets migrates to the
// `Platform` class (follow-up to AG-57813).
export {
    GenericPlatform,
    SpecificPlatform,
} from './compatibility-tables/platform-compat';

// Version
export { AGTREE_VERSION } from './version';
