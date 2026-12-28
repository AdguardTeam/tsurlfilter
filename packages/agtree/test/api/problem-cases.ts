/**
 * @file What the problems of a rule in the validator of 5.x become in 6.0.0, with examples.
 */

import type { RuleProblem } from '../../contract';
import { LIST_PARSE_ERROR_PREFIX } from '../../src/shared/constants';
import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';
import { ValidationPlatform, ValidationVerdict } from '../cases/_schema';

const {
    AbpExtChrome,
    AdgCbSafari,
    AdgDnsApps,
    AdgExtChrome,
    AdgExtChromeMv3,
    AdgExtFirefox,
    AdgOsWindows,
    UboExtChrome,
} = ValidationPlatform;

/**
 * A single product. The groups in `ValidationPlatform`, such as `AdgAny`, are no products.
 */
type Product = Exclude<ValidationPlatform, `${string}Any`>;

/**
 * Messages of the list parser that the validator passes on. `NO_WHITESPACE` is only for the domains of cosmetic rules.
 */
const { NO_WHITESPACE, ...LIST_MESSAGES } = LIST_PARSE_ERROR_PREFIX;

/**
 * Messages of the validator of 5.x by name. `%s` stands for a product, and a name or a value can follow the text.
 */
export const MESSAGES = {
    ...VALIDATION_ERROR_PREFIX,
    ...RULE_VALIDATION_MESSAGE,
    ...LIST_MESSAGES,
    // Parts of the compatibility data: the first one of `$empty` and `$mp4`, the second one of `$webrtc`
    DEPRECATED: 'the support shall be removed in the future',
    DEPRECATED_NO_EFFECT: 'but it has no effect',
} as const;

/**
 * Name of a message.
 */
type MessageName = keyof typeof MESSAGES;

/**
 * Pairs of kind and code that a type of problem allows.
 */
type NameOf<T extends RuleProblem> = T extends RuleProblem ? { kind: T['kind']; code: T['code'] } : never;

/**
 * Kind and code of a problem in 6.0.0.
 */
export type ProblemName = NameOf<RuleProblem>;

/**
 * Kind and code of a problem as text, for example `Modifier Unknown`. The cases below use it. So they do not depend on
 * the names in {@link PROBLEM_NAMES}, and the test compares both.
 */
type ProblemText<T extends RuleProblem = RuleProblem> = T extends RuleProblem ? `${T['kind']} ${T['code']}` : never;

/**
 * Reads the kind and the code of a problem.
 *
 * @param text Kind and code.
 *
 * @returns Both parts.
 */
function parseProblemName(text: ProblemText): ProblemName {
    const [kind, code] = text.split(' ');
    return { kind, code } as ProblemName;
}

/**
 * A rule with exactly one problem that the validator of 5.x does not report.
 */
export type NewProblemCase = ProblemName & {
    /**
     * Text of the rule.
     */
    rule: string;

    /**
     * Product with the same name in `ProductCode`.
     */
    product: Product;

    /**
     * Value of `RuleProblemSeverity`.
     */
    severity: ValidationVerdict;
};

/**
 * A rule with exactly one problem.
 */
export type ProblemCase = NewProblemCase & {
    /**
     * Message of 5.x, without the names and values in it.
     */
    message: string;
};

/**
 * Messages of `scriptletsCompatibilityTable.validate()` in 5.x about a call. Two more messages stand for a broken
 * compatibility table, which is no problem of the rule: `SCRIPTLET_INVALID_PARAMETER_PATTERN` and
 * `SCRIPTLET_INVALID_TOKEN_VALUE_FORMAT`.
 */
export enum ScriptletMessage {
    InvalidParameter = 'SCRIPTLET_INVALID_PARAMETER',
    InvalidTokenPair = 'SCRIPTLET_INVALID_TOKEN_PAIR',
    InvalidTokenValue = 'SCRIPTLET_INVALID_TOKEN_VALUE',
    MissingRequiredParameters = 'SCRIPTLET_MISSING_REQUIRED_PARAMETERS',
    NameMissing = 'SCRIPTLET_NAME_MISSING',
    NotFound = 'SCRIPTLET_NOT_FOUND',
    NotSupported = 'SCRIPTLET_NOT_SUPPORTED',
    TooFewParameters = 'SCRIPTLET_TOO_FEW_PARAMETERS',
    TooManyParameters = 'SCRIPTLET_TOO_MANY_PARAMETERS',
    UnknownToken = 'SCRIPTLET_UNKNOWN_TOKEN',
}

/**
 * A scriptlet call with exactly one problem.
 */
export type ScriptletProblemCase = ProblemName & {
    /**
     * Rule with the call.
     */
    rule: string;

    /**
     * Product, `null` for all products together. That is possible only in 5.x.
     */
    product: Product | null;

    /**
     * Message of 5.x.
     */
    message: ScriptletMessage;
};

/**
 * An HTML filtering rule with a condition, and a product.
 */
type ConditionCase = readonly [rule: string, product: Product];

/**
 * All names that the problems with one message get.
 */
type ProblemNames = readonly [ProblemName, ...ProblemName[]];

const INVALID_VALUE: ProblemName = { kind: 'Modifier', code: 'InvalidValue' };
const UNKNOWN_SCRIPTLET: ProblemName = { kind: 'ScriptletName', code: 'UnknownScriptlet' };
const UNSUPPORTED_SCRIPTLET: ProblemName = { kind: 'ScriptletName', code: 'ScriptletNotSupported' };

/**
 * What every problem of a rule in 5.x becomes. Where a message has two names, 6.0.0 distinguishes the reasons.
 *
 * A value that is wrong for the modifier alone is `InvalidValue`. `ForbiddenValue` depends on the rest of the rule, or
 * on the version of the browser, so `validateModifier()` cannot give it.
 */
export const PROBLEM_NAMES: Readonly<Record<MessageName, ProblemNames>> = {
    BLOCK_ONLY: [{ kind: 'Modifier', code: 'BlockOnly' }],
    CONFLICTS_WITH: [{ kind: 'Combination', code: 'Conflict' }, { kind: 'Combination', code: 'OnlyWith' }],
    CONTENT_BEFORE_CHILD: [{ kind: 'PseudoClass', code: 'MisplacedCondition' }],
    COSMETIC_RULE_FOR_DNS: [{ kind: 'Syntax', code: 'SyntaxNotSupported' }],
    DENYALLOW_PATTERN: [{ kind: 'Pattern', code: 'PatternNotAllowed' }],
    DENYALLOW_WITHOUT_DOMAIN: [{ kind: 'Combination', code: 'MissingModifier' }],
    DEPRECATED: [{ kind: 'Modifier', code: 'Deprecated' }],
    DEPRECATED_NO_EFFECT: [{ kind: 'Modifier', code: 'Deprecated' }],
    DNS_LIST_CHARACTERS: [{ kind: 'ModifierValue', code: 'ForbiddenValue' }],
    DOLLAR_SIGN: [{ kind: 'ModifierValue', code: 'UnescapedDollarSign' }],
    DOLLAR_SIGN_IN_DNS_PATTERN: [{ kind: 'Pattern', code: 'PatternNotAllowed' }],
    DOLLAR_SIGN_IN_PATTERN: [{ kind: 'Pattern', code: 'UnescapedDollarSign' }],
    EMPTY_ITEM: [INVALID_VALUE],
    EXCEPTION_ONLY: [{ kind: 'Modifier', code: 'ExceptionOnly' }],
    FORBIDDEN_CSP_DIRECTIVE: [INVALID_VALUE],
    HEADER_WITH_REQUEST_HEADER: [{ kind: 'ModifierValue', code: 'ForbiddenValue' }],
    INVALID_CSP_DIRECTIVES: [INVALID_VALUE],
    INVALID_DNS_RECORD: [INVALID_VALUE],
    INVALID_DNS_RECORD_TYPE: [INVALID_VALUE],
    INVALID_DNS_RESPONSE_CODE: [INVALID_VALUE],
    INVALID_DNS_REWRITE_PARTS: [INVALID_VALUE],
    INVALID_DOMAIN: [{ kind: 'Domain', code: 'InvalidDomain' }],
    INVALID_LIST_VALUES: [INVALID_VALUE],
    INVALID_NETWORK_PATTERN: [{ kind: 'Pattern', code: 'PatternNotAllowed' }],
    INVALID_NOOP: [{ kind: 'Modifier', code: 'Unknown' }],
    INVALID_PERMISSION_DIRECTIVE: [INVALID_VALUE],
    INVALID_PERMISSION_ORIGINS: [INVALID_VALUE],
    INVALID_PERMISSION_ORIGIN_QUOTES: [INVALID_VALUE],
    INVALID_REFERRER_POLICY_DIRECTIVE: [INVALID_VALUE],
    INVALID_REMOVEPARAM_REGEXP: [INVALID_VALUE],
    MANIFEST_V3_VALUES: [{ kind: 'ModifierValue', code: 'ForbiddenValue' }],
    MATCH_CASE_WITHOUT_REGEXP: [{ kind: 'Pattern', code: 'PatternNotAllowed' }],
    MIXED_NEGATIONS: [INVALID_VALUE],
    MODIFIER_IN_PATTERN: [{ kind: 'Pattern', code: 'PossibleModifier' }],
    NAME_CASE_SENSITIVE: [{ kind: 'ModifierName', code: 'ModifierNameCase' }],
    NAME_NOT_LOWER_CASE: [{ kind: 'ModifierName', code: 'ModifierNameCase' }],
    NOT_EXISTENT: [{ kind: 'Modifier', code: 'Unknown' }],
    NOT_NEGATABLE_MODIFIER: [{ kind: 'Modifier', code: 'NotNegatable' }],
    NOT_NEGATABLE_VALUE: [INVALID_VALUE],
    NOT_SUPPORTED: [{ kind: 'Modifier', code: 'NotSupported' }],
    NO_CSP_DIRECTIVE_QUOTE: [INVALID_VALUE],
    NO_CSP_VALUE: [INVALID_VALUE],
    NO_ITEM_AFTER_NEGATION: [INVALID_VALUE],
    NO_MULTIPLE_NEGATION: [INVALID_VALUE],
    NO_SEPARATOR_AFTER_NEGATION: [INVALID_VALUE],
    NO_SEPARATOR_AT_THE_BEGINNING: [INVALID_VALUE],
    NO_SEPARATOR_AT_THE_END: [INVALID_VALUE],
    NO_UNESCAPED_PERMISSION_COMMA: [INVALID_VALUE],
    NO_WHITESPACE_AFTER_NEGATION: [INVALID_VALUE],
    PATH_NOT_SEPARATED: [{ kind: 'Domain', code: 'PathNotSeparated' }],
    PATTERN_WHITESPACE: [{ kind: 'Pattern', code: 'WhitespaceInPattern' }],
    PTR_PATTERN: [{ kind: 'Pattern', code: 'PatternNotAllowed' }],
    READ_AS_REGEXP: [{ kind: 'Pattern', code: 'ReadAsRegex' }],
    REMOVED: [{ kind: 'Modifier', code: 'Removed' }],
    REPEATED_MODIFIER: [{ kind: 'Combination', code: 'Duplicate' }],
    REPEATED_VALUES: [INVALID_VALUE],
    SAFARI_DOMAIN_REGEXP: [{ kind: 'ModifierValue', code: 'ForbiddenValue' }],
    SCRIPTLET_SUFFIX_NOT_APPLIED: [{ kind: 'PseudoClass', code: 'SuffixIgnored' }],
    UNCLOSED_REGEXP_LITERAL: [INVALID_VALUE],
    UNESCAPED_COMMA: [{ kind: 'ModifierValue', code: 'UnescapedComma' }],
    UNKNOWN_SCRIPTLET: [UNKNOWN_SCRIPTLET, UNSUPPORTED_SCRIPTLET],
    VALUE_FORBIDDEN: [{ kind: 'Modifier', code: 'ValueForbidden' }],
    VALUE_INVALID: [INVALID_VALUE],
    VALUE_REQUIRED: [{ kind: 'Modifier', code: 'ValueRequired' }],
};

/**
 * What every problem of a scriptlet call in 5.x becomes.
 */
export const SCRIPTLET_PROBLEM_NAMES: Readonly<Record<ScriptletMessage, ProblemNames>> = {
    [ScriptletMessage.InvalidParameter]: [{ kind: 'ScriptletParameters', code: 'InvalidParameterValue' }],
    [ScriptletMessage.InvalidTokenPair]: [{ kind: 'ScriptletParameters', code: 'MissingParameter' }],
    [ScriptletMessage.InvalidTokenValue]: [{ kind: 'ScriptletParameters', code: 'InvalidParameterValue' }],
    [ScriptletMessage.MissingRequiredParameters]: [{ kind: 'ScriptletParameters', code: 'MissingParameter' }],
    [ScriptletMessage.NameMissing]: [UNKNOWN_SCRIPTLET],
    [ScriptletMessage.NotFound]: [UNKNOWN_SCRIPTLET],
    [ScriptletMessage.NotSupported]: [UNSUPPORTED_SCRIPTLET, UNKNOWN_SCRIPTLET],
    [ScriptletMessage.TooFewParameters]: [{ kind: 'ScriptletParameters', code: 'MissingParameter' }],
    [ScriptletMessage.TooManyParameters]: [{ kind: 'ScriptletParameters', code: 'TooManyParameters' }],
    [ScriptletMessage.UnknownToken]: [{ kind: 'ScriptletParameters', code: 'InvalidParameterValue' }],
};

/**
 * Message that no scriptlet call gives today, because the compatibility tables have a format for no parameter yet.
 */
export const MESSAGE_WITHOUT_EXAMPLE = ScriptletMessage.InvalidParameter;

/**
 * Creates a case for a scriptlet call.
 *
 * @param rule Rule with the call.
 * @param product Name of the product, `null` for all products together.
 * @param message Message of 5.x.
 * @param name Kind and code in 6.0.0.
 *
 * @returns The case.
 */
function scriptletProblem(
    rule: string,
    product: Product | null,
    message: ScriptletMessage,
    name: ProblemText,
): ScriptletProblemCase {
    return {
        rule, product, message, ...parseProblemName(name),
    };
}

/**
 * Scriptlet calls with exactly one problem.
 */
export const SCRIPTLET_PROBLEM_CASES: readonly ScriptletProblemCase[] = [
    scriptletProblem(
        '##+js(set-constant, foo)',
        UboExtChrome,
        ScriptletMessage.MissingRequiredParameters,
        'ScriptletParameters MissingParameter',
    ),
    scriptletProblem(
        '##+js(set-constant, , true)',
        UboExtChrome,
        ScriptletMessage.MissingRequiredParameters,
        'ScriptletParameters MissingParameter',
    ),
    scriptletProblem(
        '##+js(json-edit, foo, stackNeedle)',
        UboExtChrome,
        ScriptletMessage.InvalidTokenPair,
        'ScriptletParameters MissingParameter',
    ),
    scriptletProblem(
        '##+js(json-edit, foo, unknown, value)',
        UboExtChrome,
        ScriptletMessage.UnknownToken,
        'ScriptletParameters InvalidParameterValue',
    ),
    scriptletProblem(
        '##+js(json-prune, a, , , logstack, invalid)',
        UboExtChrome,
        ScriptletMessage.InvalidTokenValue,
        'ScriptletParameters InvalidParameterValue',
    ),
    scriptletProblem(
        '##+js(nowebrtc, foo)',
        UboExtChrome,
        ScriptletMessage.TooManyParameters,
        'ScriptletParameters TooManyParameters',
    ),
    scriptletProblem(
        '#$#abort-on-iframe-property-read',
        AbpExtChrome,
        ScriptletMessage.TooFewParameters,
        'ScriptletParameters MissingParameter',
    ),
    scriptletProblem(
        "#%#//scriptlet('')",
        AdgExtChrome,
        ScriptletMessage.NameMissing,
        'ScriptletName UnknownScriptlet',
    ),
    scriptletProblem(
        '##+js(log-eval)',
        UboExtChrome,
        ScriptletMessage.NotSupported,
        'ScriptletName ScriptletNotSupported',
    ),
    scriptletProblem('##+js(unknown)', UboExtChrome, ScriptletMessage.NotSupported, 'ScriptletName UnknownScriptlet'),
    scriptletProblem('##+js(unknown)', null, ScriptletMessage.NotFound, 'ScriptletName UnknownScriptlet'),
];

/**
 * Creates a case for a problem of a rule.
 *
 * @param rule Text of the rule.
 * @param product Name of the product.
 * @param message Name of the message in 5.x.
 * @param name Kind and code in 6.0.0.
 * @param severity Weight of the problem. Optional, by default an error.
 *
 * @returns The case.
 */
function problem(
    rule: string,
    product: Product,
    message: MessageName,
    name: ProblemText,
    severity = ValidationVerdict.Error,
): ProblemCase {
    return {
        rule, product, message: MESSAGES[message], severity, ...parseProblemName(name),
    };
}

/**
 * Rule whose domain also matches a path.
 */
const DOMAIN_WITH_PATH = String.raw`/^example\.(org|com)(\/|$)/##.ad`;

/**
 * Examples for all problems of a rule.
 */
export const PROBLEM_CASES: readonly ProblemCase[] = [
    // The name, or the use of the modifier
    problem('||example.com^$unknown', AdgExtChrome, 'NOT_EXISTENT', 'Modifier Unknown'),
    problem('||example.com^$_a', AdgExtChrome, 'INVALID_NOOP', 'Modifier Unknown'),
    problem('||example.com^$SCRIPT', AdgExtChrome, 'NAME_CASE_SENSITIVE', 'ModifierName ModifierNameCase'),
    problem(
        '||example.com^$SCRIPT',
        AdgOsWindows,
        'NAME_NOT_LOWER_CASE',
        'ModifierName ModifierNameCase',
        ValidationVerdict.Warning,
    ),
    problem('||example.com^$app=a', AdgExtChrome, 'NOT_SUPPORTED', 'Modifier NotSupported'),
    problem('||example.com^$object-subrequest', AdgExtChrome, 'REMOVED', 'Modifier Removed'),
    problem('@@||example.com^$all', AdgExtChrome, 'BLOCK_ONLY', 'Modifier BlockOnly'),
    problem('||example.com^$elemhide', AdgExtChrome, 'EXCEPTION_ONLY', 'Modifier ExceptionOnly'),
    problem('||example.com^$~important', AdgExtChrome, 'NOT_NEGATABLE_MODIFIER', 'Modifier NotNegatable'),
    problem('||example.com^$mp4', AdgExtChrome, 'DEPRECATED', 'Modifier Deprecated', ValidationVerdict.Warning),
    problem(
        '||example.com^$webrtc',
        AbpExtChrome,
        'DEPRECATED_NO_EFFECT',
        'Modifier Deprecated',
        ValidationVerdict.Warning,
    ),

    // The value of a modifier
    problem('||example.com^$domain', AdgExtChrome, 'VALUE_REQUIRED', 'Modifier ValueRequired'),
    problem('||example.com^$script=a', AdgExtChrome, 'VALUE_FORBIDDEN', 'Modifier ValueForbidden'),
    problem('||example.com^$redirect=unknown', AdgExtChrome, 'VALUE_INVALID', 'Modifier InvalidValue'),
    problem('||example.com^$domain=a.com||b.com', AdgExtChrome, 'EMPTY_ITEM', 'Modifier InvalidValue'),
    problem('||example.com^$domain=|a.com', AdgExtChrome, 'NO_SEPARATOR_AT_THE_BEGINNING', 'Modifier InvalidValue'),
    problem('||example.com^$domain=a.com|', AdgExtChrome, 'NO_SEPARATOR_AT_THE_END', 'Modifier InvalidValue'),
    problem('||example.com^$domain=~', AdgExtChrome, 'NO_ITEM_AFTER_NEGATION', 'Modifier InvalidValue'),
    problem('||example.com^$domain=~~a.com', AdgExtChrome, 'NO_MULTIPLE_NEGATION', 'Modifier InvalidValue'),
    problem('||example.com^$domain=~|a.com', AdgExtChrome, 'NO_SEPARATOR_AFTER_NEGATION', 'Modifier InvalidValue'),
    problem('||example.com^$domain=~ a.com', AdgExtChrome, 'NO_WHITESPACE_AFTER_NEGATION', 'Modifier InvalidValue'),
    problem('||example.com^$domain=/a|b.com', AdgExtChrome, 'UNCLOSED_REGEXP_LITERAL', 'Modifier InvalidValue'),
    problem('||example.com^$method=unknown', AdgExtChrome, 'INVALID_LIST_VALUES', 'Modifier InvalidValue'),
    problem('||example.com^$method=get|~post', AdgExtChrome, 'MIXED_NEGATIONS', 'Modifier InvalidValue'),
    problem('*$denyallow=~a.com,domain=b.com', AdgExtChrome, 'NOT_NEGATABLE_VALUE', 'Modifier InvalidValue'),
    problem('||example.com^$csp=unknown a', AdgExtChrome, 'INVALID_CSP_DIRECTIVES', 'Modifier InvalidValue'),
    problem('||example.com^$csp=report-uri /a', AdgExtChrome, 'FORBIDDEN_CSP_DIRECTIVE', 'Modifier InvalidValue'),
    problem("||example.com^$csp='default-src' a", AdgExtChrome, 'NO_CSP_DIRECTIVE_QUOTE', 'Modifier InvalidValue'),
    problem('||example.com^$csp=default-src', AbpExtChrome, 'NO_CSP_VALUE', 'Modifier InvalidValue'),
    problem('||example.com^$permissions=camera', AdgExtChrome, 'INVALID_PERMISSION_DIRECTIVE', 'Modifier InvalidValue'),
    problem(
        '||example.com^$permissions=/a,b/',
        AdgExtChrome,
        'NO_UNESCAPED_PERMISSION_COMMA',
        'Modifier InvalidValue',
    ),
    problem(
        '||example.com^$permissions=camera=("a")',
        AdgExtChrome,
        'INVALID_PERMISSION_ORIGINS',
        'Modifier InvalidValue',
    ),
    problem(
        '||example.com^$permissions=camera=(a)',
        AdgExtChrome,
        'INVALID_PERMISSION_ORIGIN_QUOTES',
        'Modifier InvalidValue',
    ),
    problem(
        '||example.com^$referrerpolicy=unknown',
        AdgOsWindows,
        'INVALID_REFERRER_POLICY_DIRECTIVE',
        'Modifier InvalidValue',
    ),
    problem('||example.com^$removeparam=/[/', AdgExtChrome, 'INVALID_REMOVEPARAM_REGEXP', 'Modifier InvalidValue'),
    problem('||example.com^$replace=/a,b/c/', AdgOsWindows, 'UNESCAPED_COMMA', 'ModifierValue UnescapedComma'),
    problem(
        '||example.com^$replace=/a,b/c/',
        AdgExtFirefox,
        'UNESCAPED_COMMA',
        'ModifierValue UnescapedComma',
        ValidationVerdict.Warning,
    ),
    problem('||example.com^$cookie=a$.b,domain=/x$/', AdgOsWindows, 'DOLLAR_SIGN', 'ModifierValue UnescapedDollarSign'),
    problem('||example.com^$domain=/a/', AdgExtChromeMv3, 'MANIFEST_V3_VALUES', 'ModifierValue ForbiddenValue'),
    problem(
        '||example.com^$domain=/a/',
        AdgCbSafari,
        'SAFARI_DOMAIN_REGEXP',
        'ModifierValue ForbiddenValue',
        ValidationVerdict.Warning,
    ),
    problem(
        '||example.com^$header=a,removeheader=request:x-id',
        AdgExtChrome,
        'HEADER_WITH_REQUEST_HEADER',
        'ModifierValue ForbiddenValue',
    ),
    problem(
        '||example.com^$dnsrewrite=NOERROR;A;example.net',
        AdgDnsApps,
        'INVALID_DNS_RECORD',
        'Modifier InvalidValue',
    ),
    problem(
        '||example.com^$dnsrewrite=NOERROR;UNKNOWN;a',
        AdgDnsApps,
        'INVALID_DNS_RECORD_TYPE',
        'Modifier InvalidValue',
    ),
    problem(
        '||example.com^$dnsrewrite=UNKNOWN;A;192.0.2.1',
        AdgDnsApps,
        'INVALID_DNS_RESPONSE_CODE',
        'Modifier InvalidValue',
    ),
    problem('||example.com^$dnsrewrite=NOERROR;A', AdgDnsApps, 'INVALID_DNS_REWRITE_PARTS', 'Modifier InvalidValue'),
    problem('||example.com^$dnstype=A|A', AdgDnsApps, 'REPEATED_VALUES', 'Modifier InvalidValue'),
    problem(
        String.raw`||example.com^$dnsrewrite=NOERROR;TXT;a\,b`,
        AdgDnsApps,
        'DNS_LIST_CHARACTERS',
        'ModifierValue ForbiddenValue',
    ),

    // Several modifiers
    problem('||example.com^$cookie=a,script', AdgOsWindows, 'CONFLICTS_WITH', 'Combination Conflict'),
    problem('||example.com^$permissions=camera=(),third-party', AdgExtChrome, 'CONFLICTS_WITH', 'Combination OnlyWith'),
    problem('||example.com^$script,script', UboExtChrome, 'REPEATED_MODIFIER', 'Combination Duplicate'),
    problem('*$script,denyallow=example.com', UboExtChrome, 'DENYALLOW_WITHOUT_DOMAIN', 'Combination MissingModifier'),

    // The pattern
    problem(
        '||example.com^$denyallow=a.com,domain=b.com',
        AdgOsWindows,
        'DENYALLOW_PATTERN',
        'Pattern PatternNotAllowed',
    ),
    problem('example.com^$network', AdgOsWindows, 'INVALID_NETWORK_PATTERN', 'Pattern PatternNotAllowed'),
    problem(
        '||example.com^$dnsrewrite=NOERROR;PTR;example.net.',
        AdgDnsApps,
        'PTR_PATTERN',
        'Pattern PatternNotAllowed',
    ),
    problem('||example.com^$match-case', UboExtChrome, 'MATCH_CASE_WITHOUT_REGEXP', 'Pattern PatternNotAllowed'),
    problem(
        '||example.com/$script/a',
        AdgExtChrome,
        'MODIFIER_IN_PATTERN',
        'Pattern PossibleModifier',
        ValidationVerdict.Warning,
    ),
    problem(
        '||example.com/a b',
        AdgExtChrome,
        'PATTERN_WHITESPACE',
        'Pattern WhitespaceInPattern',
        ValidationVerdict.Warning,
    ),
    problem(
        String.raw`||a\$b^$important`,
        AdgDnsApps,
        'DOLLAR_SIGN_IN_DNS_PATTERN',
        'Pattern PatternNotAllowed',
    ),
    problem('/ads$/$domain=/x$/,script', AdgOsWindows, 'DOLLAR_SIGN_IN_PATTERN', 'Pattern UnescapedDollarSign'),
    problem(
        '/ads$/$domain=/x$/,script',
        AdgExtChrome,
        'DOLLAR_SIGN_IN_PATTERN',
        'Pattern UnescapedDollarSign',
        ValidationVerdict.Warning,
    ),
    problem(String.raw`/ads/$domain=/example\.org$/`, AdgOsWindows, 'READ_AS_REGEXP', 'Pattern ReadAsRegex'),
    problem(
        String.raw`/ads/$domain=/example\.org$/`,
        AdgExtChrome,
        'READ_AS_REGEXP',
        'Pattern ReadAsRegex',
        ValidationVerdict.Warning,
    ),

    // The domains. Only the browser extension accepts the domain with a path, the others reject it
    problem(DOMAIN_WITH_PATH, AdgExtChrome, 'PATH_NOT_SEPARATED', 'Domain PathNotSeparated', ValidationVerdict.Warning),
    problem(DOMAIN_WITH_PATH, AdgOsWindows, 'INVALID_DOMAIN', 'Domain InvalidDomain'),
    problem(DOMAIN_WITH_PATH, UboExtChrome, 'INVALID_DOMAIN', 'Domain InvalidDomain'),

    // The kind of the rule
    problem('example.com##.ad', AdgDnsApps, 'COSMETIC_RULE_FOR_DNS', 'Syntax SyntaxNotSupported'),

    // The body
    problem(
        'example.com$$div:contains(ad) > span',
        AdgOsWindows,
        'CONTENT_BEFORE_CHILD',
        'PseudoClass MisplacedCondition',
    ),
    problem(
        'example.com$$div[max-length="5"] > span',
        AdgOsWindows,
        'CONTENT_BEFORE_CHILD',
        'PseudoClass MisplacedCondition',
    ),
    problem('example.com##+js(unknown)', UboExtChrome, 'UNKNOWN_SCRIPTLET', 'ScriptletName UnknownScriptlet'),
    problem('example.com##+js(log-eval)', UboExtChrome, 'UNKNOWN_SCRIPTLET', 'ScriptletName ScriptletNotSupported'),
    problem(
        'example.com##+js(nowebrtc):matches-path(/a)',
        UboExtChrome,
        'SCRIPTLET_SUFFIX_NOT_APPLIED',
        'PseudoClass SuffixIgnored',
        ValidationVerdict.Warning,
    ),
];

/**
 * Conditions of HTML filtering rules with a value that a product does not accept. AdGuard apps need a positive integer
 * for a length and a text for `:contains()`. The browser extension needs only the latter.
 */
const REJECTED_CONDITIONS: readonly ConditionCase[] = [
    ['example.com$$div[max-length="x"]', AdgOsWindows],
    ['example.com$$div[max-length="-1"]', AdgOsWindows],
    ['example.com$$div[max-length=""]', AdgOsWindows],
    ['example.com$$div[max-length="1.5"]', AdgOsWindows],
    ['example.com$$div[min-length="x"]', AdgOsWindows],
    ['example.com$$div:contains()', AdgOsWindows],
    ['example.com$$div:contains()', AdgExtChrome],
];

/**
 * Rules with a problem that has no message in 5.x: these conditions, a form that Adblock Plus does not read, a
 * pseudo-class that only Adblock Plus has, and damaged CSS.
 */
export const NEW_PROBLEM_CASES: readonly NewProblemCase[] = [
    ...REJECTED_CONDITIONS.map(([rule, product]) => ({
        rule, product, severity: ValidationVerdict.Error, ...parseProblemName('PseudoClass InvalidConditionValue'),
    })),
    {
        rule: 'example.com##.ad:style(color: red)',
        product: AbpExtChrome,
        severity: ValidationVerdict.Error,
        ...parseProblemName('Syntax SyntaxNotSupported'),
    },
    {
        rule: 'example.com#?#.ad:-abp-properties(color: red)',
        product: UboExtChrome,
        severity: ValidationVerdict.Error,
        ...parseProblemName('PseudoClass PseudoClassNotSupported'),
    },
    {
        rule: 'example.com##.ad >',
        product: AdgExtChrome,
        severity: ValidationVerdict.Error,
        ...parseProblemName('Css DanglingCombinator'),
    },
];

/**
 * Conditions of HTML filtering rules that the product accepts, although another product can reject them.
 */
export const ACCEPTED_CONDITIONS: readonly ConditionCase[] = [
    ['example.com$$div[tag-content=""]', AdgOsWindows],
    ['example.com$$div[max-length="5"]', AdgOsWindows],
    ['example.com$$div[max-length="x"]', AdgExtChrome],
    ['example.com$$div[min-length="x"]', AdgExtChrome],
];
