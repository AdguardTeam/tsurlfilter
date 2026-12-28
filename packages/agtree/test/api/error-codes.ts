/**
 * @file Codes of the planned syntax errors: which problems of today get which code, and inputs that have to give it.
 */

import type { LimitName, SyntaxErrorCode } from '../../contract';

/**
 * Function that parses an input. Today only test helpers exist for some of them.
 */
export enum Grammar {
    /**
     * A rule, with all dialects and all components.
     */
    Rule = 'Rule',

    /**
     * A rule, with the dialect of AdGuard only.
     */
    AdGuardRule = 'AdGuardRule',

    /**
     * A single modifier.
     */
    Modifier = 'Modifier',

    /**
     * A modifier list.
     */
    ModifierList = 'ModifierList',

    /**
     * The value of `$replace` or `$removeparam`, which `ValueReader` of 6.0.0 reads.
     */
    ModifierValue = 'ModifierValue',

    /**
     * The value of `$domain`.
     */
    DomainList = 'DomainList',

    /**
     * A selector list.
     */
    SelectorList = 'SelectorList',

    /**
     * A declaration list.
     */
    DeclarationList = 'DeclarationList',

    /**
     * A CSS rule.
     */
    CssRule = 'CssRule',

    /**
     * A CSS at-rule.
     */
    CssAtRule = 'CssAtRule',

    /**
     * The condition of `!#if`.
     */
    LogicalExpression = 'LogicalExpression',

    /**
     * The network rule parser of 6.0.0.
     */
    NetworkRuleOnly = 'NetworkRuleOnly',

    /**
     * The cosmetic rule parser of 6.0.0.
     */
    CosmeticRuleOnly = 'CosmeticRuleOnly',

    /**
     * The comment rule parser of 6.0.0.
     */
    CommentRuleOnly = 'CommentRuleOnly',
}

/**
 * An input and the function that parses it.
 */
type ErrorExample = readonly [grammar: Grammar, input: string];

/**
 * One code of the catalog.
 */
export interface ErrorCodeRow {
    /**
     * Messages of 5.x that get the code, with `…` for a changing part. One message can have several codes.
     */
    messages: readonly string[];

    /**
     * Inputs that have to give the code. Every message has at least one that gives it today.
     */
    examples: readonly [ErrorExample, ...ErrorExample[]];
}

/**
 * A message of 5.x about an input that becomes valid.
 */
interface ObsoleteMessage {
    /**
     * Message, with `…` for a changing part.
     */
    message: string;

    /**
     * Input that gives the message today.
     */
    example: ErrorExample;
}

/**
 * A message of 5.x about a limit. Only a parser of rules has the option `grow`. With `grow: false`, no other parser
 * gives the message.
 */
export type LimitMessage = {
    /**
     * Message, with `…` for a changing part.
     */
    message: string;

    /**
     * Limit that the `ParserLimitError` of 6.0.0 names.
     */
    limit: LimitName;
} & ({
    /**
     * Input that gives the message today.
     */
    example: ErrorExample;
    grow?: undefined;
} | {
    /**
     * Rule that gives the message today.
     */
    example: readonly [grammar: Grammar.Rule, input: string];
    grow: false;
});

/**
 * Codes by name.
 */
export const ERROR_CODES: Readonly<Record<SyntaxErrorCode, ErrorCodeRow>> = {
    UnexpectedText: {
        messages: [
            "Expected end of rule, but got '…'",
            'Unexpected content after the declaration block',
            'Unexpected text after the modifier name',
            'Unexpected text after the parameters of hint "…"',
            'Unexpected text after the parameters of the "…" directive',
        ],
        examples: [
            [Grammar.Modifier, 'script,image'],
            [Grammar.Rule, 'example.com##^responseheader(a) b'],
            [Grammar.Rule, 'example.com#$?#.a { color: red } b'],
            [Grammar.Rule, '||example.com^$script,third-party.x'],
            [Grammar.Rule, '!+ PLATFORM(windows)x'],
            [Grammar.Rule, '!#safari_cb_affinity(general) x'],
        ],
    },
    EmptyRule: {
        messages: [],
        examples: [
            [Grammar.NetworkRuleOnly, ''],
        ],
    },
    LineBreakInRule: {
        messages: [
            'A rule cannot contain a line break',
        ],
        examples: [
            [Grammar.Rule, '||a.example^\n||b.example^'],
        ],
    },
    DialectNotAccepted: {
        messages: [
            "Parsing uBO-specific rules is disabled, but the rule uses uBO HTML filtering syntax ('^')",
            'ABP-specific rules are disabled by the parseAbpSpecificRules option',
            'uBO scriptlet rules are disabled by parseUboSpecificRules option',
        ],
        examples: [
            [Grammar.AdGuardRule, 'example.com##+js(a)'],
            [Grammar.AdGuardRule, 'example.com##^script'],
            [Grammar.AdGuardRule, 'example.com#$#log a'],
        ],
    },
    MissingCosmeticSeparator: {
        messages: [],
        examples: [
            [Grammar.CosmeticRuleOnly, 'example.com'],
        ],
    },
    MissingCommentMarker: {
        messages: [],
        examples: [
            [Grammar.CommentRuleOnly, 'example.com'],
        ],
    },
    EmptyPattern: {
        messages: [
            'Network rule must have a pattern or modifiers',
        ],
        examples: [
            [Grammar.Rule, '@@'],
        ],
    },
    EmptyModifier: {
        messages: [
            'Empty modifiers are not allowed',
            'Modifier name cannot be empty',
            'AdGuard modifier list [$...] is empty',
        ],
        examples: [
            [Grammar.Rule, '||example.com^$'],
            [Grammar.Rule, '||example.com^$,script'],
            [Grammar.Rule, '||example.com^$=a'],
            [Grammar.Rule, '||example.com^$~'],
            [Grammar.Rule, '[$]example.com##.ad'],
            [Grammar.Modifier, ''],
            [Grammar.ModifierList, ''],
            [Grammar.ModifierList, 'a,,b'],
            [Grammar.ModifierList, 'a,'],
        ],
    },
    EmptyValue: {
        messages: [
            'Modifier value cannot be empty',
            "Empty parameter for '…' function",
            'Expected attribute selector value after operator',
            'Expected attribute selector value',
            ':…() needs a value',
            'Invalid uBO scriptlet call, :matches-path() needs a value',
        ],
        examples: [
            [Grammar.Rule, '||example.com^$domain='],
            [Grammar.Modifier, 'domain='],
            [Grammar.Rule, 'example.com##^responseheader()'],
            [Grammar.Rule, 'example.com##.a:matches-path()'],
            [Grammar.Rule, 'example.com##+js(a):matches-path()'],
            [Grammar.SelectorList, '[a=]'],
            [Grammar.SelectorList, '[a=/**/]'],
        ],
    },
    MissingDelimiter: {
        messages: [],
        examples: [
            [Grammar.ModifierValue, '/a/b'],
        ],
    },
    UnterminatedRegex: {
        messages: [
            'Unclosed regexp literal, no closing delimiter found',
        ],
        examples: [
            [Grammar.DomainList, '/a'],
            [Grammar.DomainList, '/a|b'],
        ],
    },
    InvalidFlags: {
        messages: [],
        examples: [
            [Grammar.ModifierValue, '/a/b/1'],
        ],
    },
    EmptyListItem: {
        messages: [
            'Empty value specified in the list',
            'Value list cannot start with a separator',
            'Value list cannot end with a separator',
            'CSS injection selector list is empty',
            'Empty selector list in CSS rule',
            'Empty selector',
            'Empty selector in selector list',
            'Empty selector after comma in selector list',
        ],
        examples: [
            [Grammar.DomainList, '|a'],
            [Grammar.DomainList, 'a|'],
            [Grammar.DomainList, 'a||b'],
            [Grammar.Rule, 'a.com,,b.com##.ad'],
            [Grammar.Rule, 'a.com,##.ad'],
            [Grammar.Rule, 'example.com#$?#{ color: red }'],
            [Grammar.SelectorList, ''],
            [Grammar.SelectorList, 'a,,b'],
            [Grammar.SelectorList, ',a'],
            [Grammar.SelectorList, 'a,'],
            [Grammar.CssRule, '{ a: b }'],
        ],
    },
    InvalidNegation: {
        messages: [
            'Exception marker cannot be followed by another exception marker',
            'Exception marker cannot be followed by a separator',
            'Exception marker cannot be followed by whitespace',
            'Exception marker must be followed by a value',
        ],
        examples: [
            [Grammar.DomainList, '~~a'],
            [Grammar.DomainList, '~|a'],
            [Grammar.DomainList, '~ a'],
            [Grammar.DomainList, 'a|~'],
            [Grammar.Rule, '~##.ad'],
            [Grammar.Rule, 'example.com~##.ad'],
        ],
    },
    InvalidDomain: {
        messages: [
            'White space is not allowed in the domain list',
        ],
        examples: [
            [Grammar.Rule, 'example.org ##.ad'],
            [Grammar.Rule, 'example.com, example.org##.ad'],
        ],
    },
    EmptyBody: {
        messages: [
            '… has empty body',
            'Empty uBO HTML filtering rule body after ^',
            'Media query list is empty',
            'CSS injection declaration list is empty',
        ],
        examples: [
            [Grammar.Rule, 'example.com##'],
            [Grammar.Rule, 'example.com#$?#'],
            [Grammar.Rule, 'example.com##^'],
            [Grammar.Rule, 'example.com#$?#@media { .a { color: red } }'],
            [Grammar.Rule, 'example.com#$?#.a { }'],
        ],
    },
    MissingBlock: {
        messages: [
            'Missing opening brace in CSS injection body',
            'Missing opening brace after @media prelude',
            'Expected closing "}" in CSS rule',
        ],
        examples: [
            [Grammar.Rule, 'example.com#$?#.a'],
            [Grammar.Rule, 'example.com#$?#@media (min-width: 1px)'],
            [Grammar.CssRule, 'a'],
        ],
    },
    UnexpectedEnd: {
        messages: [
            'Unclosed AdGuard modifier list: missing ]',
            'AdGuard modifier list must be followed by a cosmetic rule',
            'Missing closing brace for @media block',
            'Missing closing brace in CSS injection body',
            'Expected closing "}" in CSS rule',
            'Unclosed block in CSS at-rule — expected "}"',
            'Unclosed bracket in declaration value',
            'Missing ] in attribute selector',
            'Expected attribute name',
            'Unterminated string in attribute selector value',
            'Missing closing parenthesis for hint "…"',
            'Missing closing parenthesis for the "…" directive',
            'Missing ) in pseudo-class functional argument',
            "Expected '<)-token>', but got 'end of input'",
        ],
        examples: [
            [Grammar.Rule, '[$path=/a'],
            [Grammar.Rule, '[$path=/a##.ad'],
            [Grammar.Rule, 'example.com#$?#.a { color: red'],
            [Grammar.Rule, 'example.com#$?#@media (min-width: 1px) { .a { color: red }'],
            [Grammar.CssRule, 'a {'],
            [Grammar.CssAtRule, '@media a {'],
            [Grammar.DeclarationList, 'a: ('],
            [Grammar.SelectorList, '['],
            [Grammar.SelectorList, '[a'],
            [Grammar.SelectorList, '[a="b"'],
            [Grammar.SelectorList, 'a:is(b'],
            [Grammar.Rule, 'example.com$$div[a="b'],
            [Grammar.Rule, 'example.com##^responseheader(a'],
            [Grammar.Rule, '!+ PLATFORM(windows'],
            [Grammar.Rule, '!#safari_cb_affinity(general'],
        ],
    },
    UnbalancedBracket: {
        messages: [
            'Unmatched closing bracket in declaration value',
            'Expected opening "{" in CSS rule',
            "Unexpected token in selector: '…'",
        ],
        examples: [
            [Grammar.DeclarationList, 'a: )'],
            [Grammar.SelectorList, 'a)'],
            [Grammar.CssRule, 'a }'],
        ],
    },
    UnexpectedToken: {
        messages: [
            "Unexpected token in selector: '…'",
            'Type selector is already set for the compound selector',
            'Type selector must be first in the compound selector',
            'Invalid class selector: expected identifier after .',
            'Invalid attribute selector operator',
            "Invalid attribute selector flag '…': expected i, I, s, or S",
            'Expected ] or case flag after attribute value',
            'Expected attribute selector value',
            'Expected "@" at the start of CSS at-rule',
            'White space is not allowed next to a separator of the modifier list',
            'Invalid hint name: "…"',
            'Parameters of the "…" directive must be in parentheses',
            "A nested '@media' is not supported",
            "Unsupported at-rule '…', only '@media' is supported",
        ],
        examples: [
            [Grammar.ModifierValue, '"/a/b/"'],
            [Grammar.ModifierValue, 'json:$.a'],
            [Grammar.ModifierValue, 'jsonl:$.a'],
            [Grammar.ModifierValue, "'a'"],
            [Grammar.SelectorList, 'a{'],
            [Grammar.SelectorList, '*a'],
            [Grammar.SelectorList, '.a*b'],
            [Grammar.SelectorList, '.1'],
            [Grammar.SelectorList, '[a!b]'],
            [Grammar.SelectorList, '[a="b" x]'],
            [Grammar.SelectorList, '[a="b" *]'],
            [Grammar.SelectorList, '[a=!]'],
            [Grammar.SelectorList, '[a=.b]'],
            [Grammar.SelectorList, '[a=*]'],
            [Grammar.SelectorList, '[a=1]'],
            [Grammar.CssAtRule, 'a'],
            [Grammar.Rule, '||example.com^$script, image'],
            [Grammar.Rule, '!+ platform(windows)'],
            [Grammar.Rule, '!#safari_cb_affinity general'],
            [Grammar.Rule, 'example.com#$#@media print { @media screen { .a { color: red } } }'],
            [Grammar.Rule, 'example.com#$#@font-face { a: b }'],
        ],
    },
    MissingName: {
        messages: [
            'Empty class selector: expected identifier after .',
            'Invalid class selector: expected identifier after .',
            'Invalid ID selector: expected identifier after #',
            'Empty pseudo-class: expected name after :',
            'Empty pseudo-class: expected identifier after :',
            'Expected attribute name identifier',
            'Expected a CSS property name',
            'Expected at-rule name after "@"',
            'Empty hint name',
            'Empty hint list',
        ],
        examples: [
            [Grammar.Rule, '!+'],
            [Grammar.Rule, '!+ (windows)'],
            [Grammar.SelectorList, '.'],
            [Grammar.SelectorList, '. a'],
            [Grammar.SelectorList, '#'],
            [Grammar.SelectorList, 'a:'],
            [Grammar.SelectorList, 'a: b'],
            [Grammar.SelectorList, '[=a]'],
            [Grammar.DeclarationList, ': a'],
            [Grammar.CssAtRule, '@'],
            [Grammar.CssAtRule, '@ {'],
        ],
    },
    MissingColon: {
        messages: [
            'Expected ":" after property name',
        ],
        examples: [
            [Grammar.DeclarationList, 'a'],
            [Grammar.DeclarationList, 'a: b; c'],
        ],
    },
    BadString: {
        messages: [],
        examples: [
            [Grammar.DeclarationList, 'a: "b\nc"'],
        ],
    },
    BadUrl: {
        messages: [],
        examples: [
            [Grammar.DeclarationList, 'a: url(b c)'],
        ],
    },
    DanglingCombinator: {
        messages: [
            'Trailing combinator before comma in selector list',
            'Combinator at the start of a selector',
            'Consecutive combinators in selector',
            'Trailing combinator at the end of selector',
        ],
        examples: [
            [Grammar.SelectorList, 'a >'],
            [Grammar.SelectorList, 'a >, b'],
            [Grammar.SelectorList, 'a, > b'],
            [Grammar.SelectorList, 'a > > b'],
        ],
    },
    UrlToken: {
        messages: [
            "Unexpected token in selector: '…'",
        ],
        examples: [
            [Grammar.SelectorList, '.a url(b)'],
        ],
    },
    InvalidRemoveValue: {
        messages: [
            "Invalid 'remove' property value: the 'remove' property only accepts the value 'true'",
            "Invalid 'remove' property value '…': the 'remove' property only accepts the value 'true'",
            ':remove() does not accept an argument',
        ],
        examples: [
            [Grammar.Rule, 'example.com#$#.a { remove: 1; }'],
            [Grammar.Rule, 'example.com#$#.a { remove: false; }'],
            [Grammar.Rule, 'example.com##.a:remove(1)'],
        ],
    },
    MisplacedModifier: {
        messages: [
            ':style() and :remove() can only be used at the end of the selector',
            'Negated :matches-path() cannot be followed by other tokens inside :not()',
            'Negated :…() cannot be preceded by other tokens inside :not()',
            ':…() can only be nested inside :not()',
            ':…() can only be nested inside :not(), found :…()',
            'Expected colon before :not() wrapping :…()',
            ':…() cannot be nested inside another uBO modifier',
            ':…() cannot be nested inside a pseudo-class',
            'Invalid uBO scriptlet call, only a :matches-path() can stand after it',
        ],
        examples: [
            [Grammar.Rule, 'example.com##.a:style(color: red) .b'],
            [Grammar.Rule, 'example.com##:not(:matches-path(/a) .b)'],
            [Grammar.Rule, 'example.com##:not(.b:matches-path(/a))'],
            [Grammar.Rule, 'example.com##:has(:matches-path(/a))'],
            [Grammar.Rule, 'example.com##.a (:matches-path(/a))'],
            [Grammar.Rule, 'example.com##.a not(:matches-path(/a))'],
            [Grammar.Rule, 'example.com##.a:has(:style(color: red))'],
            [Grammar.Rule, 'example.com##/*)*/.a:style(:not(:matches-path(/a)))'],
            [Grammar.Rule, 'example.com##+js(a):matches-path(/a):style(color: red)'],
        ],
    },
    DuplicateModifier: {
        messages: [
            'Duplicate uBO modifier: :…()',
        ],
        examples: [
            [Grammar.Rule, 'example.com##.a:matches-path(/a):matches-path(/b)'],
        ],
    },
    EmptyScriptletCall: {
        messages: [
            'Invalid … scriptlet call, no scriptlet name specified',
            'Empty ABP snippet call',
        ],
        examples: [
            [Grammar.Rule, 'example.com##+js(, a)'],
            [Grammar.Rule, 'example.com#%#//scriptlet()'],
            [Grammar.Rule, 'example.com#$#;'],
        ],
    },
    InvalidScriptletCall: {
        messages: [
            "Invalid … scriptlet call, no opening parentheses '…' found",
            "Invalid … scriptlet call, no closing parentheses '…' found",
            'Invalid … scriptlet call, whitespace is not allowed after the scriptlet call mask',
            'Invalid ADG scriptlet call, unclosed parameter',
            "Invalid ADG scriptlet call, expected comma, got '…'",
        ],
        examples: [
            [Grammar.Rule, 'example.com#%#//scriptlet'],
            [Grammar.Rule, "example.com#%#//scriptlet ('a')"],
            [Grammar.Rule, "example.com#%#//scriptlet('a'"],
            [Grammar.Rule, "example.com#%#//scriptlet('a' 'b')"],
            [Grammar.Rule, "example.com#%#//scriptlet('a, b)"],
            [Grammar.Rule, 'example.com##+js(a'],
            [Grammar.Rule, 'example.com##+js'],
            [Grammar.Rule, 'example.com##+js (a)'],
        ],
    },
    InconsistentQuotes: {
        messages: [
            'Invalid ADG scriptlet call, inconsistent quotes',
            "Invalid ADG scriptlet call, expected quote, got '…'",
        ],
        examples: [
            [Grammar.Rule, 'example.com#%#//scriptlet(\'a\', "b")'],
            [Grammar.Rule, 'example.com#%#//scriptlet(a)'],
        ],
    },
    InvalidAgentList: {
        messages: [
            'Agent name cannot be empty',
            'Empty agent list',
            'Duplicated versions are not allowed',
        ],
        examples: [
            [Grammar.Rule, '[]'],
            [Grammar.Rule, '[AdGuard; ; ABP]'],
            [Grammar.Rule, '[Adblock Plus 2.0 3.0]'],
        ],
    },
    MissingDirectiveParameters: {
        messages: [
            'Directive "…" requires parameters',
            'Empty logical expression: no root node in buffer',
        ],
        examples: [
            [Grammar.Rule, '!#if'],
            [Grammar.Rule, '!#include'],
            [Grammar.LogicalExpression, ''],
        ],
    },
    InvalidPreprocessorExpression: {
        messages: [
            'Unexpected token in logical expression',
            'Unexpected end of logical expression',
            'Missing closing parenthesis in logical expression',
        ],
        examples: [
            [Grammar.Rule, '!#if 1'],
            [Grammar.LogicalExpression, 'a b'],
            [Grammar.LogicalExpression, 'a &&'],
            [Grammar.LogicalExpression, '(a'],
        ],
    },
};

/**
 * Messages of 5.x that become a `ParserLimitError`.
 *
 * The depth of an expression has a limit of its own, fixed at 256. Agents, hints, selectors, and the parameters of
 * hints and directives have none, so they grow up to `maxTokens`.
 */
export const LIMIT_MESSAGES: readonly LimitMessage[] = [
    // For a rule of a list, it starts with `Rule at offset …:`
    {
        message: 'Parser tokens buffer would exceed hard cap (requested …, max …)',
        limit: 'maxTokens',
        example: [Grammar.Rule, 'a,'.repeat(140_000)],
    },
    {
        message: 'Parser modifiers buffer would exceed hard cap (requested …, max …)',
        limit: 'maxModifiers',
        example: [Grammar.Rule, `||example.com^$${'a,'.repeat(70_000)}a`],
    },
    {
        message: 'Too many modifiers in AdGuard modifier list',
        limit: 'maxModifiers',
        example: [Grammar.Rule, `[$${'path,'.repeat(200)}path]##.ad`],
        grow: false,
    },
    {
        message: 'Parser domains buffer would exceed hard cap (requested …, max …)',
        limit: 'maxDomains',
        example: [Grammar.Rule, `${'a,'.repeat(70_000)}a##.ad`],
    },
    {
        message: 'Parser scriptletBody buffer would exceed hard cap (requested …, max …)',
        limit: 'maxScriptletArguments',
        example: [Grammar.Rule, `##+js(a${',a'.repeat(70_000)})`],
    },
    {
        message: '… exceeds the token capacity of … tokens',
        limit: 'maxTokens',
        example: [Grammar.Rule, 'a,'.repeat(1_000)],
        grow: false,
    },
    {
        message: 'Parser data buffer overflow: … too large for current capacity',
        limit: 'maxTokens',
        example: [Grammar.CssRule, `a { ${'b: c; '.repeat(20_000)}}`],
    },
    {
        message: 'Selector list exceeds maximum complex selector capacity',
        limit: 'maxTokens',
        example: [Grammar.SelectorList, `${'a,'.repeat(5_000)}a`],
    },
    {
        message: 'Selector list exceeds maximum child record capacity',
        limit: 'maxTokens',
        example: [Grammar.SelectorList, '.a'.repeat(10_000)],
    },
    {
        message: 'Agent list exceeds the maximum of … agents',
        limit: 'maxTokens',
        example: [Grammar.Rule, `[${'a;'.repeat(1_000)}a]`],
    },
    {
        message: 'Hint list exceeds the maximum of … hints',
        limit: 'maxTokens',
        example: [Grammar.Rule, `!+${' A'.repeat(1_000)}`],
    },
    {
        message: 'Parameter list exceeds the maximum of … parameters',
        limit: 'maxTokens',
        example: [Grammar.Rule, `!+ PLATFORM(${'a,'.repeat(100)}a)`],
    },
    {
        message: 'Logical expression exceeds the maximum number of nodes (…)',
        limit: 'maxTokens',
        example: [Grammar.Rule, `!#if ${'(a || a) && '.repeat(20)}a`],
    },
    {
        message: 'Logical expression is nested deeper than … levels',
        limit: 'maxDepth',
        example: [Grammar.Rule, `!#if ${'('.repeat(300)}a${')'.repeat(300)}`],
    },
];

/**
 * Messages of 5.x that disappear, because the input becomes valid.
 */
export const OBSOLETE_MESSAGES: readonly ObsoleteMessage[] = [
    {
        // Without its dialect, an operator of uBlock Origin belongs to the selector
        message: 'Parsing uBO-specific rules is disabled, but the rule uses uBO modifier syntax',
        example: [Grammar.AdGuardRule, 'example.com##.a:style(color: red)'],
    },
    {
        message: 'Cannot mix AdGuard modifier list [$...] with uBO pseudo-class modifiers',
        example: [Grammar.Rule, '[$path=/a]##.a:style(color: red)'],
    },
    {
        message: 'Pseudo-element selectors (::) are not supported',
        example: [Grammar.SelectorList, '.a::before'],
    },
    {
        message: 'Unexpected text after the name of the "…" directive',
        example: [Grammar.Rule, '!#endifx'],
    },
];

/**
 * Other messages of 5.x that disappear.
 */
export const REMOVED_MESSAGES: readonly string[] = [
    // `parse()` never gives it, because another check comes first. Only `parseFromCurrentCtx()` gives the one about
    // ABP snippets, if `parseStructural()` had other options
    'Unknown preprocessor directive',
    'ABP snippet rules are disabled by parseAbpSpecificRules option',
    'CSS injection body is empty',
    'Expected type selector name',
    'Expected ^ at the start of uBO HTML filtering rule body',
    'ScriptletBodyParser.parse: no scriptlet flavor flag set on ctx.data[CR_FLAGS_OFFSET]',
    "Invalid … scriptlet call, no scriptlet call mask '…' found",

    // Only a conversion throws it, for `[-ext-…]` and `[-abp-…]`. In 6.0.0, it gives a diagnostic instead
    'Expected "=" in extended CSS attribute selector',
    'Expected ident or string as attribute value',
    'Expected "]" to close attribute selector',
];
