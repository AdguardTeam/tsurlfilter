/**
 * @file Rule validator.
 */

import isIp from 'is-ip';

import { modifiersCompatibilityTable } from '../compatibility-tables/modifiers';
import { type Platform, PlatformType, ProductCode } from '../compatibility-tables/platform';
import { scriptletsCompatibilityTable } from '../compatibility-tables/scriptlets';
import { type ValidationContext } from '../compatibility-tables/validators/types';
import {
    type AnyCosmeticRule,
    type AnyRule,
    CosmeticRuleType,
    type HtmlFilteringRule,
    type Modifier,
    type NetworkRule,
    NetworkRuleType,
    NodeType,
    RuleCategory,
    type ScriptletInjectionRule,
} from '../nodes';
import {
    COMMA,
    EQUALS,
    NEGATION_MARKER,
    NETWORK_RULE_SEPARATOR,
    SLASH,
} from '../utils/constants';
import { QuoteType, QuoteUtils } from '../utils/quotes';
import { RegExpUtils } from '../utils/regexp';
import { AdgAttributeSelectors } from '../utils/special-attributes';
import { SPECIAL_PSEUDO_CLASS_NAMES } from '../utils/special-pseudo-classes';
import { SYNTAX_UBO } from '../utils/syntax-flags';

import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from './constants';
import { modifierValidator } from './modifier';

/**
 * Name of the modifier that blocks a remote address.
 */
const NETWORK_MODIFIER = 'network';

/**
 * Modifier that limits a rule to pages of some domains.
 */
const DOMAIN_MODIFIER = 'domain';

/**
 * Modifiers that can be in a rule only once, in AdGuard apps and in uBlock
 * Origin. The modifiers of a group are aliases of each other. The browser
 * extension of AdGuard uses the last one, but it does not load a rule with two
 * different `$domain` lists.
 */
const SINGLE_USE_MODIFIERS: readonly ReadonlySet<string>[] = [
    new Set([DOMAIN_MODIFIER, 'from']),
    new Set(['to']),
    new Set(['denyallow']),
];

/**
 * Names of the modifier that removes query parameters.
 */
const REMOVEPARAM_MODIFIERS: ReadonlySet<string> = new Set(['removeparam', 'queryprune']);

/**
 * The only flag of a regular expression in `$removeparam` for AdGuard apps and uBlock Origin.
 */
const REMOVEPARAM_REGEXP_FLAG = 'i';

/**
 * Matches a regular expression of `$removeparam` as the AdGuard browser
 * extension reads it: the text up to the first unescaped `/`, and the flags.
 */
const EXTENSION_REMOVEPARAM_REGEXP = /^\/((?:\\\/|[^/])*)(?:\/([^/]*))?/;

/**
 * Matches one character of a modifier name.
 */
const MODIFIER_NAME_CHARACTER = /[a-z\d-]/i;

/**
 * Prefix of a `$removeheader` value that removes a request header.
 */
const REQUEST_HEADER_PREFIX = 'request:';

/**
 * Matches the patterns that start with `|`, but match any domain, e.g. `|https://`.
 */
const ANY_DOMAIN_PATTERN = /^\|{1,2}(?:[a-z]+:\/\/)?[*^]?$/i;

/**
 * Child combinator of CSS selectors.
 */
const CHILD_COMBINATOR = '>';

/**
 * Pseudo-class and attribute names that AdGuard apps read only at the end of an
 * HTML filtering selector.
 */
const HTML_CONTENT_PSEUDO_CLASSES: ReadonlySet<string> = new Set(SPECIAL_PSEUDO_CLASS_NAMES);
const HTML_CONTENT_ATTRIBUTES: ReadonlySet<string> = new Set(Object.values(AdgAttributeSelectors));

/**
 * Matches the pattern of a `$network` rule: an optional `|`, an IPv4 address or
 * an IPv6 address in brackets, an optional port, and an optional `^`.
 */
const NETWORK_ADDRESS_PATTERN = /^\|?(?:([\d.]+)|\[([\da-f:.]+)\])(?::\d{1,5})?\^?$/i;

/**
 * Matches the characters that cannot be in a domain of a cosmetic rule.
 */
const INVALID_DOMAIN_CHARACTERS = /[|^/]/;

/**
 * Same as {@link INVALID_DOMAIN_CHARACTERS} for AdGuard, where a path can follow the domain or stand alone, e.g.
 * `example.com/path##.ad` or `/path##.ad`. The path can contain any character.
 */
const INVALID_ADG_DOMAIN_CHARACTERS = /^[^/]*[|^]/;

/**
 * Same as {@link INVALID_ADG_DOMAIN_CHARACTERS} for uBlock Origin, where a path needs a domain.
 */
const INVALID_UBO_DOMAIN_CHARACTERS = /^(?:\/|[^/]*[|^])/;

/**
 * Checks a whole rule, including the parts that need more than one modifier.
 */
export class RuleValidator {
    /**
     * Validates a rule for a platform.
     *
     * @param rule Rule node.
     * @param platform Platform to validate against.
     * @param ctx Validation context to collect issues into.
     */
    public static validate(rule: AnyRule, platform: Platform, ctx: ValidationContext): void {
        if (rule.category === RuleCategory.Cosmetic) {
            RuleValidator.validateCosmeticRule(rule, platform, ctx);
        } else if (rule.type === NetworkRuleType.NetworkRule) {
            RuleValidator.validateNetworkRule(rule, platform, ctx);
        }
    }

    /**
     * Validates a network rule.
     *
     * @param rule Network rule node.
     * @param platform Platform to validate against.
     * @param ctx Validation context to collect issues into.
     */
    private static validateNetworkRule(rule: NetworkRule, platform: Platform, ctx: ValidationContext): void {
        const modifiers = rule.modifiers?.children ?? [];
        const names = modifiers.map((modifier) => modifier.name.value.toLowerCase());
        // As they are written in the rule, with the `~` of negated modifiers
        const writtenNames = modifiers.map(({ exception, name }) => (
            exception ? `${NEGATION_MARKER}${name.value}` : name.value
        ));
        const reportedConflicts = new Set<string>();
        const validModifiers = new Set<Modifier>();

        modifiers.forEach((modifier, index) => {
            const result = modifierValidator.validate([platform], modifier, rule.exception);

            if (result.error) {
                ctx.addErrorFromNode(result.error, modifier);
            } else {
                validModifiers.add(modifier);
            }

            if (result.warn) {
                ctx.addWarningFromNode(result.warn, modifier);
            }

            for (const conflict of modifiersCompatibilityTable.findConflicts(names[index], writtenNames, platform)) {
                // Both modifiers of a pair can declare the conflict
                const pair = [writtenNames[index], conflict].sort().join();

                if (!reportedConflicts.has(pair)) {
                    reportedConflicts.add(pair);
                    ctx.addErrorFromNode(
                        `${VALIDATION_ERROR_PREFIX.CONFLICTS_WITH}: '${writtenNames[index]}', '${conflict}'`,
                        modifier,
                    );
                }
            }
        });

        const pattern = rule.pattern.value;

        if (
            names.includes(NETWORK_MODIFIER)
            && modifiersCompatibilityTable.supports(NETWORK_MODIFIER, platform)
            && !RuleValidator.isNetworkAddress(pattern)
        ) {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.INVALID_NETWORK_PATTERN, rule.pattern);
        }

        RuleValidator.validateModifierCombinations(rule, names, platform, ctx);

        modifiers.forEach((modifier, index) => {
            // A modifier with an error is already reported
            if (validModifiers.has(modifier) && REMOVEPARAM_MODIFIERS.has(names[index])) {
                RuleValidator.validateRemoveparamRegexp(modifier, platform, ctx);
            }
        });

        if (RegExpUtils.isRegexPattern(pattern)) {
            return;
        }

        if (/\s/.test(pattern)) {
            ctx.addWarningFromNode(RULE_VALIDATION_MESSAGE.PATTERN_WHITESPACE, rule.pattern);
        }

        const mistypedName = rule.modifiers ? undefined : RuleValidator.readMistypedName(pattern);

        if (mistypedName && modifiersCompatibilityTable.has(mistypedName)) {
            ctx.addWarningFromNode(
                `${RULE_VALIDATION_MESSAGE.MODIFIER_IN_PATTERN}: '${mistypedName}'`,
                rule.pattern,
            );
        }
    }

    /**
     * Validates the restrictions that depend on several modifiers, or on a
     * modifier and the pattern. Pairs of modifiers that cannot be used together
     * are in the `conflicts` lists of the compatibility tables.
     *
     * @param rule Network rule node.
     * @param names Lower-case modifier names.
     * @param platform Platform to validate against.
     * @param ctx Validation context to collect issues into.
     */
    private static validateModifierCombinations(
        rule: NetworkRule,
        names: string[],
        platform: Platform,
        ctx: ValidationContext,
    ): void {
        const modifiers = rule.modifiers?.children ?? [];
        const isApp = platform.product === ProductCode.Adg && platform.type === PlatformType.Os;
        const isExtension = platform.product === ProductCode.Adg && platform.type === PlatformType.Ext;
        const isUbo = platform.product === ProductCode.Ubo;

        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#domain-modifier
        if (isApp || isUbo) {
            for (const group of SINGLE_USE_MODIFIERS) {
                for (const modifier of modifiers.filter((_, index) => group.has(names[index])).slice(1)) {
                    ctx.addErrorFromNode(
                        `${RULE_VALIDATION_MESSAGE.REPEATED_MODIFIER}: '${modifier.name.value}'`,
                        modifier,
                    );
                }
            }
        } else if (isExtension) {
            // The browser extension accepts the same `$domain` list twice
            const domains = modifiers.filter((_, index) => names[index] === DOMAIN_MODIFIER);

            for (const modifier of domains.filter(({ value }) => value?.value !== domains[0].value?.value)) {
                ctx.addErrorFromNode(
                    `${RULE_VALIDATION_MESSAGE.REPEATED_MODIFIER}: '${modifier.name.value}'`,
                    modifier,
                );
            }
        }

        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#denyallow-modifier
        if (isApp && names.includes('denyallow') && RuleValidator.isDomainPattern(rule.pattern.value)) {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.DENYALLOW_PATTERN, rule.pattern);
        }

        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#header-modifier
        if (isExtension && names.includes('header')) {
            const removeHeader = modifiers[names.indexOf('removeheader')];

            if (removeHeader?.value?.value.toLowerCase().includes(REQUEST_HEADER_PREFIX)) {
                ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.HEADER_WITH_REQUEST_HEADER, removeHeader);
            }
        }

        if (isUbo) {
            // https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#denyallow
            if (names.includes('denyallow') && !names.some((name) => name === DOMAIN_MODIFIER || name === 'from')) {
                ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.DENYALLOW_WITHOUT_DOMAIN, rule);
            }

            // https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#match-case
            if (names.includes('match-case') && !RegExpUtils.isRegexPattern(rule.pattern.value)) {
                ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.MATCH_CASE_WITHOUT_REGEXP, rule.pattern);
            }
        }
    }

    /**
     * Validates the regular expression in the value of `$removeparam`. Another value is not checked.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#removeparam-modifier}
     *
     * @param modifier `$removeparam` modifier.
     * @param platform Platform to validate against.
     * @param ctx Validation context to collect issues into.
     */
    private static validateRemoveparamRegexp(modifier: Modifier, platform: Platform, ctx: ValidationContext): void {
        const written = modifier.value?.value ?? '';
        const value = written.startsWith(NEGATION_MARKER) ? written.slice(NEGATION_MARKER.length) : written;

        if (!value.startsWith(SLASH)) {
            return;
        }

        const end = value.lastIndexOf(SLASH);
        let source = value.slice(SLASH.length, end);
        let flags = value.slice(end + SLASH.length);

        if (platform.product === ProductCode.Adg && platform.type !== PlatformType.Os) {
            // The browser extension ends the regular expression at the first unescaped `/`
            [, source = '', flags = ''] = EXTENSION_REMOVEPARAM_REGEXP.exec(value) ?? [];
        } else if (flags !== '' && flags !== REMOVEPARAM_REGEXP_FLAG) {
            // uBlock Origin uses such a value as a parameter name
            if (platform.product === ProductCode.Adg) {
                ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.INVALID_REMOVEPARAM_FLAGS, modifier);
            }
            return;
        }

        try {
            new RegExp(source, flags);
        } catch {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.INVALID_REMOVEPARAM_REGEXP, modifier);
        }
    }

    /**
     * Reads a possible modifier name after the last `$` of a pattern.
     *
     * @param pattern Pattern of a rule without modifiers.
     *
     * @returns Name, or `undefined` if there is no name, or nothing, `=` or `,` follows it.
     */
    private static readMistypedName(pattern: string): string | undefined {
        const separator = pattern.lastIndexOf(NETWORK_RULE_SEPARATOR);

        if (separator === -1) {
            return undefined;
        }

        const start = separator + (pattern[separator + 1] === NEGATION_MARKER ? 2 : 1);
        let end = start;

        while (end < pattern.length && MODIFIER_NAME_CHARACTER.test(pattern[end])) {
            end += 1;
        }

        const next = pattern[end];

        return end === start || next === undefined || next === EQUALS || next === COMMA
            ? undefined
            : pattern.slice(start, end);
    }

    /**
     * Checks whether a pattern can match only some domains.
     *
     * @param pattern Pattern of the rule.
     *
     * @returns Whether the pattern is a regular expression, or starts with `|`
     * and does not match every address.
     */
    private static isDomainPattern(pattern: string): boolean {
        return RegExpUtils.isRegexPattern(pattern)
            || (pattern.startsWith('|') && !ANY_DOMAIN_PATTERN.test(pattern));
    }

    /**
     * Checks whether a pattern can be used with the `$network` modifier.
     *
     * @param pattern Pattern of the rule.
     *
     * @returns Whether the pattern is an IP address or a regular expression.
     */
    private static isNetworkAddress(pattern: string): boolean {
        if (RegExpUtils.isRegexPattern(pattern)) {
            return true;
        }

        const match = NETWORK_ADDRESS_PATTERN.exec(pattern);

        return match !== null && isIp(match[1] ?? match[2]);
    }

    /**
     * Validates a cosmetic rule.
     *
     * @param rule Cosmetic rule node.
     * @param platform Platform to validate against.
     * @param ctx Validation context to collect issues into.
     */
    private static validateCosmeticRule(rule: AnyCosmeticRule, platform: Platform, ctx: ValidationContext): void {
        let invalidCharacters = INVALID_DOMAIN_CHARACTERS;

        // AdGuard does not accept a path if a domain of the rule is negated
        if (platform.product === ProductCode.Adg && !rule.domains.children.some(({ exception }) => exception)) {
            invalidCharacters = INVALID_ADG_DOMAIN_CHARACTERS;
        } else if (platform.product === ProductCode.Ubo) {
            invalidCharacters = INVALID_UBO_DOMAIN_CHARACTERS;
        }

        for (const domain of rule.domains.children) {
            if (!RegExpUtils.isRegexPattern(domain.value) && invalidCharacters.test(domain.value)) {
                ctx.addErrorFromNode(`${RULE_VALIDATION_MESSAGE.INVALID_DOMAIN}: '${domain.value}'`, domain);
            }
        }

        if (rule.type === CosmeticRuleType.ScriptletInjectionRule) {
            RuleValidator.validateScriptletRule(rule, platform, ctx);
        } else if (rule.type === CosmeticRuleType.HtmlFilteringRule) {
            RuleValidator.validateHtmlRule(rule, platform, ctx);
        }
    }

    /**
     * Validates the scriptlet names of a rule.
     *
     * @param rule Scriptlet injection rule node.
     * @param platform Platform to validate against.
     * @param ctx Validation context to collect issues into.
     */
    private static validateScriptletRule(
        rule: ScriptletInjectionRule,
        platform: Platform,
        ctx: ValidationContext,
    ): void {
        for (const call of rule.body.children) {
            const [nameNode] = call.children;
            const name = QuoteUtils.setStringQuoteType(nameNode?.value ?? '', QuoteType.None);

            if (nameNode && name && !scriptletsCompatibilityTable.queryForValidation(name, platform)) {
                ctx.addErrorFromNode(`${RULE_VALIDATION_MESSAGE.UNKNOWN_SCRIPTLET}: '${name}'`, nameNode);
            }
        }

        // uBlock Origin ignores `:matches-path()` after `##+js(…)`
        if (platform.product === ProductCode.Ubo && rule.syntax === SYNTAX_UBO && rule.modifiers) {
            ctx.addWarningFromNode(RULE_VALIDATION_MESSAGE.SCRIPTLET_SUFFIX_NOT_APPLIED, rule.modifiers);
        }
    }

    /**
     * Validates the selectors of an HTML filtering rule. A raw body is not
     * checked.
     *
     * @param rule HTML filtering rule node.
     * @param platform Platform to validate against.
     * @param ctx Validation context to collect issues into.
     */
    private static validateHtmlRule(rule: HtmlFilteringRule, platform: Platform, ctx: ValidationContext): void {
        if (
            platform.product !== ProductCode.Adg
            || platform.type === undefined
            || platform.type === PlatformType.Ext
            || rule.body.type === NodeType.Raw
        ) {
            return;
        }

        for (const selector of rule.body.selectorList.children) {
            let hasContentSelector = false;

            for (const part of selector.children) {
                if (part.type === NodeType.PseudoClassSelector) {
                    hasContentSelector ||= HTML_CONTENT_PSEUDO_CLASSES.has(part.name.value.toLowerCase());
                } else if (part.type === NodeType.AttributeSelector) {
                    hasContentSelector ||= HTML_CONTENT_ATTRIBUTES.has(part.name.value);
                } else if (
                    part.type === NodeType.SelectorCombinator
                    && part.value === CHILD_COMBINATOR
                    && hasContentSelector
                ) {
                    ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.CONTENT_BEFORE_CHILD, part);
                    break;
                }
            }
        }
    }
}
