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
    COMMA,
    SLASH,
    PIPE,
    BOM,
    CR,
    LF,
} from '../shared/constants';
export { AdblockSyntax } from '../vocabulary/dialects';
export {
    collectRegexValueRegions,
    findNetworkRuleSeparatorIndex,
    isModifierListStart,
    type RegexValueRegion,
} from '../structural/network/regex-value-regions';
export { getBitCount } from '../shared/bit-count';
export { type ReadonlyRecord } from '../shared/types';
export { type CosmeticRuleSeparatorFinderResult, CosmeticRuleSeparatorUtils } from './cosmetic-rule-separator';
export { DomainUtils } from '../shared/domain';
export { type VariableTable, LogicalExpressionUtils } from '../ast/logical-expression';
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
} from '../shared/regexp';
export {
    QuoteType,
    QuoteUtils,
} from '../shared/quotes';
export { findLineEnd } from '../shared/lines/find-line-end';
export { firstLineStart } from '../shared/lines/first-line-start';
export { skipLineBreak } from '../shared/lines/skip-line-break';
export { type Position, PositionProvider } from '../shared/position-provider';
export { hasNativeCssPseudoClass } from '../vocabulary/css';
export { RuleCategorizer } from './categorizer';
export { SPECIAL_PSEUDO_CLASS_NAMES } from '../vocabulary/special-pseudo-classes';
export {
    cloneAgentCommentRule,
    cloneAppList,
    cloneCssAtRule,
    cloneCssAtRulePrelude,
    cloneCssBlock,
    cloneCssInjectionRule,
    cloneCssInjectionRuleBody,
    cloneCssRule,
    cloneCommentRule,
    cloneDomainList,
    cloneElementHidingRule,
    cloneElementHidingRuleBody,
    cloneEmptyRule,
    cloneExpression,
    cloneFilterList,
    cloneHintCommentRule,
    cloneHostRule,
    cloneHtmlFilteringRule,
    cloneHtmlFilteringRuleBody,
    cloneInvalidRule,
    cloneJsInjectionRule,
    cloneListItem,
    cloneMetadataCommentRule,
    cloneMethodList,
    cloneModifier,
    cloneModifierList,
    cloneNetworkRule,
    cloneParameter,
    cloneParameterList,
    clonePreProcessorCommentRule,
    cloneRaw,
    cloneRule,
    cloneScriptletInjectionRule,
    cloneScriptletInjectionRuleBody,
    cloneSelectorList,
    cloneStealthOptionList,
    cloneUboSelector,
    cloneValue,
} from './clone-nodes';
export { type CssInjectionMarkers, getCssInjectionMarkers } from './css-injection-markers';
