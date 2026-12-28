/**
 * @file Public composition surface of the structural parser.
 *
 * Advanced API without an AST, for callers that reuse a ParserContext.
 * Internal buffer-layout constants (offsets/strides/bit flags) are
 * intentionally NOT exported — they are implementation details of ctx.data.
 */

// Context lifecycle
export {
    type ParserContext,
    createParserContext,
    initParserContext,
} from '../structural/context';

// Classification
export { RuleClassifier, RuleKind } from '../structural/classifier';
export {
    cosmeticSepTokenCount,
    cosmeticSepStartIndex,
    findCosmeticSeparator,
} from '../structural/cosmetic/separator';

// Structural readers (encapsulated views over ctx.data — layout stays internal)
export { NetworkRuleDataReader } from './network/network-rule-data-reader';
export {
    CosmeticRuleDataReader,
    CosmeticRuleSeparatorKind,
    type DomainItem,
} from './cosmetic/cosmetic-rule-data-reader';
export {
    type HostRuleParts,
    isHostRuleCandidate,
    splitHostRule,
    type TextRange,
} from '../structural/network/host-candidate';

// Backwards-compatible parser API (consumed by @adguard/scriptlets v2.x).
// `@adguard/scriptlets` imports these from this subpath, so the shim has to
// stay here as well as on `./compat` and the package root; removing it breaks
// scriptlet instantiation. New code should import it from `./compat`.
export { RuleParser, defaultParserOptions } from '../compat/rule-parser';
export type { LegacyParserOptions, OnParseError } from '../compat/rule-parser';

// Structural parser classes (compose over token sub-ranges)
export { StructuralRuleParser } from '../structural/rule';
export type { RuleParserOptions } from '../structural/rule';
export { NetworkRuleParser } from '../structural/network/network-rule';
export { ElementHidingParser } from '../structural/cosmetic/element-hiding';
export { AdgCssInjectionParser } from '../structural/cosmetic/css-injection';
export { DomainListParser } from '../structural/misc/domain-list';
export { ModifierListParser } from '../structural/misc/modifier-list';
export { ModifierParser } from '../structural/misc/modifier';
export { ValueParser } from '../structural/misc/value';
export { ParameterListParser } from '../structural/misc/parameter-list';
export { LogicalExpressionParser } from '../structural/misc/logical-expression';
export { SelectorListParser } from '../structural/css/selector-list';
export { CssAtRuleParser } from './css/atrule';
export {
    AgentCommentParser,
    HintCommentParser,
    MetadataCommentParser,
    PreprocessorCommentParser,
    SimpleCommentParser,
    CommentParser,
    CommentKind,
} from '../structural/comment';

// Per-parser buffer-sizing constants (needed to pre-size shared ctx.data
// for sub-range composition — the ONLY layout-related numbers that are public)
export { SL_MIN_DATA_SLOTS } from '../structural/css/selector-list';
export { CSS_INJ_MIN_DATA_SLOTS } from '../structural/cosmetic/constants';
export { AT_MIN_DATA_SLOTS } from './css/atrule';
