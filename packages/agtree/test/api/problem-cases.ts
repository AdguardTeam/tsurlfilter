/**
 * @file What the problems of a whole rule in the validator of 5.x become in 6.0.0, with examples.
 */

import type { RuleProblem, RuleProblemKind } from '../../contract';
import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';
import { ValidationPlatform, ValidationVerdict } from '../cases/_schema';

const { AdgExtChrome, AdgOsWindows, UboExtChrome } = ValidationPlatform;

/**
 * Names of the problems that need the whole rule.
 */
type RuleMessage = keyof typeof RULE_VALIDATION_MESSAGE;

/**
 * Kind and code of a problem in 6.0.0.
 */
export interface ProblemName {
    /**
     * Kind of the problem.
     */
    kind: RuleProblemKind;

    /**
     * Code from the catalogue that `RuleProblem.code` names for the kind.
     */
    code: RuleProblem['code'];
}

/**
 * A rule with exactly one problem.
 */
export interface ProblemCase extends ProblemName {
    /**
     * Text of the rule.
     */
    rule: string;

    /**
     * Product with the same name in `ProductCode`.
     */
    product: ValidationPlatform;

    /**
     * Start of the message of 5.x.
     */
    message: string;

    /**
     * Value of `RuleProblemSeverity`.
     */
    severity: ValidationVerdict;
}

/**
 * A rule with exactly one problem that the validator of 5.x does not report.
 */
export type NewProblemCase = Omit<ProblemCase, 'message'>;

/**
 * An HTML filtering rule with a condition, and a product.
 */
type ConditionCase = readonly [rule: string, product: ValidationPlatform];

/**
 * What every problem of a whole rule in 5.x becomes.
 */
export const PROBLEM_NAMES: Readonly<Record<RuleMessage, ProblemName>> = {
    CONTENT_BEFORE_CHILD: { kind: 'PseudoClass', code: 'MisplacedCondition' },
    DENYALLOW_PATTERN: { kind: 'Pattern', code: 'PatternNotAllowed' },
    DENYALLOW_WITHOUT_DOMAIN: { kind: 'Combination', code: 'MissingModifier' },
    DOLLAR_SIGN_IN_PATTERN: { kind: 'Pattern', code: 'UnescapedDollarSign' },
    HEADER_WITH_REQUEST_HEADER: { kind: 'ModifierValue', code: 'ForbiddenValue' },
    INVALID_DOMAIN: { kind: 'Domain', code: 'InvalidDomain' },
    INVALID_NETWORK_PATTERN: { kind: 'Pattern', code: 'PatternNotAllowed' },
    INVALID_REMOVEPARAM_REGEXP: { kind: 'Modifier', code: 'InvalidValue' },
    MATCH_CASE_WITHOUT_REGEXP: { kind: 'Pattern', code: 'PatternNotAllowed' },
    MODIFIER_IN_PATTERN: { kind: 'Pattern', code: 'PossibleModifier' },
    PATH_NOT_SEPARATED: { kind: 'Domain', code: 'PathNotSeparated' },
    PATTERN_WHITESPACE: { kind: 'Pattern', code: 'WhitespaceInPattern' },
    READ_AS_REGEXP: { kind: 'Pattern', code: 'ReadAsRegex' },
    REPEATED_MODIFIER: { kind: 'Combination', code: 'Duplicate' },
    SCRIPTLET_SUFFIX_NOT_APPLIED: { kind: 'PseudoClass', code: 'SuffixIgnored' },
    UNKNOWN_SCRIPTLET: { kind: 'ScriptletName', code: 'UnknownScriptlet' },
};

/**
 * What every problem of a scriptlet call in 5.x becomes, by the message of `scriptletsCompatibilityTable.validate()`.
 * The value `null` stands for a broken compatibility table, which is no problem of the rule.
 */
export const SCRIPTLET_PROBLEM_NAMES: Readonly<Record<string, ProblemName | null>> = {
    SCRIPTLET_INVALID_PARAMETER: { kind: 'ScriptletParameters', code: 'InvalidParameterValue' },
    SCRIPTLET_INVALID_PARAMETER_PATTERN: null,
    SCRIPTLET_INVALID_TOKEN_PAIR: { kind: 'ScriptletParameters', code: 'MissingParameter' },
    SCRIPTLET_INVALID_TOKEN_VALUE: { kind: 'ScriptletParameters', code: 'InvalidParameterValue' },
    SCRIPTLET_INVALID_TOKEN_VALUE_FORMAT: null,
    SCRIPTLET_MISSING_REQUIRED_PARAMETERS: { kind: 'ScriptletParameters', code: 'MissingParameter' },
    SCRIPTLET_NAME_MISSING: { kind: 'ScriptletName', code: 'UnknownScriptlet' },
    SCRIPTLET_NOT_FOUND: { kind: 'ScriptletName', code: 'UnknownScriptlet' },
    SCRIPTLET_NOT_SUPPORTED: { kind: 'ScriptletName', code: 'ScriptletNotSupported' },
    SCRIPTLET_TOO_FEW_PARAMETERS: { kind: 'ScriptletParameters', code: 'MissingParameter' },
    SCRIPTLET_TOO_MANY_PARAMETERS: { kind: 'ScriptletParameters', code: 'TooManyParameters' },
    SCRIPTLET_UNKNOWN_TOKEN: { kind: 'ScriptletParameters', code: 'InvalidParameterValue' },
};

/**
 * Scriptlet calls for uBlock Origin with exactly one problem: the call and the message of 5.x.
 */
export const SCRIPTLET_PROBLEM_CASES: readonly (readonly [call: string, message: string])[] = [
    ['+js(set-constant, foo)', 'SCRIPTLET_MISSING_REQUIRED_PARAMETERS'],
    ['+js(set-constant, , true)', 'SCRIPTLET_MISSING_REQUIRED_PARAMETERS'],
    ['+js(json-edit, foo, stackNeedle)', 'SCRIPTLET_INVALID_TOKEN_PAIR'],
    ['+js(json-edit, foo, unknown, value)', 'SCRIPTLET_UNKNOWN_TOKEN'],
    ['+js(json-prune, a, , , logstack, invalid)', 'SCRIPTLET_INVALID_TOKEN_VALUE'],
    ['+js(nowebrtc, foo)', 'SCRIPTLET_TOO_MANY_PARAMETERS'],
];

/**
 * Creates a case for a problem of a whole rule.
 *
 * @param rule Text of the rule.
 * @param product Name of the product.
 * @param message Name of the problem in 5.x.
 * @param severity Weight of the problem.
 *
 * @returns The case.
 */
function problem(
    rule: string,
    product: ValidationPlatform,
    message: RuleMessage,
    severity: ValidationVerdict,
): ProblemCase {
    return {
        rule, product, message: RULE_VALIDATION_MESSAGE[message], severity, ...PROBLEM_NAMES[message],
    };
}

/**
 * Rule whose domain also matches a path.
 */
const DOMAIN_WITH_PATH = String.raw`/^example\.(org|com)(\/|$)/##.ad`;

/**
 * Examples for the whole rule.
 */
export const PROBLEM_CASES: readonly ProblemCase[] = [
    problem('*$script,denyallow=example.com', UboExtChrome, 'DENYALLOW_WITHOUT_DOMAIN', ValidationVerdict.Error),

    problem('example.com$$div:contains(ad) > span', AdgOsWindows, 'CONTENT_BEFORE_CHILD', ValidationVerdict.Error),
    problem('example.com$$div[max-length="5"] > span', AdgOsWindows, 'CONTENT_BEFORE_CHILD', ValidationVerdict.Error),

    // Only the browser extension accepts the domain, the others reject it
    problem(DOMAIN_WITH_PATH, AdgExtChrome, 'PATH_NOT_SEPARATED', ValidationVerdict.Warning),
    problem(DOMAIN_WITH_PATH, AdgOsWindows, 'INVALID_DOMAIN', ValidationVerdict.Error),
    problem(DOMAIN_WITH_PATH, UboExtChrome, 'INVALID_DOMAIN', ValidationVerdict.Error),

    problem('/ads$/$domain=/x$/,script', AdgOsWindows, 'DOLLAR_SIGN_IN_PATTERN', ValidationVerdict.Error),
    problem('/ads$/$domain=/x$/,script', AdgExtChrome, 'DOLLAR_SIGN_IN_PATTERN', ValidationVerdict.Warning),
    {
        rule: '||example.com^$cookie=a$.b,domain=/x$/',
        product: AdgOsWindows,
        message: VALIDATION_ERROR_PREFIX.DOLLAR_SIGN,
        severity: ValidationVerdict.Error,
        kind: 'ModifierValue',
        code: 'UnescapedDollarSign',
    },

    problem(String.raw`/ads/$domain=/example\.org$/`, AdgOsWindows, 'READ_AS_REGEXP', ValidationVerdict.Error),
    problem(String.raw`/ads/$domain=/example\.org$/`, AdgExtChrome, 'READ_AS_REGEXP', ValidationVerdict.Warning),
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
 * Problems of these conditions.
 */
export const NEW_PROBLEM_CASES: readonly NewProblemCase[] = REJECTED_CONDITIONS.map(([rule, product]) => ({
    rule, product, severity: ValidationVerdict.Error, kind: 'PseudoClass', code: 'InvalidConditionValue',
}));

/**
 * Conditions of HTML filtering rules that the product accepts, although another product can reject them.
 */
export const ACCEPTED_CONDITIONS: readonly ConditionCase[] = [
    ['example.com$$div[tag-content=""]', AdgOsWindows],
    ['example.com$$div[max-length="5"]', AdgOsWindows],
    ['example.com$$div[max-length="x"]', AdgExtChrome],
    ['example.com$$div[min-length="x"]', AdgExtChrome],
];
