/**
 * @file Contract of the root entry `@adguard/agtree` in 6.0.0, and of the entries that are parts of it:
 * `./generator`, `./validator`, `./walker`, `./utils` and `./compatibility-tables`.
 *
 * Nothing here is implemented or exported yet. The declarations are the acceptance criteria of the issues that
 * implement them. `test/api/contract-entries.ts` says which name belongs to which entry.
 *
 * Rules of all files of the contract:
 *
 * - Offsets are UTF-16 code units. They index the exact string that was passed in, unless a comment says otherwise.
 * - A wrong argument is a `TypeError`, or a `RangeError` for a number that is out of range.
 * - Value sets are plain objects with a union type of the same name. A minor release may add members, so a consumer
 *   keeps a default branch.
 *
 * Rules of the functions and methods that parse text into nodes:
 *
 * - Wrong text is an {@link AdblockSyntaxError}, a limit that was exceeded a {@link ParserLimitError}.
 * - A strict function throws the first error. A tolerant one returns an {@link InvalidRule} or a {@link CssInvalid}
 *   instead. The tolerant functions of `./css` still throw a {@link ParserLimitError}.
 * - The result of a call does not depend on earlier calls.
 *
 * Cursors, scanners, readers and the converter follow other rules. The comments in their files describe them.
 */

import { type CssAttributeSelectorOperatorValue, type CssSelectorCombinatorValue } from './css';
import {
    type CombinationCheck,
    type ModifierCheck,
    type ProductCode,
    type ProductGroup,
} from './vocabulary';

export {
    CssDialect,
    parseCssDeclarationList,
    parseCssSelectorList,
    type CssAttributeSelectorOperatorValue,
    type CssFragmentOptions,
    type CssSelectorCombinatorValue,
    type CssSelectorListOptions,
    type CssTokenLimit,
} from './css';
export {
    CombinationCheck, ModifierCheck, ProductCode, ProductGroup, productGroups, productNames,
} from './vocabulary';
export {
    ConversionDiagnosticCode,
    ConversionStatus,
    ConversionTarget,
    convertFilterList,
    convertRule,
    convertRuleText,
    getConversionMessage,
    getConvertedForms,
    getConverterFingerprint,
    getModifierAliases,
    listConversionToText,
    parseConversionSourceMap,
    type ConversionDiagnostic,
    type ConversionOutcomeBase,
    type ListConversion,
    type ListConversionOptions,
    type RuleNodeConversion,
    type RuleTextConversion,
    type RuleTextDiagnostic,
    type StoredConversionSourceMap,
} from './converter';

// ---------------------------------------------------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Version of the package. A development build gives `0.0.0-dev`.
 */
export const AGTREE_VERSION: string;

/**
 * Version and a hash of the sources and the generated data. It changes with every build that behaves differently, also
 * between two development builds, so it is the right key for a cache of parsed or converted lists.
 */
export const AGTREE_BUILD_ID: string;

// ---------------------------------------------------------------------------------------------------------------------
// Helper types
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Readonly view of a node and of everything below it. Every function that only reads takes this type and works on a
 * deep-frozen tree. The node interfaces themselves stay mutable.
 */
export type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

/**
 * The opposite of {@link DeepReadonly}: the type of a copy of a readonly node.
 */
export type DeepMutable<T> = T extends object ? { -readonly [K in keyof T]: DeepMutable<T[K]> } : T;

// ---------------------------------------------------------------------------------------------------------------------
// Value sets
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Dialects that the parser can read.
 */
export const Dialect: {
    readonly AdGuard: 'AdGuard';
    readonly UblockOrigin: 'UblockOrigin';
    readonly AdblockPlus: 'AdblockPlus';
};
export type Dialect = typeof Dialect[keyof typeof Dialect];

/**
 * Dialect in which a rule is written. `Common` means the same text has the same meaning in several dialects.
 */
export const AdblockSyntax: {
    readonly Common: 'Common';
    readonly AdGuard: 'AdGuard';
    readonly UblockOrigin: 'UblockOrigin';
    readonly AdblockPlus: 'AdblockPlus';
};
export type AdblockSyntax = typeof AdblockSyntax[keyof typeof AdblockSyntax];

/**
 * Family of a rule: `category` of a rule node and `kind` of a cursor. `Skipped` is a rule that `skip` left out.
 */
export const RuleKind: {
    readonly Network: 'Network';
    readonly Cosmetic: 'Cosmetic';
    readonly Comment: 'Comment';
    readonly Empty: 'Empty';
    readonly Invalid: 'Invalid';
    readonly Skipped: 'Skipped';
};
export type RuleKind = typeof RuleKind[keyof typeof RuleKind];

/**
 * Types of comment rules.
 */
export const CommentRuleType: {
    readonly CommentRule: 'CommentRule';
    readonly MetadataCommentRule: 'MetadataCommentRule';
    readonly PreProcessorCommentRule: 'PreProcessorCommentRule';
    readonly AgentCommentRule: 'AgentCommentRule';
    readonly HintCommentRule: 'HintCommentRule';
};
export type CommentRuleType = typeof CommentRuleType[keyof typeof CommentRuleType];

/**
 * Types of cosmetic rules.
 */
export const CosmeticRuleType: {
    readonly ElementHidingRule: 'ElementHidingRule';
    readonly CssInjectionRule: 'CssInjectionRule';
    readonly ScriptletInjectionRule: 'ScriptletInjectionRule';
    readonly HtmlFilteringRule: 'HtmlFilteringRule';
    readonly JsInjectionRule: 'JsInjectionRule';
};
export type CosmeticRuleType = typeof CosmeticRuleType[keyof typeof CosmeticRuleType];

/**
 * Types of rules in the network family.
 */
export const NetworkRuleType: {
    readonly NetworkRule: 'NetworkRule';
    readonly HostRule: 'HostRule';
};
export type NetworkRuleType = typeof NetworkRuleType[keyof typeof NetworkRuleType];

/**
 * Separators between the domains and the body of a cosmetic rule.
 */
export const CosmeticRuleSeparator: {
    readonly ElementHiding: '##';
    readonly ElementHidingException: '#@#';
    readonly ExtendedElementHiding: '#?#';
    readonly ExtendedElementHidingException: '#@?#';
    /**
     * AdGuard CSS injection and Adblock Plus snippets share this text, and the body decides. A CSS body is a
     * {@link CssInjectionRule} in every set of dialects, the only AdGuard marker that is accepted without AdGuard. The
     * same holds for `#@$#`. Any other body is a snippet, and `DialectNotAccepted` without Adblock Plus.
     *
     * A body that is neither valid CSS nor a valid snippet is damaged CSS if it contains `{` or starts with `@`:
     * `#$#.ad { color: red`. Its error is the same in every set of dialects. All others are damaged snippets, so `#$#;`
     * is `DialectNotAccepted` without Adblock Plus.
     */
    readonly CssInjection: '#$#';
    readonly CssInjectionException: '#@$#';
    readonly ExtendedCssInjection: '#$?#';
    readonly ExtendedCssInjectionException: '#@$?#';
    readonly JsInjection: '#%#';
    readonly JsInjectionException: '#@%#';
    readonly HtmlFiltering: '$$';
    readonly HtmlFilteringException: '$@$';
};
export type CosmeticRuleSeparator = typeof CosmeticRuleSeparator[keyof typeof CosmeticRuleSeparator];

/**
 * Characters that start a comment.
 */
export const CommentMarker: {
    readonly Regular: '!';
    readonly Hashmark: '#';
};
export type CommentMarker = typeof CommentMarker[keyof typeof CommentMarker];

/**
 * Separators of a domain list.
 */
export const DomainListSeparator: {
    /**
     * Domains in front of a cosmetic separator.
     */
    readonly Comma: ',';
    /**
     * Values of `$domain`, `$from`, `$denyallow`, `$to` and `$top`.
     */
    readonly Pipe: '|';
};
export type DomainListSeparator = typeof DomainListSeparator[keyof typeof DomainListSeparator];

/**
 * Form of a domain list item.
 */
export const DomainItemKind: {
    /**
     * `example.com`.
     */
    readonly Plain: 'Plain';
    /**
     * `example.*`.
     */
    readonly Entity: 'Entity';
    /**
     * `/example\d/`.
     */
    readonly Regex: 'Regex';
    /**
     * `example.com>>`.
     */
    readonly Ancestor: 'Ancestor';
    /**
     * `example.org/path`.
     */
    readonly Path: 'Path';
};
export type DomainItemKind = typeof DomainItemKind[keyof typeof DomainItemKind];

/**
 * Quotes around a value.
 */
export const QuoteType: {
    readonly None: 'none';
    readonly Single: 'single';
    readonly Double: 'double';
    readonly Backtick: 'backtick';
};
export type QuoteType = typeof QuoteType[keyof typeof QuoteType];

/**
 * Operators of a logical expression.
 */
export const OperatorValue: {
    readonly Not: '!';
    readonly And: '&&';
    readonly Or: '||';
};
export type OperatorValue = typeof OperatorValue[keyof typeof OperatorValue];

/**
 * Line terminators that `raws` can hold.
 */
export const NewLine: {
    readonly Lf: 'lf';
    readonly CrLf: 'crlf';
    readonly Cr: 'cr';
};
export type NewLine = typeof NewLine[keyof typeof NewLine];

/**
 * Every value of `type`. The interfaces below describe the fields of each type.
 */
export const NodeType: {
    readonly FilterList: 'FilterList';
    readonly EmptyRule: 'EmptyRule';
    readonly InvalidRule: 'InvalidRule';
    readonly RawRule: 'RawRule';
    readonly CommentRule: 'CommentRule';
    readonly MetadataCommentRule: 'MetadataCommentRule';
    readonly PreProcessorCommentRule: 'PreProcessorCommentRule';
    readonly AgentCommentRule: 'AgentCommentRule';
    readonly HintCommentRule: 'HintCommentRule';
    readonly NetworkRule: 'NetworkRule';
    readonly HostRule: 'HostRule';
    readonly ElementHidingRule: 'ElementHidingRule';
    readonly CssInjectionRule: 'CssInjectionRule';
    readonly ScriptletInjectionRule: 'ScriptletInjectionRule';
    readonly HtmlFilteringRule: 'HtmlFilteringRule';
    readonly JsInjectionRule: 'JsInjectionRule';
    readonly Value: 'Value';
    readonly Raw: 'Raw';
    readonly Agent: 'Agent';
    readonly Hint: 'Hint';
    readonly Variable: 'Variable';
    readonly Operator: 'Operator';
    readonly Parenthesis: 'Parenthesis';
    readonly Parameter: 'Parameter';
    readonly ParameterList: 'ParameterList';
    readonly HostnameList: 'HostnameList';
    readonly ModifierList: 'ModifierList';
    readonly Modifier: 'Modifier';
    readonly DomainList: 'DomainList';
    readonly Domain: 'Domain';
    readonly AppList: 'AppList';
    readonly App: 'App';
    readonly MethodList: 'MethodList';
    readonly Method: 'Method';
    readonly StealthOptionList: 'StealthOptionList';
    readonly StealthOption: 'StealthOption';
    readonly ElementHidingRuleBody: 'ElementHidingRuleBody';
    readonly CssInjectionRuleBody: 'CssInjectionRuleBody';
    readonly ScriptletInjectionRuleBody: 'ScriptletInjectionRuleBody';
    readonly HtmlFilteringRuleBody: 'HtmlFilteringRuleBody';
    readonly NetworkPattern: 'NetworkPattern';
    readonly NetworkPatternDomainAnchor: 'NetworkPatternDomainAnchor';
    readonly NetworkPatternStartAnchor: 'NetworkPatternStartAnchor';
    readonly NetworkPatternEndAnchor: 'NetworkPatternEndAnchor';
    readonly NetworkPatternWildcard: 'NetworkPatternWildcard';
    readonly NetworkPatternSeparator: 'NetworkPatternSeparator';
    readonly NetworkPatternVerbatim: 'NetworkPatternVerbatim';
    readonly CssSelectorList: 'CssSelectorList';
    readonly CssComplexSelector: 'CssComplexSelector';
    readonly CssSelectorCombinator: 'CssSelectorCombinator';
    readonly CssTypeSelector: 'CssTypeSelector';
    readonly CssIdSelector: 'CssIdSelector';
    readonly CssClassSelector: 'CssClassSelector';
    readonly CssAttributeSelector: 'CssAttributeSelector';
    readonly CssPseudoClassSelector: 'CssPseudoClassSelector';
    readonly CssPseudoElementSelector: 'CssPseudoElementSelector';
    readonly CssDeclarationList: 'CssDeclarationList';
    readonly CssDeclaration: 'CssDeclaration';
    readonly CssStylesheet: 'CssStylesheet';
    readonly CssBlock: 'CssBlock';
    readonly CssRule: 'CssRule';
    readonly CssAtRule: 'CssAtRule';
    readonly CssComment: 'CssComment';
    readonly CssInvalid: 'CssInvalid';
};
export type NodeType = typeof NodeType[keyof typeof NodeType];

/**
 * Codes of all syntax errors, in rules, components, modifier values and CSS. A code names the problem, not the place.
 * Codes do not change in a minor release, but a minor release may add some.
 */
export const SyntaxErrorCode: {
    /**
     * A component was read completely, and text is left.
     */
    readonly UnexpectedText: 'UnexpectedText';
    /**
     * The input of a per-kind parser is blank.
     */
    readonly EmptyRule: 'EmptyRule';
    /**
     * A single rule contains LF or CR.
     */
    readonly LineBreakInRule: 'LineBreakInRule';
    /**
     * The text has a marker of a dialect that the options switch off, and the range is that of the marker. AdGuard has
     * the markers `#%#`, `$$`, `#$?#` and `[$`, uBlock Origin `^`, `+js(` and `script:inject(` after `##`, and Adblock
     * Plus `#$#` with a snippet. `#$#` and `#@$#` with a CSS body, valid or damaged, need no dialect. Without uBlock
     * Origin, `##+js` and `##+js (a)` are an {@link ElementHidingRule}.
     *
     * Syntax inside a body is not a marker: without its dialect, `##.ad:style(…)`, `:remove()`, `:matches-path(…)`,
     * `:matches-media(…)` and the `{ … }` of Adblock Plus belong to the selector of an {@link ElementHidingRule}.
     */
    readonly DialectNotAccepted: 'DialectNotAccepted';
    /**
     * A cosmetic rule has no separator.
     */
    readonly MissingCosmeticSeparator: 'MissingCosmeticSeparator';
    /**
     * The input of `parseCommentRule` neither starts with `!` or `#` nor has the form `[…]`.
     */
    readonly MissingCommentMarker: 'MissingCommentMarker';
    /**
     * A network rule has neither a pattern nor modifiers: `@@`. The pattern `//` is ordinary text.
     */
    readonly EmptyPattern: 'EmptyPattern';
    /**
     * A modifier has no name, or a modifier list has no modifier.
     */
    readonly EmptyModifier: 'EmptyModifier';
    /**
     * The `=` of a modifier, or a part that needs a value, is followed by nothing.
     */
    readonly EmptyValue: 'EmptyValue';
    /**
     * A modifier value lacks one of its delimiters: `$replace=/a/b`.
     */
    readonly MissingDelimiter: 'MissingDelimiter';
    /**
     * A regular expression has no closing `/`.
     */
    readonly UnterminatedRegex: 'UnterminatedRegex';
    /**
     * The flags of a regular expression are not letters.
     */
    readonly InvalidFlags: 'InvalidFlags';
    /**
     * A list has nothing between two separators, at its start or at its end, or a selector list is empty.
     */
    readonly EmptyListItem: 'EmptyListItem';
    /**
     * A `~` is repeated, followed by nothing or not allowed here.
     */
    readonly InvalidNegation: 'InvalidNegation';
    /**
     * A list item cannot be a domain.
     */
    readonly InvalidDomain: 'InvalidDomain';
    /**
     * The body or the media query of a rule is empty.
     */
    readonly EmptyBody: 'EmptyBody';
    /**
     * A `{ … }` block is needed here.
     */
    readonly MissingBlock: 'MissingBlock';
    /**
     * The text ends inside a bracket, string, comment or escape.
     */
    readonly UnexpectedEnd: 'UnexpectedEnd';
    /**
     * A bracket has no partner.
     */
    readonly UnbalancedBracket: 'UnbalancedBracket';
    /**
     * A token is not allowed at this place.
     */
    readonly UnexpectedToken: 'UnexpectedToken';
    /**
     * A name is needed here: `. {`, `@ {`, `[=a]`.
     */
    readonly MissingName: 'MissingName';
    /**
     * A declaration has no `:`.
     */
    readonly MissingColon: 'MissingColon';
    /**
     * A CSS string contains a line break.
     */
    readonly BadString: 'BadString';
    /**
     * An unquoted `url(…)` contains a character that is not allowed.
     */
    readonly BadUrl: 'BadUrl';
    /**
     * A combinator has no selector on one side.
     */
    readonly DanglingCombinator: 'DanglingCombinator';
    /**
     * A selector contains an unquoted `url(…)`.
     */
    readonly UrlToken: 'UrlToken';
    /**
     * `:remove()` has an argument, or the value of `remove:` is a single word other than `true`, or starts with no
     * letter: `{ remove: 1; }`. A longer value such as `true-ish` is an ordinary declaration.
     */
    readonly InvalidRemoveValue: 'InvalidRemoveValue';
    /**
     * A cosmetic modifier such as `:style()` stands where it is not allowed.
     */
    readonly MisplacedModifier: 'MisplacedModifier';
    /**
     * A cosmetic modifier occurs twice.
     */
    readonly DuplicateModifier: 'DuplicateModifier';
    /**
     * A scriptlet call has no name.
     */
    readonly EmptyScriptletCall: 'EmptyScriptletCall';
    /**
     * The text after a scriptlet marker is not a call.
     */
    readonly InvalidScriptletCall: 'InvalidScriptletCall';
    /**
     * The parameters of an AdGuard scriptlet use different quotes, or none.
     */
    readonly InconsistentQuotes: 'InconsistentQuotes';
    /**
     * The agents between `[` and `]` cannot be read.
     */
    readonly InvalidAgentList: 'InvalidAgentList';
    /**
     * A preprocessor directive needs parameters.
     */
    readonly MissingDirectiveParameters: 'MissingDirectiveParameters';
    /**
     * The condition of `!#if` is not a logical expression.
     */
    readonly InvalidPreprocessorExpression: 'InvalidPreprocessorExpression';
};
export type SyntaxErrorCode = typeof SyntaxErrorCode[keyof typeof SyntaxErrorCode];

/**
 * Limits that a {@link ParserLimitError} can name.
 */
export const LimitName: {
    readonly MaxTokens: 'maxTokens';
    readonly MaxModifiers: 'maxModifiers';
    readonly MaxDomains: 'maxDomains';
    readonly MaxScriptletArguments: 'maxScriptletArguments';
    /**
     * Fixed at 524,288; no option.
     */
    readonly MaxNetworkPatternParts: 'maxNetworkPatternParts';
    /**
     * Blocks inside blocks in `./css`. In a logical expression, the depth of the tree of nodes: fixed at 256, without
     * an option.
     */
    readonly MaxDepth: 'maxDepth';
};
export type LimitName = typeof LimitName[keyof typeof LimitName];

// ---------------------------------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Base class of the errors that describe a problem of the input. The library creates them, a consumer only reads.
 */
export abstract class AGTreeError extends Error {
    protected constructor(message: string, start: number, end: number);

    /**
     * Stable name of the problem.
     */
    abstract readonly code: string;

    /**
     * First offset of the problem.
     */
    readonly start: number;

    /**
     * Offset after the problem.
     */
    readonly end: number;
}

/**
 * The input breaks the grammar.
 */
export class AdblockSyntaxError extends AGTreeError {
    readonly code: SyntaxErrorCode;
}

/**
 * The input exceeds a limit.
 */
export class ParserLimitError extends AGTreeError {
    readonly code: 'LimitExceeded';

    readonly limit: LimitName;

    /**
     * The value of the limit.
     */
    readonly max: number;

    /**
     * The real size of the input, not the size at which reading stopped. For `maxDepth` it is the first level that is
     * too deep.
     */
    readonly actual: number;
}

/**
 * Common fields of the errors on nodes, which are plain data.
 */
export interface ErrorInfoBase<C extends string> {
    code: C;
    message: string;
    /**
     * First offset of the problem.
     */
    start: number;
    /**
     * Offset after the problem.
     */
    end: number;
}

/**
 * An {@link AdblockSyntaxError} as plain data.
 */
export interface SyntaxErrorInfo extends ErrorInfoBase<SyntaxErrorCode> {}

/**
 * A {@link ParserLimitError} as plain data, with the same fields.
 */
export interface LimitErrorInfo extends ErrorInfoBase<'LimitExceeded'> {
    limit: LimitName;
    max: number;
    actual: number;
}

/**
 * The reason why a rule is invalid. `start` and `end` cover only the problem, not the whole rule. They index the text
 * that was passed in, so for a rule in a list they index the list: in `||a.com^`, LF, `||example.com^$~` the range is
 * 24 to 25.
 */
export type RuleErrorInfo = SyntaxErrorInfo | LimitErrorInfo;

// ---------------------------------------------------------------------------------------------------------------------
// Nodes: common parts
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Base of every node. A tree has locations on all nodes or on none. A location is nested in the one of the parent, and
 * siblings do not overlap, except for the operators of uBlock Origin, see {@link CosmeticRuleBase.modifiers}. An empty
 * list has a zero-width location at its place. The location of a rule leaves out the whitespace at both ends, which
 * `String.prototype.trim` removes.
 *
 * Every field that an interface declares without `?` is always there, in the order of the declaration. A part that the
 * text does not have is `null`, or an empty list where the type does not allow `null`.
 *
 * Nodes are plain data without functions and cycles, so `structuredClone` and `JSON` keep them.
 */
export interface Node {
    type: NodeType;
    start?: number;
    end?: number;
}

/**
 * The exact text of a rule, with `raws: true`.
 */
export interface RuleRaws {
    /**
     * The line as written, with the whitespace at both ends and without the terminator.
     */
    text: string;
    /**
     * The terminator, `null` when the text ends without one. A single rule has none.
     */
    nl: NewLine | null;
}

/**
 * Base of every rule node.
 */
export interface RuleBase extends Node {
    category: RuleKind;
    syntax: AdblockSyntax;
    raws?: RuleRaws;
}

/**
 * Text that is never parsed further. No option and no minor release gives its field more structure, unlike a
 * {@link Raw}. The text is an exact slice of the source: never unescaped, lower-cased or trimmed inside.
 */
export interface Value<T extends string = string> extends Node {
    type: 'Value';
    value: T;
}

/**
 * Node types that a {@link Raw} can stand for.
 */
export type RawKind =
    | 'DomainList'
    | 'AppList'
    | 'MethodList'
    | 'StealthOptionList'
    | 'CssSelectorList'
    | 'CssDeclarationList'
    | 'HtmlFilteringRuleBody'
    | 'NetworkPattern';

/**
 * Text that has a structured form, but was not parsed. `kind` is the type of the node that the parser for it returns.
 * A `Raw` is not an error: with the option of {@link ComponentOptions} for the field, a node or a {@link CssInvalid}
 * stands there instead. List values of modifiers have no option and are always `Raw`.
 */
export interface Raw<K extends RawKind = RawKind> extends Node {
    type: 'Raw';
    kind: K;
    value: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Nodes: rules
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A blank line.
 */
export interface EmptyRule extends RuleBase {
    type: 'EmptyRule';
    category: 'Empty';
    syntax: 'Common';
}

/**
 * A rule that could not be parsed. Only tolerant functions return it.
 */
export interface InvalidRule extends RuleBase {
    type: 'InvalidRule';
    category: 'Invalid';
    syntax: 'Common';
    raw: string;
    error: RuleErrorInfo;
}

/**
 * A rule that the option `skip` left out.
 */
export interface RawRule extends RuleBase {
    type: 'RawRule';
    category: 'Skipped';
    syntax: 'Common';
    raw: string;
    kind: 'Network' | 'Cosmetic';
}

/**
 * A comment: `! Text` or `# text`. Lines such as `! Aglint …` are ordinary comments.
 */
export interface CommentRule extends RuleBase {
    type: 'CommentRule';
    category: 'Comment';
    syntax: 'Common';
    marker: Value<CommentMarker>;
    /**
     * Whitespace between marker and text, `''` when there is none.
     */
    markerSpacing: string;
    text: Value;
}

/**
 * `! Title: My list`.
 */
export interface MetadataCommentRule extends RuleBase {
    type: 'MetadataCommentRule';
    category: 'Comment';
    syntax: 'Common';
    marker: Value<CommentMarker>;
    header: Value;
    value: Value;
}

/**
 * `!#if (condition)`. The directives are `if`, `else`, `endif`, `include` and `safari_cb_affinity`. Whitespace, `(` or
 * the end of the line follows the name. Any other line that starts with `!#` is a {@link CommentRule}, for example
 * `!#endifx`.
 */
export interface PreProcessorCommentRule extends RuleBase {
    type: 'PreProcessorCommentRule';
    category: 'Comment';
    /**
     * `AdGuard` for `safari_cb_affinity`, else `Common`.
     */
    syntax: 'Common' | 'AdGuard';
    name: Value;
    /**
     * Expression of `if`, value of `include`, list of `safari_cb_affinity`, other text after `else` and `endif`.
     */
    params: Value | ParameterList | AnyExpressionNode | null;
}

/**
 * `[Adblock Plus 2.0; AdGuard]`.
 */
export interface AgentCommentRule extends RuleBase {
    type: 'AgentCommentRule';
    category: 'Comment';
    syntax: 'Common';
    children: Agent[];
}

/**
 * `!+ NOT_OPTIMIZED PLATFORM(windows)`.
 */
export interface HintCommentRule extends RuleBase {
    type: 'HintCommentRule';
    category: 'Comment';
    syntax: 'AdGuard';
    children: Hint[];
}

/**
 * A basic rule: `@@||example.com^$script`.
 */
export interface NetworkRule extends RuleBase {
    type: 'NetworkRule';
    category: 'Network';
    syntax: 'Common';
    exception: boolean;
    /**
     * Always equals `pattern.type === 'Value'`.
     */
    isRegexPattern: boolean;
    /**
     * `Value` for a regular expression. Else `NetworkPattern` with `components.patterns`, and `Raw` without it.
     */
    pattern: Raw<'NetworkPattern'> | NetworkPattern | Value;
    modifiers: ModifierList | null;
}

/**
 * A rule in the format of a hosts file, only with `hostRules: true`.
 */
export interface HostRule extends RuleBase {
    type: 'HostRule';
    category: 'Network';
    syntax: 'Common';
    /**
     * `null` for a hostname without an address.
     */
    ip: Value | null;
    hostnames: HostnameList;
    /**
     * The text after the `#`, without the whitespace at both ends.
     */
    comment: Value | null;
}

/**
 * Common fields of the cosmetic rules.
 */
export interface CosmeticRuleBase extends RuleBase {
    category: 'Cosmetic';
    exception: boolean;
    /**
     * Modifiers of `[$…]`, or operators of uBlock Origin such as `:matches-path()`. Empty when the rule has none. An
     * operator of uBlock Origin stands inside the range of the selector list, or of the body of a scriptlet rule, so
     * there siblings overlap. The field `place` of a modifier tells where it stands in a selector list.
     */
    modifiers: ModifierList;
    domains: DomainList;
    separator: Value<CosmeticRuleSeparator>;
}

/**
 * `example.com##.ad`.
 */
export interface ElementHidingRule extends CosmeticRuleBase {
    type: 'ElementHidingRule';
    body: ElementHidingRuleBody;
}

/**
 * `example.com#$#.ad { … }`, `example.com##.ad:style(…)`, `example.com##.ad { … }`. The first one has the syntax
 * `AdGuard` also when the options switch AdGuard off, see {@link CosmeticRuleSeparator}.
 */
export interface CssInjectionRule extends CosmeticRuleBase {
    type: 'CssInjectionRule';
    body: CssInjectionRuleBody;
}

/**
 * `#%#//scriptlet(…)`, `##+js(…)`, `#$#snippet …`.
 */
export interface ScriptletInjectionRule extends CosmeticRuleBase {
    type: 'ScriptletInjectionRule';
    body: ScriptletInjectionRuleBody;
}

/**
 * `example.com$$script[…]`, `example.com##^script`.
 */
export interface HtmlFilteringRule extends CosmeticRuleBase {
    type: 'HtmlFilteringRule';
    body: Raw<'HtmlFilteringRuleBody'> | HtmlFilteringRuleBody | CssInvalid;
}

/**
 * `example.com#%#script`.
 */
export interface JsInjectionRule extends CosmeticRuleBase {
    type: 'JsInjectionRule';
    /**
     * The exact text after the separator, without the whitespace at both ends.
     */
    body: Value;
}

/**
 * Selector list of a cosmetic rule.
 *
 * With operators of uBlock Origin, `Raw.value` is the selector without them, but the range covers the text with them,
 * for a parsed list too. So this range is not a selector: to parse it, use `value` or `components.selectors`. The nodes
 * inside a parsed list have exact positions.
 */
export type RuleSelectorList = Raw<'CssSelectorList'> | CssSelectorList | CssInvalid;

/**
 * Body of an element hiding rule.
 */
export interface ElementHidingRuleBody extends Node {
    type: 'ElementHidingRuleBody';
    selectorList: RuleSelectorList;
}

/**
 * Body of a CSS injection rule.
 */
export interface CssInjectionRuleBody extends Node {
    type: 'CssInjectionRuleBody';
    /**
     * The exact text after `@media`, including `not`, or the argument of `:matches-media(…)`. In a CSS injection rule,
     * `:not(:matches-media(…))` is not an operator and stays in the selector list.
     */
    mediaQueryList: Value | null;
    /**
     * Where `:matches-media(…)` stands in the selector list. `null` for `@media`, for a rule without a media query and
     * for the default place. It has no effect in a rule that is written with `@media`.
     */
    mediaQueryPlace: OperatorPlace | null;
    selectorList: RuleSelectorList;
    /**
     * `null` only for `:remove()`. `getCssInjectionMarkers` reads `{ remove: true; }` from the text.
     */
    declarationList: Raw<'CssDeclarationList'> | CssDeclarationList | CssInvalid | null;
}

/**
 * Body of a scriptlet injection rule: one call, or a chain of Adblock Plus snippets.
 */
export interface ScriptletInjectionRuleBody extends Node {
    type: 'ScriptletInjectionRuleBody';
    /**
     * The calls. The first parameter of a call is the name. `+js()` and `script:inject()` in any rule, and
     * `//scriptlet()` in an exception, have no call. `#@%#//scriptlet('')` has one with an empty name.
     */
    children: ParameterList[];
    /**
     * `true` only for `script:inject(…)`, the old spelling of `+js(…)`.
     */
    legacyMarker: boolean;
    /**
     * `true` only for a chain of Adblock Plus snippets that ends in `;`.
     */
    trailingSemicolon: boolean;
}

/**
 * Body of an HTML filtering rule, with `components.html`.
 */
export interface HtmlFilteringRuleBody extends Node {
    type: 'HtmlFilteringRuleBody';
    /**
     * Attribute values keep a doubled quote as written; `unescapeParameter` resolves it.
     */
    selectorList: CssSelectorList;
}

/**
 * Any network rule.
 */
export type AnyNetworkRule = NetworkRule | HostRule;

/**
 * Any comment rule.
 */
export type AnyCommentRule =
    | CommentRule
    | MetadataCommentRule
    | PreProcessorCommentRule
    | AgentCommentRule
    | HintCommentRule;

/**
 * Any cosmetic rule.
 */
export type AnyCosmeticRule =
    | ElementHidingRule
    | CssInjectionRule
    | ScriptletInjectionRule
    | HtmlFilteringRule
    | JsInjectionRule;

/**
 * What a strict parser returns for one rule.
 */
export type Rule = EmptyRule | AnyCommentRule | AnyCosmeticRule | AnyNetworkRule | RawRule;

/**
 * What a filter list contains.
 */
export type AnyRule = Rule | InvalidRule;

/**
 * A filter list. Line `n` of the text is `children[n]`.
 */
export interface FilterList extends Node {
    type: 'FilterList';
    children: AnyRule[];
    /**
     * `true` when the text starts with a byte order mark (U+FEFF). The mark belongs to no rule.
     */
    byteOrderMark: boolean;
    /**
     * `true` when a line break follows the last line. It has no effect in a list without rules.
     */
    trailingLineBreak: boolean;
}

// ---------------------------------------------------------------------------------------------------------------------
// Nodes: parts of comments
// ---------------------------------------------------------------------------------------------------------------------

/**
 * One entry of an agent comment.
 */
export interface Agent extends Node {
    type: 'Agent';
    /**
     * Dialect that the name stands for, `Common` for an unknown name.
     */
    syntax: AdblockSyntax;
    adblock: Value;
    version: Value | null;
}

/**
 * One hint.
 */
export interface Hint extends Node {
    type: 'Hint';
    name: Value;
    /**
     * `null` without parentheses, an empty list for `()`.
     */
    params: ParameterList | null;
}

/**
 * A variable of a logical expression. `true` and `false` are variables too.
 */
export interface ExpressionVariableNode extends Node {
    type: 'Variable';
    name: string;
}

/**
 * An operation of a logical expression.
 */
export interface ExpressionOperatorNode extends Node {
    type: 'Operator';
    operator: OperatorValue;
    left: AnyExpressionNode;
    /**
     * `null` for `!`.
     */
    right: AnyExpressionNode | null;
}

/**
 * An expression in parentheses.
 */
export interface ExpressionParenthesisNode extends Node {
    type: 'Parenthesis';
    expression: AnyExpressionNode;
}

/**
 * Any node of a logical expression.
 */
export type AnyExpressionNode = ExpressionVariableNode | ExpressionOperatorNode | ExpressionParenthesisNode;

// ---------------------------------------------------------------------------------------------------------------------
// Nodes: lists
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A parameter of a scriptlet, a hint or a directive. Its location includes the quotes.
 */
export interface Parameter extends Node {
    type: 'Parameter';
    /**
     * The text inside the quotes, never unescaped. `''` with a quote type is an empty string.
     */
    value: string;
    quoteType: QuoteType;
}

/**
 * Parameters. An omitted parameter is a {@link Parameter} with `''` and without quotes, never a hole.
 */
export interface ParameterList extends Node {
    type: 'ParameterList';
    children: Parameter[];
}

/**
 * Hostnames of a host rule.
 */
export interface HostnameList extends Node {
    type: 'HostnameList';
    children: Value[];
}

/**
 * Modifiers of a rule.
 */
export interface ModifierList extends Node {
    type: 'ModifierList';
    children: Modifier[];
}

/**
 * Where an operator of uBlock Origin stands in a selector list that does not contain it. An operator is a
 * {@link Modifier} for `:matches-path()`, `:matches-media()` or one of their `:not(…)` forms, or the media query of a
 * {@link CssInjectionRuleBody}.
 *
 * The place has a meaning, because uBlock Origin reads a selector from left to right: `##:matches-path(/x) .a, .b`
 * selects both, but `##.a:matches-path(/x), .b` selects each `.b` inside of `.a`.
 *
 * `null` in a field of this type is the default place: before the selector list, with a space after the operator.
 * Conversion and nodes built by hand use it.
 *
 * No value makes `generateRule` throw, and none changes the selector list or the number of operators:
 * - A negative offset is 0, and one beyond the end is the end.
 * - An offset inside of a name, a string or a pair of brackets moves to the end of this part. If the part has no end,
 *   it moves to its start.
 * - The spaces are written only at the ends of the selector list and next to whitespace, a comma or a combinator.
 * - Operators with the same offset stand in the order of `order`. With the same `order` too, the media query is the
 *   last one, and the others stand as in the list of modifiers.
 *
 * A changed selector list needs a new offset, or `null`. The old offset can be a wrong place in the new text. A space
 * belongs to the operator next to it, so it goes when this operator is removed.
 */
export interface OperatorPlace {
    /**
     * Index in the text of the selector list without operators: in `value` of a {@link Raw} or a {@link CssInvalid},
     * and in the result of {@link generateCssSelectorList} for a parsed list. So it is not an index of the source.
     */
    offset: number;
    /**
     * Number of operators of the rule before this one. It decides only between operators with the same offset.
     */
    order: number;
    /**
     * `true` when whitespace stands before the operator: `.a :matches-path(/x)` tests the descendants of `.a`.
     */
    spaceBefore: boolean;
    /**
     * `true` when whitespace follows the operator, as in `:matches-path(/x) .a`.
     */
    spaceAfter: boolean;
}

/**
 * One modifier. Its location includes the `~`.
 */
export interface Modifier extends Node {
    type: 'Modifier';
    name: Value;
    exception: boolean;
    /**
     * `Raw` for list values: `DomainList` for `$domain`, `$from`, `$denyallow`, `$to` and `$top`, `AppList` for
     * `$app`, `MethodList` for `$method`, `StealthOptionList` for `$stealth`. `null` without a value.
     */
    value: Value | Raw<'DomainList' | 'AppList' | 'MethodList' | 'StealthOptionList'> | null;
    /**
     * Where an operator of uBlock Origin stands in the selector list. `null` for its default place, for every other
     * modifier, and after a scriptlet call.
     */
    place: OperatorPlace | null;
}

/**
 * Domains of a cosmetic rule or of a modifier.
 */
export interface DomainList extends Node {
    type: 'DomainList';
    separator: DomainListSeparator;
    children: Domain[];
}

/**
 * One domain. Its location includes the `~`, so `value` starts at `end - value.length`.
 */
export interface Domain extends Node {
    type: 'Domain';
    kind: DomainItemKind;
    value: string;
    exception: boolean;
}

/**
 * Common fields of the items of `$app`, `$method` and `$stealth`. The location of an item includes the `~`.
 */
export interface PipeListItemBase extends Node {
    /**
     * Without the `~`.
     */
    value: string;
    exception: boolean;
}

/**
 * Common fields of the values of `$app`, `$method` and `$stealth`.
 */
export interface PipeListBase<T extends PipeListItemBase> extends Node {
    separator: '|';
    children: T[];
}

/**
 * Value of `$app`.
 */
export interface AppList extends PipeListBase<App> {
    type: 'AppList';
}

/**
 * One app.
 */
export interface App extends PipeListItemBase {
    type: 'App';
}

/**
 * Value of `$method`.
 */
export interface MethodList extends PipeListBase<Method> {
    type: 'MethodList';
}

/**
 * One request method.
 */
export interface Method extends PipeListItemBase {
    type: 'Method';
}

/**
 * Value of `$stealth`.
 */
export interface StealthOptionList extends PipeListBase<StealthOption> {
    type: 'StealthOptionList';
}

/**
 * One option of `$stealth`.
 */
export interface StealthOption extends PipeListItemBase {
    type: 'StealthOption';
}

// ---------------------------------------------------------------------------------------------------------------------
// Nodes: network patterns
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A network pattern in parts. The children cover the pattern without gaps, in source order. Every `*` and `^` is one
 * child. A backslash is ordinary text. An empty pattern has no children.
 */
export interface NetworkPattern extends Node {
    type: 'NetworkPattern';
    children: NetworkPatternPart[];
}

/**
 * `||` at the start.
 */
export interface NetworkPatternDomainAnchor extends Node {
    type: 'NetworkPatternDomainAnchor';
}

/**
 * `|` at the start.
 */
export interface NetworkPatternStartAnchor extends Node {
    type: 'NetworkPatternStartAnchor';
}

/**
 * `|` at the end.
 */
export interface NetworkPatternEndAnchor extends Node {
    type: 'NetworkPatternEndAnchor';
}

/**
 * `*`.
 */
export interface NetworkPatternWildcard extends Node {
    type: 'NetworkPatternWildcard';
}

/**
 * `^`.
 */
export interface NetworkPatternSeparator extends Node {
    type: 'NetworkPatternSeparator';
}

/**
 * Text that is matched as written. It is never empty, and two of them never stand side by side.
 */
export interface NetworkPatternVerbatim extends Node {
    type: 'NetworkPatternVerbatim';
    value: string;
}

/**
 * Any part of a network pattern.
 */
export type NetworkPatternPart =
    | NetworkPatternDomainAnchor
    | NetworkPatternStartAnchor
    | NetworkPatternEndAnchor
    | NetworkPatternWildcard
    | NetworkPatternSeparator
    | NetworkPatternVerbatim;

// ---------------------------------------------------------------------------------------------------------------------
// Nodes: CSS
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A comment of a list. `value` is the text between `/*` and the closing mark. A comment belongs to the innermost list
 * or block in which it stands. A comment inside a value, argument, prelude or invalid text stays part of that text.
 *
 * `gap` is the number of pieces of the list that come before the comment. These are the pieces, in the order in which
 * the generator writes them.
 *
 * - between selectors: `,`
 * - combinator: one, also for a space
 * - type and id: one, the id with its `#`
 * - class: `.`, name
 * - attribute: `[`, name, operator, value with its quotes, flag, `]`
 * - pseudo-class: `:`, name with its argument
 * - pseudo-element: `:`, `:`, name with its argument
 * - declaration: property, `:`, value (also an empty one), `!`, `important`, `;`
 * - rule: prelude, block
 * - at-rule: name, prelude, block or `;`
 * - invalid text: the text, and `;` inside a block.
 *
 * The generator writes a comment whose gap is too large at the end.
 */
export interface CssComment extends Node {
    type: 'CssComment';
    value: string;
    gap: number;
}

/**
 * A selector list.
 */
export interface CssSelectorList extends Node {
    type: 'CssSelectorList';
    children: CssComplexSelector[];
    comments: CssComment[];
}

/**
 * Compound selectors and the combinators between them, in source order.
 */
export interface CssComplexSelector extends Node {
    type: 'CssComplexSelector';
    children: (CssSimpleSelector | CssSelectorCombinator)[];
}

/**
 * A combinator.
 */
export interface CssSelectorCombinator extends Node {
    type: 'CssSelectorCombinator';
    value: CssSelectorCombinatorValue;
}

/**
 * `div` or `*`.
 */
export interface CssTypeSelector extends Node {
    type: 'CssTypeSelector';
    value: string;
}

/**
 * `#ad`, without the `#` in `value`.
 */
export interface CssIdSelector extends Node {
    type: 'CssIdSelector';
    value: string;
}

/**
 * `.ad`, without the `.` in `value`.
 */
export interface CssClassSelector extends Node {
    type: 'CssClassSelector';
    value: string;
}

/**
 * `[name]`, `[name="value" i]`.
 */
export interface CssAttributeSelector extends Node {
    type: 'CssAttributeSelector';
    name: Value;
    operator: Value<CssAttributeSelectorOperatorValue> | null;
    /**
     * The text inside the quotes, never unescaped.
     */
    value: Value | null;
    quoteType: QuoteType;
    /**
     * `i` or `s` as written, so also `I` and `S`.
     */
    flag: Value | null;
}

/**
 * Common fields of pseudo-classes and pseudo-elements.
 */
export interface CssPseudoSelectorBase extends Node {
    /**
     * Without the colons.
     */
    name: Value;
    /**
     * `null` without parentheses, `''` for `()`. The text has no CSS whitespace at its ends, except for `:contains()`,
     * `:-abp-contains()` and `:has-text()`, in any case, in the dialect `AdGuard`. A space that ends an escape is no
     * whitespace. Comments belong to the text. The location delimits exactly this text, and is empty directly after `(`
     * without a text. `source.slice(name.end + 1, node.end - 1)` is everything between the parentheses.
     */
    argument: Value | null;
}

/**
 * `:name` or `:name(argument)`. `:before` with one colon is a pseudo-class, so that it is written back unchanged.
 */
export interface CssPseudoClassSelector extends CssPseudoSelectorBase {
    type: 'CssPseudoClassSelector';
}

/**
 * `::name` or `::name(argument)`.
 */
export interface CssPseudoElementSelector extends CssPseudoSelectorBase {
    type: 'CssPseudoElementSelector';
}

/**
 * Any part of a compound selector.
 */
export type CssSimpleSelector =
    | CssTypeSelector
    | CssIdSelector
    | CssClassSelector
    | CssAttributeSelector
    | CssPseudoClassSelector
    | CssPseudoElementSelector;

/**
 * Declarations without nested rules. Only a {@link CssBlock} can have nested rules, and a filter rule has no block.
 */
export interface CssDeclarationList extends Node {
    type: 'CssDeclarationList';
    children: CssDeclaration[];
    comments: CssComment[];
    trailingSemicolon: boolean;
}

/**
 * A declaration.
 */
export interface CssDeclaration extends Node {
    type: 'CssDeclaration';
    property: Value;
    /**
     * Without `!important`.
     */
    value: Value;
    important: boolean;
}

/**
 * Common fields of the nodes that hold rules and declarations. Only `./css` returns them.
 */
export interface CssItemListBase extends Node {
    children: CssItem[];
    comments: CssComment[];
    /**
     * Set when the end of the text cut off this node, not one inside it.
     */
    error: SyntaxErrorInfo | null;
}

/**
 * A stylesheet.
 */
export interface CssStylesheet extends CssItemListBase {
    type: 'CssStylesheet';
}

/**
 * The contents of a block of a stylesheet.
 */
export interface CssBlock extends CssItemListBase {
    type: 'CssBlock';
}

/**
 * A rule of a stylesheet. Its prelude is text, because only the caller knows whether it is a selector.
 */
export interface CssRule extends Node {
    type: 'CssRule';
    prelude: Value;
    block: CssBlock;
}

/**
 * An at-rule of a stylesheet.
 */
export interface CssAtRule extends Node {
    type: 'CssAtRule';
    /**
     * Without the `@`.
     */
    name: Value;
    prelude: Value | null;
    block: CssBlock | null;
    /**
     * Set when the prelude is damaged.
     */
    error: SyntaxErrorInfo | null;
}

/**
 * CSS that could not be parsed. It occurs in a filter rule only if the option of {@link ComponentOptions} for this part
 * is on. It replaces only the damaged part: type, domains, modifiers and the other CSS part are the same as with the
 * option off. Tolerant functions and `materialize` return the rule. Strict functions throw the error instead. If both
 * CSS parts are damaged, they throw the first error in the text.
 */
export interface CssInvalid extends Node {
    type: 'CssInvalid';
    value: string;
    error: SyntaxErrorInfo;
}

/**
 * Any child of a stylesheet or a block.
 */
export type CssItem = CssRule | CssAtRule | CssDeclaration | CssInvalid;

/**
 * Any node.
 */
export type AnyNode =
    | FilterList
    | AnyRule
    | Value
    | Raw
    | Agent
    | Hint
    | AnyExpressionNode
    | Parameter
    | ParameterList
    | HostnameList
    | ModifierList
    | Modifier
    | DomainList
    | Domain
    | AppList
    | App
    | MethodList
    | Method
    | StealthOptionList
    | StealthOption
    | ElementHidingRuleBody
    | CssInjectionRuleBody
    | ScriptletInjectionRuleBody
    | HtmlFilteringRuleBody
    | NetworkPattern
    | NetworkPatternPart
    | CssSelectorList
    | CssComplexSelector
    | CssSelectorCombinator
    | CssSimpleSelector
    | CssDeclarationList
    | CssStylesheet
    | CssBlock
    | CssItem
    | CssComment;

// ---------------------------------------------------------------------------------------------------------------------
// Parsing: rules and lists
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Parts of a rule that are parsed into nodes while the rule is built. All are off by default.
 */
export interface ComponentOptions {
    /**
     * Selector lists of element hiding and CSS injection rules.
     */
    selectors?: boolean;
    /**
     * Declaration lists of CSS injection rules.
     */
    declarations?: boolean;
    /**
     * Bodies of HTML filtering rules.
     */
    html?: boolean;
    /**
     * Patterns of network rules. This option never causes an error, because every text is a valid pattern.
     */
    patterns?: boolean;
}

/**
 * Families of rules that are recognized but not parsed. Default `false` for each.
 */
export interface SkipOptions {
    network?: boolean;
    cosmetic?: boolean;
}

/**
 * Options of the general parsers. They are read once per call, and reading them allocates nothing.
 */
export interface ParseOptions {
    /**
     * Adds `start` and `end` to every node. Default `false`: the keys are absent.
     */
    locations?: boolean;
    /**
     * Adds `raws` to every rule. Default `false`: the key is absent.
     */
    raws?: boolean;
    /**
     * Accepted dialects, all by default. An empty array is a `RangeError`. Text that several dialects can read gets
     * the AdGuard meaning, then the one of uBlock Origin, then the one of Adblock Plus.
     */
    dialects?: readonly Dialect[];
    components?: ComponentOptions;
    /**
     * Reads an address followed by hostnames, and a line that is a single valid hostname, as a {@link HostRule}.
     * Default `false`.
     */
    hostRules?: boolean;
    skip?: SkipOptions;
}

/**
 * Options of the list parsers.
 */
export interface FilterListParseOptions extends ParseOptions {
    /**
     * Returns an {@link InvalidRule} for a bad line, and a {@link CssInvalid} in a rule with damaged CSS. Default
     * `true`; `false` throws the first error.
     */
    tolerant?: boolean;
}

/**
 * Limits of a parser: integers from 1 to the cap, else a `RangeError`. The default of a limit is its cap. Buffers grow
 * up to the limit, so a high limit costs nothing until it is needed.
 */
export interface ParserLimits {
    /**
     * Tokens of one rule. Cap 262,144. Agents, hints and parameters have no limit of their own.
     */
    maxTokens?: number;
    /**
     * Modifiers of one rule. Cap 65,536.
     */
    maxModifiers?: number;
    /**
     * Domains of one list, and items of one value of `$app`, `$method` or `$stealth`. Cap 65,536.
     */
    maxDomains?: number;
    /**
     * Arguments of the scriptlet calls of one rule. Cap 32,768.
     */
    maxScriptletArguments?: number;
}

/**
 * Parses one rule. Everything that `String.prototype.trim` removes is ignored at both ends; an LF or CR inside is
 * `LineBreakInRule`. Blank text is an {@link EmptyRule}. The result equals that of a new {@link RuleParser}, also when
 * a getter of `options` calls `parseRule` again. After the call the library keeps no reference to `source`.
 */
export function parseRule(source: string, options?: ParseOptions): Rule;

/**
 * Parses a filter list. LF, CRLF and a lone CR end a line, and nothing else. A final terminator starts no line, and an
 * empty text has no lines. A byte order mark at the start is not a part of the first line, and
 * {@link FilterList.byteOrderMark} records it. A text with only the mark has no lines.
 */
export function parseFilterList(source: string, options?: FilterListParseOptions): FilterList;

/**
 * Parser for many single rules. It keeps its buffers between calls.
 */
export class RuleParser {
    constructor(limits?: ParserLimits);

    /**
     * Same semantics as {@link parseRule}.
     */
    parse(source: string, options?: ParseOptions): Rule;

    /**
     * Returns an {@link InvalidRule} with the same code and range where {@link RuleParser.parse} throws. For damaged
     * CSS it returns the rule with a {@link CssInvalid} instead.
     */
    parseTolerant(source: string, options?: ParseOptions): AnyRule;

    /**
     * Drops the reference to the source and shrinks the buffers. The parser can be used again.
     */
    release(): void;
}

/**
 * Parser for many filter lists.
 */
export class FilterListParser {
    constructor(limits?: ParserLimits);

    /**
     * Same semantics as {@link parseFilterList}.
     */
    parse(source: string, options?: FilterListParseOptions): FilterList;

    /**
     * Drops the reference to the source and shrinks the buffers. The parser can be used again.
     */
    release(): void;
}

// ---------------------------------------------------------------------------------------------------------------------
// Parsing: one kind of rule
//
// The function selects the grammar. It does not detect the kind: `parseNetworkRule('example.com##.ad')` is a network
// rule with that pattern. Text is trimmed as in `parseRule`, and blank text is the error `EmptyRule`. Other options are
// a type error and ignored at run time.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Options of {@link parseNetworkRule}. Of `components`, only `patterns` is read.
 */
export type NetworkRuleOptions = Pick<ParseOptions, 'locations' | 'raws' | 'hostRules' | 'components'>;

/**
 * Options of {@link parseCosmeticRule}. Of `components`, `patterns` is not read.
 */
export type CosmeticRuleOptions = Pick<ParseOptions, 'locations' | 'raws' | 'dialects' | 'components'>;

/**
 * Options of {@link parseCommentRule}.
 */
export type CommentRuleOptions = Pick<ParseOptions, 'locations' | 'raws'>;

/**
 * Parses a network rule. A {@link HostRule} is possible only with `hostRules: true`.
 */
export function parseNetworkRule(source: string, options?: NetworkRuleOptions & { hostRules?: false }): NetworkRule;
export function parseNetworkRule(
    source: string,
    options: NetworkRuleOptions & { hostRules: true },
): AnyNetworkRule;
export function parseNetworkRule(source: string, options?: NetworkRuleOptions): AnyNetworkRule;

/**
 * Parses a cosmetic rule. Text without a separator is the error `MissingCosmeticSeparator`.
 */
export function parseCosmeticRule(source: string, options?: CosmeticRuleOptions): AnyCosmeticRule;

/**
 * Parses a comment. Text without `!` or `#` at the start that is no `[…]` is the error `MissingCommentMarker`.
 */
export function parseCommentRule(source: string, options?: CommentRuleOptions): AnyCommentRule;

// ---------------------------------------------------------------------------------------------------------------------
// Parsing: components
//
// Every function parses `source[start, end)` without a copy, and its offsets index `source`. It must read the whole
// range: text that is left is `UnexpectedText`. The strings of the nodes are slices of `source`; `detachNode` copies
// them.
//
// Given the range of a node of a parsed rule, a function returns an equal node. Given the range of a `Raw`, it returns
// the node of its kind. Exceptions:
// - The body of an HTML filtering rule: only `components.html` gives an `HtmlFilteringRuleBody`.
// - Operators of uBlock Origin: no function reads them, and the range of a selector list or of a scriptlet body
//   contains them.
// - The empty modifier list of a cosmetic rule: `parseModifierList` throws `EmptyModifier`.
// - The body of an AdGuard HTML filtering rule can have a doubled quote in an attribute value, and unbalanced
//   parentheses in its last raw argument. `parseCssSelectorList` refuses both.
// - `+js()` and `script:inject()` in any rule, and `//scriptlet()` in an exception, have no scriptlet call.
//   `parseScriptletCall` throws `EmptyScriptletCall` for these bodies.
// - A rule keeps a list value as `Raw` without a check. So `$domain=a.com||b.com` is a valid rule for the parser, but
//   `parseDomainList` throws `EmptyListItem`, and `validateModifier` and `validateRule` give `InvalidValue`.
//
// An empty range gives an empty list from `parseDomainList` and `parseCssDeclarationList`, and an empty pattern from
// `parseNetworkPattern`. The others throw, with an empty range at `start`: `EmptyModifier` for a modifier and a
// modifier list, `EmptyValue` for apps, methods and Stealth Mode options, `EmptyBody` for a scriptlet call,
// `EmptyListItem` for a selector list and `MissingDirectiveParameters` for a logical expression.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Options of the component parsers.
 */
export interface FragmentOptions {
    /**
     * First offset, default 0.
     */
    start?: number;
    /**
     * Offset after the last character, default `source.length`.
     */
    end?: number;
    /**
     * Adds locations to every node. Default `false`.
     */
    locations?: boolean;
}

/**
 * Options of {@link parseDomainList}.
 */
export interface DomainListOptions extends FragmentOptions {
    /**
     * Required, because a wrong one gives wrong domains without an error. For a `Raw` of a modifier it is `|`.
     */
    separator: DomainListSeparator;
}

/**
 * Options of {@link parseScriptletCall}.
 */
export interface ScriptletCallOptions extends FragmentOptions {
    /**
     * Required: the three dialects have different calls.
     */
    dialect: Dialect;
}

/**
 * Parses exactly one modifier. A second one is `UnexpectedText`, from the comma to the end.
 */
export function parseModifier(source: string, options?: FragmentOptions): Modifier;

/**
 * Parses the text after `$`, or the text inside `[$…]`.
 */
export function parseModifierList(source: string, options?: FragmentOptions): ModifierList;

/**
 * Parses the domains of a cosmetic rule or of a modifier.
 */
export function parseDomainList(source: string, options: DomainListOptions): DomainList;

/**
 * Parses the value of `$app`.
 */
export function parseAppList(source: string, options?: FragmentOptions): AppList;

/**
 * Parses the value of `$method`.
 */
export function parseMethodList(source: string, options?: FragmentOptions): MethodList;

/**
 * Parses the value of `$stealth`.
 */
export function parseStealthOptionList(source: string, options?: FragmentOptions): StealthOptionList;

/**
 * Parses the body of a scriptlet rule: `//scriptlet(…)`, `+js(…)`, `script:inject(…)` or a chain of snippets.
 */
export function parseScriptletCall(source: string, options: ScriptletCallOptions): ScriptletInjectionRuleBody;

/**
 * Parses the condition of `!#if`. The tree has at most 256 levels, else the error is a {@link ParserLimitError} for
 * `maxDepth`. Every node is a level, so each further operator of `a || b || c` adds one.
 */
export function parseLogicalExpression(source: string, options?: FragmentOptions): AnyExpressionNode;

/**
 * Parses a network pattern without `@@` and modifiers. A {@link Value} is a regular expression. There are no syntax
 * errors and no trimming. More than 524,288 parts are a {@link ParserLimitError}.
 */
export function parseNetworkPattern(source: string, options?: FragmentOptions): NetworkPattern | Value;

// ---------------------------------------------------------------------------------------------------------------------
// Generating, also `./generator`
//
// A node that contradicts itself is a `TypeError`, for example `exception: true` with the separator `##`.
//
// The functions write every text as it is. They escape nothing, because the nodes hold escaped text. These texts are a
// `TypeError`, because the result would be another rule or more than one:
// - A line break in a rule, or in the `text` of its `raws`. But `generateRule` writes the `raw` of an `InvalidRule` as
//   it is.
// - Text in quotes that ends before its closing quote, for example `a'b` in single quotes, or after it, with an odd
//   number of `\` at its end. `QuoteUtils.escapeUnescapedOccurrences` escapes the quotes, but not the `\`. A
//   doubled quote in an attribute value of an AdGuard HTML filtering rule is allowed.
// - The closing mark in the text of a `CssComment`.
//
// No other text is checked. For example, the consumer has to escape a `,` in the value of a modifier, else another
// modifier starts there. A consumer that is not sure can parse the result again.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Options of {@link generateFilterList}.
 */
export interface GenerateFilterListOptions {
    /**
     * Writes `raws` where a rule has them, so an unchanged list is written back byte by byte. Default `false`.
     */
    preferRaws?: boolean;
}

/**
 * Writes a rule in the dialect of its `syntax`.
 *
 * For a rule that was parsed and not changed, the result is the trimmed text of network rules and {@link CommentRule}.
 * JavaScript rules and cosmetic rules with unparsed CSS keep their text too, with two exceptions:
 * - Whitespace can change after the `]` of `[$…]`, after the separator, and at the ends of a CSS part or of the
 *   argument of an operator of uBlock Origin.
 * - Nested `:not(…)` around an operator of uBlock Origin are reduced to one or none.
 *
 * In all other rules, whitespace between items can change: host rules, scriptlet calls, hints, directives, agents,
 * metadata and parsed CSS. In parsed CSS, the spelling of `!important` can change too.
 */
export function generateRule(node: DeepReadonly<AnyRule>): string;

/**
 * Writes a list, with a byte order mark at the start if {@link FilterList.byteOrderMark} is `true`. Without
 * `preferRaws`, LF stands between the rules, and after the last one if {@link FilterList.trailingLineBreak} is `true`.
 */
export function generateFilterList(list: DeepReadonly<FilterList>, options?: GenerateFilterListOptions): string;

/**
 * Writes the text after the separator of a cosmetic rule, in the dialect of the rule.
 */
export function generateCosmeticRuleBody(rule: DeepReadonly<AnyCosmeticRule>): string;

/**
 * Writes the body of a scriptlet rule, the counterpart of {@link parseScriptletCall}.
 */
export function generateScriptletCall(body: DeepReadonly<ScriptletInjectionRuleBody>, dialect: Dialect): string;

/**
 * Writes any of the three forms of a pattern.
 */
export function generateNetworkPattern(pattern: DeepReadonly<NetworkRule['pattern']>): string;

/**
 * Writes a selector list with its comments.
 */
export function generateCssSelectorList(list: DeepReadonly<CssSelectorList>): string;

/**
 * Writes a declaration list with its comments, without braces.
 */
export function generateCssDeclarationList(list: DeepReadonly<CssDeclarationList>): string;

/**
 * Writes the contents of a block, without braces.
 */
export function generateCssBlockContents(block: DeepReadonly<CssBlock>): string;

/**
 * Writes a stylesheet.
 */
export function generateCssStylesheet(stylesheet: DeepReadonly<CssStylesheet>): string;

// ---------------------------------------------------------------------------------------------------------------------
// Validating, also `./validator`
// ---------------------------------------------------------------------------------------------------------------------

/**
 * What a {@link RuleProblem} is about.
 */
export const RuleProblemKind: {
    readonly Syntax: 'Syntax';
    readonly Modifier: 'Modifier';
    readonly ModifierName: 'ModifierName';
    readonly ModifierValue: 'ModifierValue';
    readonly Combination: 'Combination';
    readonly Pattern: 'Pattern';
    readonly Domain: 'Domain';
    readonly ScriptletName: 'ScriptletName';
    readonly ScriptletParameters: 'ScriptletParameters';
    readonly PseudoClass: 'PseudoClass';
    readonly Css: 'Css';
};
export type RuleProblemKind = typeof RuleProblemKind[keyof typeof RuleProblemKind];

/**
 * Weight of a {@link RuleProblem}. `Warning`: the product accepts the rule, perhaps with less effect.
 */
export const RuleProblemSeverity: {
    readonly Error: 'error';
    readonly Warning: 'warning';
};
export type RuleProblemSeverity = typeof RuleProblemSeverity[keyof typeof RuleProblemSeverity];

/**
 * Codes of an {@link OtherRuleProblem}, and `MissingModifier` of a {@link CombinationProblem}.
 */
export const RuleProblemCode: {
    readonly SyntaxNotSupported: 'SyntaxNotSupported';
    /**
     * Kind `ScriptletName`: no product knows the name, or a blocking rule has none. An exception needs no name, for
     * example `#@#+js()`, `#@%#//scriptlet()` and `#@%#//scriptlet('')`.
     */
    readonly UnknownScriptlet: 'UnknownScriptlet';
    /**
     * Kind `ScriptletName`: only other products know the name.
     */
    readonly ScriptletNotSupported: 'ScriptletNotSupported';
    /**
     * Kind `ScriptletParameters`: a required parameter is omitted, or the last name of the `name, value` pairs of
     * uBlock Origin has no value. One problem per call, and `node` is the {@link ParameterList}.
     * `scriptletsCompatibilityTable` has the names of the parameters.
     */
    readonly MissingParameter: 'MissingParameter';
    /**
     * Kind `ScriptletParameters`: `node` is the first parameter that is too many.
     */
    readonly TooManyParameters: 'TooManyParameters';
    /**
     * Kind `ScriptletParameters`: `node` is a parameter with a value that the scriptlet does not take, or an unknown
     * name of a `name, value` pair, for example `unknown` in `##+js(json-edit, foo, unknown, value)`.
     */
    readonly InvalidParameterValue: 'InvalidParameterValue';
    readonly PseudoClassNotSupported: 'PseudoClassNotSupported';
    /**
     * Kind `ModifierName`: the name is not in lower case.
     */
    readonly ModifierNameCase: 'ModifierNameCase';
    /**
     * Kind `Pattern`: the rule has no modifiers, but the name of one follows a `$` in the pattern.
     */
    readonly PossibleModifier: 'PossibleModifier';
    /**
     * Kind `ModifierValue`: AdGuard apps drop the rule, because a `,` in the value is not escaped as `\,`.
     */
    readonly UnescapedComma: 'UnescapedComma';
    /**
     * Kind `ModifierValue`: the value has the right form, but the product does not allow it in this rule. Examples are
     * `$domain=/a/` with Manifest V3, and `$removeheader=request:x-id` together with `$header`.
     */
    readonly ForbiddenValue: 'ForbiddenValue';
    /**
     * Kind `Pattern`: the pattern does not fit a modifier of the rule, or the product. For example, `$network` needs an
     * IP address, and DNS filtering of the AdGuard apps drops a rule with a `$` in the pattern, also with `\$`.
     */
    readonly PatternNotAllowed: 'PatternNotAllowed';
    readonly WhitespaceInPattern: 'WhitespaceInPattern';
    readonly InvalidDomain: 'InvalidDomain';
    /**
     * Kind `PseudoClass`: the product does not apply the operator, for example `:matches-path()` after a scriptlet of
     * uBlock Origin.
     */
    readonly SuffixIgnored: 'SuffixIgnored';
    /**
     * Kind `Combination`: a modifier needs another one that the rule does not have, for example `$denyallow` needs
     * `$domain` in uBlock Origin. `node` is the modifier that is there.
     */
    readonly MissingModifier: 'MissingModifier';
    /**
     * Kind `PseudoClass`: the product supports the condition, but not before a `>`. AdGuard apps do not read
     * `$$div:contains(ad) > span`. The attribute `[max-length="5"]` is such a condition too.
     */
    readonly MisplacedCondition: 'MisplacedCondition';
    /**
     * Kind `PseudoClass`: the product does not accept the value of a condition of an HTML filtering rule. AdGuard apps
     * drop `$$div[max-length="x"]` and `$$div:contains()`, the browser extension drops only the latter.
     */
    readonly InvalidConditionValue: 'InvalidConditionValue';
    /**
     * Kind `Domain`: the product cannot separate the path from the regular expression, so it compares the whole
     * expression with the domain. A product that rejects such a domain gives `InvalidDomain`.
     */
    readonly PathNotSeparated: 'PathNotSeparated';
    /**
     * Kind `Pattern` or `ModifierValue`, where the `$` stands: AdGuard apps read this `$` as the start of the
     * modifiers. An escaped `\$` solves it.
     */
    readonly UnescapedDollarSign: 'UnescapedDollarSign';
    /**
     * Kind `Pattern`: AdGuard apps read the whole rule as one regular expression, because it starts and ends with `/`.
     */
    readonly ReadAsRegex: 'ReadAsRegex';
};
export type RuleProblemCode = typeof RuleProblemCode[keyof typeof RuleProblemCode];

/**
 * Common fields of the problems.
 */
export interface RuleProblemBase {
    readonly severity: RuleProblemSeverity;
    /**
     * Its range is that of the problem. For a {@link CssInvalid} it is the range of `error`. For a wrong value of a
     * modifier it is the whole value, also if only one item of a list is wrong.
     */
    readonly node: DeepReadonly<AnyNode>;
    /**
     * The second modifier of a {@link CombinationProblem}, `null` for `MissingModifier` and every other problem.
     */
    readonly related: DeepReadonly<AnyNode> | null;
}

/**
 * A problem of one modifier, with a verdict of {@link validateModifier}.
 */
export interface ModifierProblem extends RuleProblemBase {
    readonly kind: 'Modifier';
    readonly code: Exclude<ModifierCheck, 'Ok'>;
}

/**
 * A problem of the modifiers together.
 */
export interface CombinationProblem extends RuleProblemBase {
    readonly kind: 'Combination';
    readonly code: Exclude<CombinationCheck, 'Ok'> | 'MissingModifier';
}

/**
 * Damaged CSS.
 */
export interface CssProblem extends RuleProblemBase {
    readonly kind: 'Css';
    readonly code: SyntaxErrorCode;
}

/**
 * Every other problem.
 */
export interface OtherRuleProblem extends RuleProblemBase {
    readonly kind: Exclude<RuleProblemKind, 'Modifier' | 'Combination' | 'Css'>;
    readonly code: Exclude<RuleProblemCode, 'MissingModifier'>;
}

/**
 * One problem of a rule. `kind` selects the set of codes.
 */
export type RuleProblem = ModifierProblem | CombinationProblem | CssProblem | OtherRuleProblem;

/**
 * Checks one modifier and its value. `Ok` and `Deprecated` mean that the product supports it. The name is compared as
 * written. A product that is not concrete is a `TypeError`.
 *
 * @param modifier Modifier to check.
 * @param product One concrete product.
 * @param exception Whether the modifier stands in an exception rule.
 */
export function validateModifier(
    modifier: DeepReadonly<Modifier>,
    product: ProductCode,
    exception: boolean,
): ModifierCheck;

/**
 * English text for a verdict.
 */
export function getModifierCheckMessage(code: ModifierCheck): string;

/**
 * Checks a rule for one product. It returns all problems in text order, and the same frozen empty array for every rule
 * without problems. The rule is valid for the product when no problem is an error. A rule whose form the product does
 * not read gives one problem of kind `Syntax` and nothing else. `Deprecated` is a warning. `ModifierNameCase` is a
 * warning for the products of `ProductGroup.AdgOsAny` and an error for the others. A product that is not concrete is a
 * `TypeError`.
 */
export function validateRule(rule: DeepReadonly<AnyRule>, product: ProductCode): readonly RuleProblem[];

/**
 * Products that recognize the form of the rule as it is written, and read it as intended. This says nothing about
 * modifiers, names and parameters. The arrays are shared and frozen, and no compatibility table is loaded.
 */
export function getSupportedProducts(rule: DeepReadonly<AnyRule>): readonly ProductCode[];

// ---------------------------------------------------------------------------------------------------------------------
// Walking and copying, also `./walker`
// ---------------------------------------------------------------------------------------------------------------------

/**
 * What a visitor can return.
 */
export const WalkAction: {
    /**
     * Do not visit the children of this node.
     */
    readonly Skip: 'skip';
    /**
     * End the walk.
     */
    readonly Stop: 'stop';
};
export type WalkAction = typeof WalkAction[keyof typeof WalkAction];

/**
 * Called for every node, the root included.
 *
 * @param node The node.
 * @param parent Its parent, `null` for the root.
 * @param key Field of the parent that holds the node, `null` for the root.
 * @param index Index in that field, `null` when the field is not a list.
 * @param context The `context` of the options.
 */
export type NodeCallback<N, C, R> = (
    node: N,
    parent: N | null,
    key: string | null,
    index: number | null,
    context: C,
) => R;

/**
 * Function that {@link walk} calls.
 */
export type WalkVisitor<N, C = undefined> = NodeCallback<N, C, WalkAction | void>;

/**
 * Test for the `find` functions.
 */
export type WalkPredicate<N, C = undefined> = NodeCallback<N, C, boolean>;

/**
 * Options of {@link walk}. `context` is required unless its type is `undefined`.
 */
export type WalkOptions<N, C = undefined> = {
    /**
     * Called before the children.
     */
    enter?: WalkVisitor<N, C>;
    /**
     * Called after the children.
     */
    leave?: WalkVisitor<N, C>;
    /**
     * Visits siblings from last to first. Default `false`.
     */
    reverse?: boolean;
} & (undefined extends C ? { context?: C } : { context: C });

/**
 * Walks a tree in the order of {@link childKeys}. Nodes of a mutable tree can be changed by the visitor.
 */
export function walk<C = undefined>(root: AnyNode, options: WalkOptions<AnyNode, C>): void;
export function walk<C = undefined>(
    root: DeepReadonly<AnyNode>,
    options: WalkOptions<DeepReadonly<AnyNode>, C>,
): void;

/**
 * First node for which the test is true. A test that is a type guard selects the type of the result.
 */
export function find<N extends AnyNode>(root: AnyNode, test: (node: AnyNode) => node is N): N | undefined;
export function find<N extends DeepReadonly<AnyNode>>(
    root: DeepReadonly<AnyNode>,
    test: (node: DeepReadonly<AnyNode>) => node is N,
): N | undefined;
export function find(root: AnyNode, test: WalkPredicate<AnyNode>): AnyNode | undefined;
export function find(
    root: DeepReadonly<AnyNode>,
    test: WalkPredicate<DeepReadonly<AnyNode>>,
): DeepReadonly<AnyNode> | undefined;

/**
 * Last node for which the test is true, with the types of {@link find}.
 */
export function findLast<N extends AnyNode>(root: AnyNode, test: (node: AnyNode) => node is N): N | undefined;
export function findLast<N extends DeepReadonly<AnyNode>>(
    root: DeepReadonly<AnyNode>,
    test: (node: DeepReadonly<AnyNode>) => node is N,
): N | undefined;
export function findLast(root: AnyNode, test: WalkPredicate<AnyNode>): AnyNode | undefined;
export function findLast(
    root: DeepReadonly<AnyNode>,
    test: WalkPredicate<DeepReadonly<AnyNode>>,
): DeepReadonly<AnyNode> | undefined;

/**
 * All nodes for which the test is true, in walk order, with the types of {@link find}.
 */
export function findAll<N extends AnyNode>(root: AnyNode, test: (node: AnyNode) => node is N): N[];
export function findAll<N extends DeepReadonly<AnyNode>>(
    root: DeepReadonly<AnyNode>,
    test: (node: DeepReadonly<AnyNode>) => node is N,
): N[];
export function findAll(root: AnyNode, test: WalkPredicate<AnyNode>): AnyNode[];
export function findAll(
    root: DeepReadonly<AnyNode>,
    test: WalkPredicate<DeepReadonly<AnyNode>>,
): DeepReadonly<AnyNode>[];

/**
 * Fields that {@link walk} visits, in its order: `children` before `comments`.
 */
export const childKeys: { readonly [T in NodeType]: readonly string[] };

/**
 * Copies a node with everything below it, including locations and `raws`. The copy of a readonly node is mutable.
 */
export function cloneNode<T extends DeepReadonly<AnyNode>>(node: T): DeepMutable<T>;

/**
 * Copies a tree like {@link cloneNode}, with new strings that are not slices of the source text. A slice can keep a
 * whole filter list in memory. The input does not change.
 */
export function detachNode<T extends DeepReadonly<AnyNode>>(node: T): DeepMutable<T>;

// ---------------------------------------------------------------------------------------------------------------------
// Utilities, also `./utils`
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Value of a parameter as a scriptlet receives it. Adblock Plus quotes can start and end inside a parameter, and
 * `\uNNNN` takes exactly four digits there. For an attribute value of an AdGuard HTML filtering rule, a doubled quote
 * is one quote.
 *
 * @param parameter A parameter or an attribute selector with a value.
 * @param dialect Dialect of the rule, default `AdGuard`.
 */
export function unescapeParameter(
    parameter: DeepReadonly<Parameter> | DeepReadonly<CssAttributeSelector>,
    dialect?: Dialect,
): string;

/**
 * Markers in the declarations of a CSS injection rule.
 */
export interface CssInjectionMarkers {
    /**
     * `:remove()` or `{ remove: true; }`.
     */
    remove: boolean;
    /**
     * `{ debug: true; }` or `{ debug: global; }`.
     */
    debug: boolean;
    /**
     * `{ debug: global; }`.
     */
    globalDebug: boolean;
}

/**
 * Reads the markers from the body, with parsed and unparsed declarations.
 */
export function getCssInjectionMarkers(body: DeepReadonly<CssInjectionRuleBody>): CssInjectionMarkers;

/**
 * Range `[start, end)` of a regular expression in a modifier value.
 */
export type RegexValueRegion = readonly [start: number, end: number];

/**
 * Ranges of the regular expressions in the modifiers of a network rule.
 */
export function collectRegexValueRegions(rule: string, start?: number, end?: number): readonly RegexValueRegion[];

/**
 * Whether a modifier list can start after the `$` at `index`.
 */
export function isModifierListStart(rule: string, index: number, end?: number): boolean;

/**
 * Pseudo-classes that current browsers implement.
 */
export const NATIVE_CSS_PSEUDO_CLASSES: ReadonlySet<string>;

/**
 * Whether the selector contains a pseudo-class of {@link NATIVE_CSS_PSEUDO_CLASSES}.
 */
export function hasNativeCssPseudoClass(selector: string): boolean;

/**
 * Pseudo-classes of HTML filtering rules that search in the content of an element. Their argument is raw text, as for
 * all names of `isExtendedCssPseudoClass` in `./vocabulary`, but that function is `true` for more names. A minor
 * release may add names.
 */
export const SPECIAL_PSEUDO_CLASS_NAMES: readonly ('contains' | '-abp-contains' | 'has-text')[];

/**
 * Start of a pattern that matches a domain and its subdomains.
 */
export const ADBLOCK_URL_START: '||';

/**
 * Regular expression source for {@link ADBLOCK_URL_START}.
 */
export const ADBLOCK_URL_START_REGEX: string;

/**
 * Separator of a pattern.
 */
export const ADBLOCK_URL_SEPARATOR: '^';

/**
 * Regular expression source for {@link ADBLOCK_URL_SEPARATOR}.
 */
export const ADBLOCK_URL_SEPARATOR_REGEX: string;

/**
 * Functions for text in quotes. A quote is escaped if an odd number of backslashes stands before it.
 */
export class QuoteUtils {
    /**
     * Adds a backslash before every `char` that is not escaped.
     */
    static escapeUnescapedOccurrences(text: string, char: string): string;

    /**
     * Removes the backslash before every escaped `char`.
     */
    static unescapeSingleEscapedOccurrences(text: string, char: string): string;

    /**
     * Type of the quotes around the text, `none` if there are none. A single quote character is not a pair.
     */
    static getStringQuoteType(text: string): QuoteType;

    /**
     * Changes the quotes around the text. The escapes follow the new type: `"a'b"` becomes `'a\'b'`. With `none`, the
     * quotes of the old type are escaped in the result: `'a'b'` becomes `a\'b`.
     */
    static setStringQuoteType(text: string, quoteType: QuoteType): string;

    /**
     * Puts the text in quotes and escapes the quotes of this type in it. Quotes at its ends are text too: `'a'` becomes
     * `'\'a\''`. A text with an odd number of backslashes at its end cannot stand in quotes, because the last one
     * escapes the closing quote.
     */
    static quoteAndEscape(text: string, quoteType: QuoteType): string;

    /**
     * Removes the quotes around the text. Escapes stay.
     */
    static removeQuotes(text: string): string;

    /**
     * Removes the quotes around the text, and the backslash before escaped quotes of this type: `'a\'b'` is `a'b`.
     */
    static removeQuotesAndUnescape(text: string): string;

    /**
     * Joins the texts after {@link QuoteUtils.setStringQuoteType}.
     *
     * @param texts Texts with or without quotes.
     * @param quoteType Default `single`.
     * @param separator Default a comma and a space.
     */
    static quoteAndJoinStrings(texts: readonly string[], quoteType?: QuoteType, separator?: string): string;
}

/**
 * Parts of a regular expression literal.
 */
export interface RegexLiteralParts {
    /**
     * The text between the two `/`. It is not checked, so it can be invalid.
     */
    pattern: string;
    /**
     * The letters after the last `/`, `''` for none. They can be no flags of a regular expression, for example `bc` for
     * `/a/bc`. Do not pass them to `RegExp` without a check.
     */
    flags: string;
}

/**
 * Functions for regular expressions and patterns.
 */
export class RegExpUtils {
    /**
     * Whether the trimmed string is a regular expression without flags: `/…/`, where the last `/` is not escaped and
     * the text between them is not empty. The expression itself is not checked. The field `isRegexPattern` of a rule
     * follows this check.
     */
    static isRegexPattern(pattern: string): boolean;

    /**
     * Splits the argument of `:contains()` in an HTML filtering rule as AdGuard apps do. The argument starts with `/`.
     * All lowercase ASCII letters at its end are the flags, whether or not such a flag exists. The character before
     * them must be a `/`, which ends the pattern, also after a backslash or in a character class. So `///` has the
     * pattern `/`, and `/a\/` has the invalid pattern `a\`.
     *
     * @returns `null` for an argument without these parts or with an empty pattern. This includes `/ads`, see
     * {@link RegExpUtils.isCoreLibsRegexArgument}.
     */
    static parseCoreLibsRegexArgument(argument: string): RegexLiteralParts | null;

    /**
     * Whether AdGuard apps read the argument of `:contains()` as a regular expression, and not as text. This is also
     * `true` for a `/` with only lowercase ASCII letters after it, at least two, such as `/ads`. Such an argument has
     * no usable pattern.
     */
    static isCoreLibsRegexArgument(argument: string): boolean;

    /**
     * Whether the pattern has the form that {@link RegExpUtils.negateRegexPattern} writes.
     */
    static isNegatedRegexPattern(pattern: string): boolean;

    /**
     * Reverses {@link RegExpUtils.negateRegexPattern}. Any other pattern is only trimmed.
     */
    static removeNegationFromRegexPattern(pattern: string): string;

    /**
     * Writes a pattern that matches a text without line breaks if the given pattern matches no part of it. The `/` at
     * the ends are optional and stay. Flags are not supported.
     */
    static negateRegexPattern(pattern: string): string;

    /**
     * Adds a `/` at each end that has none.
     */
    static ensureSlashes(pattern: string): string;

    /**
     * Regular expression source for the pattern of a network rule, with the meaning of `||`, `|`, `^` and `*`. For a
     * pattern that is a regular expression, it is the text between the two `/`. The patterns `||`, `|`, `*` and `''`
     * give `.*`, which matches every address.
     */
    static patternToRegexp(pattern: string): string;

    /**
     * Escapes the text, so that a regular expression matches it literally.
     *
     * @param text Text to escape.
     * @param escapeQuotes Writes `'` as `\x27` and `"` as `\x22`, which `:has-text()` of uBlock Origin needs. Default
     * `false`.
     */
    static escapeRegexSpecials(text: string, escapeQuotes?: boolean): string;
}

/**
 * Functions for domains.
 */
export class DomainUtils {
    /**
     * Whether the text is a domain, a hostname or an IPv4 address. `*.example.com`, `example.*` and `*` are valid too.
     * Uppercase ASCII letters and IPv6 addresses are not.
     */
    static isValidDomainOrHostname(domain: string): boolean;
}

/**
 * Values of the variables of a logical expression. A name that is not there is `false`, even the name `true`.
 */
export type VariableTable = Readonly<Record<string, boolean>>;

/**
 * Functions for the condition of `!#if`.
 */
export class LogicalExpressionUtils {
    /**
     * All variables in source order. A name that occurs twice has two nodes.
     */
    static getVariables(node: DeepReadonly<AnyExpressionNode>): DeepReadonly<ExpressionVariableNode>[];

    /**
     * Value of the expression. `a && b` is `false` for the table `{ a: true, b: false }`.
     */
    static evaluate(node: DeepReadonly<AnyExpressionNode>, table: VariableTable): boolean;
}

/**
 * A place in a text, both numbers from 1.
 */
export interface Position {
    line: number;
    column: number;
}

/**
 * Converts offsets to lines and columns. LF, CRLF and a lone CR end a line.
 */
export class PositionProvider {
    constructor(source: string);

    /**
     * `null` for an offset outside the text.
     */
    convertOffsetToPosition(offset: number): Position | null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Compatibility data, also `./compatibility-tables`
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A product, or a group in the meaning "at least one product of the group".
 */
export type ProductQuery = ProductCode | ProductGroup;

/**
 * Common fields of the data of all tables. `null` means that there is no data.
 */
export interface CompatibilityData {
    readonly name: string;
    /**
     * Other names with the same meaning in this product.
     */
    readonly aliases: readonly string[] | null;
    readonly description: string | null;
    /**
     * Link to the documentation.
     */
    readonly docs: string | null;
    /**
     * First version that has it: of the product, or of the library for scriptlets and redirects of AdGuard.
     */
    readonly versionAdded: string | null;
    /**
     * First version that does not have it any more.
     */
    readonly versionRemoved: string | null;
    /**
     * The product still supports it, but filter lists should not use it any more.
     */
    readonly deprecated: boolean;
    /**
     * Reason, `null` unless `deprecated` is `true`.
     */
    readonly deprecationMessage: string | null;
    /**
     * The product supported it in an earlier version, and does not support it now.
     */
    readonly removed: boolean;
    /**
     * Reason for `removed`.
     */
    readonly removalMessage: string | null;
}

/**
 * Data of a modifier.
 */
export interface ModifierData extends CompatibilityData {
    /**
     * Modifiers that cannot stand in the same rule. `inverseConflicts` changes the meaning.
     */
    readonly conflicts: readonly string[] | null;
    /**
     * `true` when `conflicts` has the only modifiers that can stand in the same rule.
     */
    readonly inverseConflicts: boolean;
    /**
     * Whether it can have a value: `$domain=example.com`.
     */
    readonly assignable: boolean;
    /**
     * Whether it can have a `~`: `$~third-party`.
     */
    readonly negatable: boolean;
    /**
     * It cannot stand in an exception rule.
     */
    readonly blockOnly: boolean;
    /**
     * It can stand only in an exception rule.
     */
    readonly exceptionOnly: boolean;
    /**
     * The value of an `assignable` modifier can be absent: `||example.com^$removeparam`.
     */
    readonly valueOptional: boolean;
    /**
     * Only an exception rule can leave out the value: `@@||example.com^$csp`. Then `valueOptional` is `true` too.
     */
    readonly valueOptionalExceptionOnly: boolean;
    /**
     * Form of the value: the source of a regular expression, or the name of a check that the validator has, such as
     * `pipe_separated_domains`. `null` for a modifier that is not `assignable`.
     */
    readonly valueFormat: string | null;
    /**
     * Flags for the regular expression in `valueFormat`.
     */
    readonly valueFormatFlags: string | null;
}

/**
 * Data of a parameter of a scriptlet that takes any number of parameters.
 */
export interface VariadicParameterData {
    readonly name: string;
    readonly description: string | null;
    /**
     * Source of a regular expression for the value. `null` allows every value.
     */
    readonly pattern: string | null;
    /**
     * What the scriptlet uses when the parameter is absent.
     */
    readonly default: string | null;
    /**
     * The parameter is only for debugging.
     */
    readonly debug: boolean;
}

/**
 * Data of a scriptlet parameter at a fixed place.
 */
export interface ScriptletParameterData extends VariadicParameterData {
    /**
     * Whether the parameter must be there. An omitted one counts as absent, `''` with quotes does not.
     */
    readonly required: boolean;
}

/**
 * Rules for the parameters that can follow those of {@link ScriptletData.parameters}.
 */
export interface VariadicParametersData {
    /**
     * Rules for all parameters that `parameters` does not have. Without it, they can have any value.
     */
    readonly allParameters?: VariadicParameterData;
    /**
     * Rules for single parameters. The key is an index from `'0'`, which is the first of these parameters.
     */
    readonly parameters?: Readonly<Record<string, VariadicParameterData>>;
    /**
     * Smallest number of these parameters. Those of `ScriptletData.parameters` do not count.
     */
    readonly minCount: number;
    /**
     * Largest number of these parameters, `null` for no limit.
     */
    readonly maxCount: number | null;
}

/**
 * Data of a `name, value` pair that uBlock Origin scriptlets take after their parameters.
 */
export interface UboScriptletTokenData {
    readonly name: string;
    readonly description: string | null;
    /**
     * Source of a regular expression for the value. `null` allows every value.
     */
    readonly valueFormat: string | null;
    /**
     * How the scriptlet uses the value: as text, as a number, or only whether there is one.
     */
    readonly valueType: 'string' | 'integer' | 'boolean' | null;
    /**
     * What the scriptlet uses without the pair.
     */
    readonly default: string | null;
}

/**
 * Data of a scriptlet. An optional key is absent when the tables have no such data.
 */
export interface ScriptletData extends CompatibilityData {
    /**
     * Whether only trusted filter lists can use the scriptlet.
     */
    readonly isTrusted: boolean;
    /**
     * The scriptlet is only for debugging.
     */
    readonly debug: boolean;
    readonly parameters?: readonly ScriptletParameterData[];
    readonly uboTokens?: readonly UboScriptletTokenData[];
    readonly variadicParameters?: VariadicParametersData;
}

/**
 * Data of a redirect resource.
 */
export interface RedirectData extends CompatibilityData {
    /**
     * Whether the user has to click before the content loads, as for `click2load.html`.
     */
    readonly isBlocking: boolean;
    /**
     * Types of requests that it can replace, with the names of the `declarativeNetRequest` API. Empty without data.
     */
    readonly resourceTypes: readonly string[];
}

/**
 * Kind of the argument of a pseudo-class.
 */
export const ExtendedCssPseudoClassArgumentType: {
    /**
     * CSS property and a pattern for its value: `:matches-css(display: block)`.
     */
    readonly CssProperty: 'css_property';
    /**
     * CSS declarations: `:style(color: red; margin: 0)`.
     */
    readonly DeclarationList: 'declaration_list';
    /**
     * Media query: `:matches-media((min-width: 800px))`.
     */
    readonly MediaQuery: 'media_query';
    /**
     * Names with a comma between them: `:watch-attr(id, class)`.
     */
    readonly NameList: 'name_list';
    /**
     * Name and an optional value: `:matches-attr("data-ad"="true")`.
     */
    readonly NameValue: 'name_value';
    /**
     * Number: `:nth-ancestor(2)`.
     */
    readonly Number: 'number';
    /**
     * Number or selector list: `:upward(2)`, `:upward(.ad)`.
     */
    readonly NumberOrSelectorList: 'number_or_selector_list';
    /**
     * Selector list: `:has(.ad, .banner)`.
     */
    readonly SelectorList: 'selector_list';
    /**
     * Text or regular expression: `:contains(Sponsored)`, `:contains(/^ads?$/i)`.
     */
    readonly Text: 'text';
    /**
     * XPath expression: `:xpath(//div[@id="ad"])`.
     */
    readonly Xpath: 'xpath';
};
export type ExtendedCssPseudoClassArgumentType =
    typeof ExtendedCssPseudoClassArgumentType[keyof typeof ExtendedCssPseudoClassArgumentType];

/**
 * Whether a pseudo-class has parentheses.
 */
export const ExtendedCssPseudoClassParentheses: {
    /**
     * It must not have parentheses: `:empty-trimmed`.
     */
    readonly Forbidden: 'forbidden';
    /**
     * It can be written with or without them: `:others`, `:others()`.
     */
    readonly Optional: 'optional';
    /**
     * It needs them also without an argument: `:remove()`.
     */
    readonly Required: 'required';
};
export type ExtendedCssPseudoClassParentheses =
    typeof ExtendedCssPseudoClassParentheses[keyof typeof ExtendedCssPseudoClassParentheses];

/**
 * Data of a pseudo-class that a product handles itself, or of `:has()`, `:is()` and `:not()`.
 */
export interface ExtendedCssPseudoClassData extends CompatibilityData {
    /**
     * Browsers know the name too, and the product can leave it to them. It is not about the aliases.
     */
    readonly native: boolean;
    /**
     * The product has its own implementation. If not, the argument cannot have extended pseudo-classes.
     */
    readonly extended: boolean;
    /**
     * It does something with the elements instead of selecting them: `:remove()`.
     */
    readonly action: boolean;
    /**
     * It can stand only at the end of the selector. Only an action can follow it.
     */
    readonly endOnly: boolean;
    /**
     * The product accepts it in HTML filtering rules. It is not about the aliases.
     */
    readonly htmlFiltering: boolean;
    /**
     * `null` when it has no argument.
     */
    readonly argumentType: ExtendedCssPseudoClassArgumentType | null;
    /**
     * Source of a regular expression for the argument. `null` means that the format is not checked. `argumentType`
     * tells whether there can be an argument.
     */
    readonly argumentFormat: string | null;
    readonly parentheses: ExtendedCssPseudoClassParentheses;
}

/**
 * One table of compatibility data. A name can be any spelling, unless a method says otherwise.
 */
export interface CompatibilityTable<T extends CompatibilityData> {
    /**
     * Whether any product knows the name.
     */
    has(name: string): boolean;
    /**
     * Whether the product, or at least one product of the group, declares the name.
     */
    exists(name: string, query: ProductQuery): boolean;
    /**
     * Entry of one product that declares the name.
     */
    get(name: string, product: ProductCode): T | null;
    /**
     * First entry that declares the name.
     */
    query(name: string, query: ProductQuery): T | null;
    /**
     * All entries that declare the name.
     */
    queryAll(name: string, query: ProductQuery): readonly T[];
    /**
     * Entries of the query by name, aliases included.
     */
    getAll(query: ProductQuery): ReadonlyMap<string, readonly T[]>;
    /**
     * Entries of all products for the name.
     */
    getAllVariants(name: string): readonly T[];
    /**
     * Entry of the query for a name that may belong to another product.
     */
    translate(name: string, query: ProductQuery): T | null;
}

/**
 * Table of redirect resources.
 */
export interface RedirectsCompatibilityTable extends CompatibilityTable<RedirectData> {
    /**
     * Content type modifiers of the resource.
     */
    getResourceTypeModifiers(redirect: string | RedirectData, query: ProductQuery): ReadonlySet<string>;
}

/**
 * Modifiers by product.
 */
export const modifiersCompatibilityTable: CompatibilityTable<ModifierData>;

/**
 * Scriptlets by product.
 */
export const scriptletsCompatibilityTable: CompatibilityTable<ScriptletData>;

/**
 * Redirect resources by product. The names are those of `isResourceName` in `./vocabulary`.
 */
export const redirectsCompatibilityTable: RedirectsCompatibilityTable;

/**
 * Pseudo-classes by product, without the colon. The case of the name matters, except for products of AdGuard. It
 * always matters in `has()` and `getAllVariants()`, which have no product: `has('Contains')` is `false`. A name that
 * is not here can still be a pseudo-class of CSS: `:hover`.
 */
export const extendedCssPseudoClassesCompatibilityTable: CompatibilityTable<ExtendedCssPseudoClassData>;
