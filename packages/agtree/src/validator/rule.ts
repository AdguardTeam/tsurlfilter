/**
 * @file Rule validator.
 */

import isIp from 'is-ip';

import { ModifierChecks } from '../compatibility-tables/modifier-checks';
import { modifiersCompatibilityTable } from '../compatibility-tables/modifiers';
import { Platform, PlatformType } from '../compatibility-tables/platform';
import { scriptletsCompatibilityTable } from '../compatibility-tables/scriptlets';
import { hasManifestV3 } from '../compatibility-tables/utils/manifest-v3';
import { DnsRewriteChecks } from '../compatibility-tables/validators/dns-rewrite-value';
import { DomainChecks } from '../compatibility-tables/validators/domain-checks';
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
    ADG_DOMAINS_MODIFIER,
    ADG_PATH_MODIFIER,
    ADG_REMOVEHEADER_MODIFIER,
    DENYALLOW_MODIFIER,
    DOLLAR_SIGN,
    ESCAPE_CHARACTER,
    ESCAPED_SLASH,
    NEGATION_MARKER,
    NETWORK_MODIFIER,
    NETWORK_RULE_SEPARATOR,
    PIPE,
    SLASH,
    TO_MODIFIER,
    UBO_MATCHES_PATH_OPERATOR,
    UNDERSCORE,
    WILDCARD,
} from '../shared/constants';
import { DomainUtils } from '../shared/domain';
import { DomainPath } from '../shared/domain-path';
import { QuoteType, QuoteUtils } from '../shared/quotes';
import { RegExpUtils } from '../shared/regexp';
import { APP_ESCAPED_CHARACTERS, RegExpSyntax } from '../shared/regexp-syntax';
import { UNESCAPED_COMMA } from '../shared/unescaped-comma';
import { ProductCode } from '../vocabulary/product-codes';
import { AdgAttributeSelectors } from '../vocabulary/special-attributes';
import { SPECIAL_PSEUDO_CLASS_NAMES } from '../vocabulary/special-pseudo-classes';
import { hasProduct, SYNTAX_ADG, SYNTAX_UBO } from '../vocabulary/syntax-flags';

import { RULE_VALIDATION_MESSAGE, VALIDATION_ERROR_PREFIX } from './constants';
import { modifierValidator } from './modifier';
import { formatValues } from './value';

/**
 * Main names of the modifiers that can be in a rule of AdGuard apps only once.
 * The browser extension of AdGuard uses the last one, but it does not load a
 * rule with two different `$domain` lists.
 */
const SINGLE_USE_MODIFIERS: ReadonlySet<string> = new Set([ADG_DOMAINS_MODIFIER, TO_MODIFIER, DENYALLOW_MODIFIER]);

/**
 * Main names of the modifiers whose rules the browser extensions of AdGuard and Adblock Plus apply themselves, also
 * with Manifest V3. The browser applies the other network rules.
 */
const EXTENSION_MODIFIERS: ReadonlySet<string | undefined> = new Set([
    'cookie',
    'elemhide',
    'generichide',
    'jsinject',
    'popup',
    'specifichide',
]);

/**
 * Main name of the modifier that removes query parameters.
 */
const REMOVEPARAM_MODIFIER = 'removeparam';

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
 * Matches a `/` that ends the regular expression of `$removeparam` for AdGuard apps before its last `/`.
 */
const REMOVEPARAM_UNESCAPED_SLASH = /(?:^|[^\\])\/./;

/**
 * Matches a modifier name at the start of a text.
 */
const MODIFIER_NAME = /^[a-z\d-]+/i;

/**
 * Prefix of a `$removeheader` value that removes a request header.
 */
const REQUEST_HEADER_PREFIX = 'request:';

/**
 * Matches the patterns that start with `|`, but match any domain, e.g. `|https://`.
 */
const ANY_DOMAIN_PATTERN = /^\|{1,2}(?:[a-z]+:\/\/)?[*^]?$/i;

/**
 * Name of the modifier that rewrites a DNS response.
 */
const DNSREWRITE_MODIFIER = 'dnsrewrite';

/**
 * Matches the pattern that the apps need for a `PTR` record, e.g. `||1.0.0.127.in-addr.arpa.^`.
 */
const REVERSED_ADDRESS_PATTERN = /^\|\|?[^*]*\.(?:in-addr|ip6)\.arpa\.[|^/]+$/;

/**
 * Child combinator of CSS selectors.
 */
const CHILD_COMBINATOR = '>';

/**
 * Pseudo-classes that AdGuard apps read only at the end of an HTML filtering selector.
 */
const HTML_CONTENT_PSEUDO_CLASSES: ReadonlySet<string> = new Set(SPECIAL_PSEUDO_CLASS_NAMES);

/**
 * Attributes that AdGuard apps read only at the end of an HTML filtering selector.
 */
const HTML_CONTENT_ATTRIBUTES: ReadonlySet<string> = new Set(Object.values(AdgAttributeSelectors));

/**
 * Matches the pattern of a `$network` rule: an optional `|`, an IPv4 address or an IPv6 address in brackets, an
 * optional port, and an optional `^`. The last part of the address can be `*`, e.g. `1.2.*`.
 */
const NETWORK_ADDRESS = /^\|?(?:((?:\d+\.)*(?:\d+|\*))|\[((?:[\da-f]*:)*(?:[\da-f]*|\*))\])(?::(\d+))?\^?$/i;

/**
 * Texts that the `*` at the end of an IP address stands for, to check the rest of the address.
 */
const IP_WILDCARD_VALUES = ['0', '0.0', '0.0.0', ':', '::'];

/**
 * Largest port number.
 */
const MAX_PORT = 65535;

/**
 * Matches the characters that cannot be in a domain of a cosmetic rule. The path after the domain can contain them.
 */
const INVALID_DOMAIN_CHARACTERS = /[|^]/;

/**
 * Matches a host that uBlock Origin accepts, except for an IPv6 address. `*` can only be the whole host or its last
 * part.
 */
const UBO_HOST = /^(?:\*|(?!\.)[^!-,:-@[-^`{-~]+(?<!\.)(?:\.\*)?)$/;

/**
 * Matches a `*` that Adblock Plus does not accept in the domain of a cosmetic rule. It can only be the TLD, as in
 * `example.*`.
 */
const ABP_INVALID_WILDCARD = /\*.|(?<!\.)\*/;

/**
 * Suffix of a domain that also applies the rule to its frames, e.g. `example.com>>##.ad`.
 */
const ANCESTOR_SUFFIX = '>>';

/**
 * Names of the modifiers that limit a cosmetic rule to a path, in the syntax of AdGuard and of uBlock Origin.
 */
const PATH_MODIFIERS: ReadonlySet<string> = new Set([ADG_PATH_MODIFIER, UBO_MATCHES_PATH_OPERATOR]);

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
        const uncheckedNames = new Set(names);
        const reportedConflicts = new Set<string>();
        const validModifiers = new Set<Modifier>();
        const mainNames = names.map((name) => modifiersCompatibilityTable.query(name, platform)?.name);
        const isAppliedByBrowser = hasManifestV3(platform)
            && !mainNames.some((name) => EXTENSION_MODIFIERS.has(name));
        const pattern = rule.pattern.value;
        const listStart = ModifierChecks.findListStart(pattern, modifiers);

        modifiers.forEach((modifier, index) => {
            const result = modifierValidator.validate(
                [platform],
                modifier,
                rule.exception,
                modifier !== listStart.modifier,
            );

            if (result.error) {
                ctx.addErrorFromNode(result.error, modifier);
            } else {
                validModifiers.add(modifier);
            }

            if (result.warn) {
                ctx.addWarningFromNode(result.warn, modifier);
            }

            // A repeated modifier has the same conflicts
            const conflicts = uncheckedNames.delete(names[index])
                ? modifiersCompatibilityTable.findConflicts(names[index], writtenNames, platform)
                : [];

            for (const conflict of conflicts) {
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

        if (
            names.includes(NETWORK_MODIFIER)
            && modifiersCompatibilityTable.supports(NETWORK_MODIFIER, platform)
            && !RuleValidator.isNetworkAddress(pattern)
        ) {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.INVALID_NETWORK_PATTERN, rule.pattern);
        }

        if (
            platform.product === ProductCode.Adg
            && !platform.isDns
            && modifiers.length > 0
            && listStart.position < pattern.length
        ) {
            const message = listStart.position === -1
                ? RULE_VALIDATION_MESSAGE.READ_AS_REGEXP
                : RULE_VALIDATION_MESSAGE.DOLLAR_SIGN_IN_PATTERN;

            if (platform.type === PlatformType.Os) {
                ctx.addErrorFromNode(message, rule);
            } else {
                ctx.addWarningFromNode(message, rule);
            }
        }

        // The last `$` of a DNS rule is the start of the modifiers, and the apps drop a rule with another one
        if (
            platform.matches(Platform.AdgDnsApps)
            && pattern.includes(DOLLAR_SIGN)
            && !RegExpUtils.isRegexPattern(pattern)
        ) {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.DOLLAR_SIGN_IN_DNS_PATTERN, rule.pattern);
        }

        RuleValidator.validateModifierCombinations(rule, names, platform, ctx);

        modifiers.forEach((modifier, index) => {
            // A modifier with an error is already reported
            if (!validModifiers.has(modifier)) {
                return;
            }

            const name = mainNames[index];

            if (name === REMOVEPARAM_MODIFIER) {
                RuleValidator.validateRemoveparamRegexp(modifier, platform, ctx);
            } else if (isAppliedByBrowser && (name === ADG_DOMAINS_MODIFIER || name === TO_MODIFIER)) {
                RuleValidator.validateDeclarativeDomains(modifier, name, platform, ctx);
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
        // Only AdGuard has apps
        const isApp = platform.type === PlatformType.Os;
        const isExtension = platform.product === ProductCode.Adg && platform.type === PlatformType.Ext;
        const isUbo = platform.product === ProductCode.Ubo;
        const includesDnsOfApps = platform.matches(Platform.AdgDnsApps);

        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#domain-modifier
        if (isApp || isUbo || includesDnsOfApps) {
            const usedNames = new Set<string>();

            modifiers.forEach((modifier, index) => {
                const name = modifiersCompatibilityTable.query(names[index], platform)?.name;

                // uBlock Origin allows only `_` more than once. DNS filtering of the apps does not allow any modifier
                // more than once
                if (!name || (isUbo && name === UNDERSCORE) || (isApp && !SINGLE_USE_MODIFIERS.has(name))) {
                    return;
                }

                if (usedNames.has(name)) {
                    ctx.addErrorFromNode(
                        `${RULE_VALIDATION_MESSAGE.REPEATED_MODIFIER}: '${modifier.name.value}'`,
                        modifier,
                    );
                }

                usedNames.add(name);
            });
        } else if (isExtension) {
            // The browser extension accepts the same `$domain` list twice
            const domains = modifiers.filter((_, index) => names[index] === ADG_DOMAINS_MODIFIER);

            for (const modifier of domains.filter(({ value }) => value?.value !== domains[0].value?.value)) {
                ctx.addErrorFromNode(
                    `${RULE_VALIDATION_MESSAGE.REPEATED_MODIFIER}: '${modifier.name.value}'`,
                    modifier,
                );
            }
        }

        // The DNS filtering of the apps accepts a `PTR` record only for a reversed address with a dot at its end
        if (
            includesDnsOfApps
            && !REVERSED_ADDRESS_PATTERN.test(rule.pattern.value)
            && modifiers.some(({ value }, index) => (
                names[index] === DNSREWRITE_MODIFIER && DnsRewriteChecks.hasAppPtrRecord(value?.value ?? '')
            ))
        ) {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.PTR_PATTERN, rule.pattern);
        }

        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#denyallow-modifier
        if (isApp && names.includes(DENYALLOW_MODIFIER) && RuleValidator.isDomainPattern(rule.pattern.value)) {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.DENYALLOW_PATTERN, rule.pattern);
        }

        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#header-modifier
        if (isExtension && names.includes('header')) {
            const removeHeader = modifiers[names.indexOf(ADG_REMOVEHEADER_MODIFIER)];

            if (removeHeader?.value?.value.toLowerCase().startsWith(REQUEST_HEADER_PREFIX)) {
                ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.HEADER_WITH_REQUEST_HEADER, removeHeader);
            }
        }

        if (isUbo) {
            // https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#denyallow
            const isLimited = names.includes(ADG_DOMAINS_MODIFIER) || names.includes('from');

            if (names.includes(DENYALLOW_MODIFIER) && !isLimited) {
                ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.DENYALLOW_WITHOUT_DOMAIN, rule);
            }

            // https://github.com/gorhill/uBlock/wiki/Static-filter-syntax#match-case
            if (names.includes('match-case') && !RegExpUtils.isRegexPattern(rule.pattern.value)) {
                ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.MATCH_CASE_WITHOUT_REGEXP, rule.pattern);
            }
        }
    }

    /**
     * Validates the domain list of a rule that the browser applies, with Manifest V3.
     *
     * @param modifier `$domain` or `$to` modifier.
     * @param mainName Main name of the modifier.
     * @param platform Platform to validate against, with Manifest V3.
     * @param ctx Validation context to collect issues into.
     */
    private static validateDeclarativeDomains(
        modifier: Modifier,
        mainName: string,
        platform: Platform,
        ctx: ValidationContext,
    ): void {
        const { name, value } = modifier;
        const domains = DomainChecks.findUnsupportedByBrowser(value?.value ?? '', mainName, platform);

        if (domains.length > 0) {
            ctx.addErrorFromNode(
                `${VALIDATION_ERROR_PREFIX.MANIFEST_V3_VALUES}: '${name.value}': ${formatValues(domains)}`,
                modifier,
            );
        }
    }

    /**
     * Validates the regular expression in the value of `$removeparam`. Another value is not checked. The value format
     * of the modifier already checks the flags for AdGuard apps.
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

        const isApp = platform.type === PlatformType.Os;
        const end = value.lastIndexOf(SLASH);
        let source = value.slice(SLASH.length, end);
        let flags = value.slice(end + SLASH.length);

        if (platform.product === ProductCode.Adg && !isApp) {
            // The browser extension ends the regular expression at the first unescaped `/`
            [, source = '', flags = ''] = EXTENSION_REMOVEPARAM_REGEXP.exec(value) ?? [];
        } else if (flags !== '' && flags !== REMOVEPARAM_REGEXP_FLAG) {
            // uBlock Origin uses such a value as a parameter name
            return;
        }

        const isValid = isApp
            ? !REMOVEPARAM_UNESCAPED_SLASH.test(source)
                && RegExpSyntax.isValidForApps(RegExpSyntax.unescape(source, APP_ESCAPED_CHARACTERS))
            : RegExpSyntax.isValid(source, flags);

        if (!isValid) {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.INVALID_REMOVEPARAM_REGEXP, modifier);
        }
    }

    /**
     * Reads a possible modifier name after the last `$` of a pattern. The parser reads `$` with a name before `=`, `,`
     * or the end as the modifiers of the rule, so it is not in the pattern.
     *
     * @param pattern Pattern of a rule without modifiers.
     *
     * @returns Name, or `undefined` if there is no name, or the `$` is escaped.
     */
    private static readMistypedName(pattern: string): string | undefined {
        const separator = pattern.lastIndexOf(NETWORK_RULE_SEPARATOR);

        if (separator === -1 || pattern[separator - 1] === ESCAPE_CHARACTER) {
            return undefined;
        }

        return MODIFIER_NAME.exec(pattern.slice(separator + 1))?.[0];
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
            || (pattern.startsWith(PIPE) && !ANY_DOMAIN_PATTERN.test(pattern));
    }

    /**
     * Checks whether a pattern can be used with the `$network` modifier, which only AdGuard apps support.
     *
     * @param pattern Pattern of the rule.
     *
     * @returns Whether the pattern is an IP address or a valid regular expression.
     */
    private static isNetworkAddress(pattern: string): boolean {
        if (RegExpUtils.isRegexPattern(pattern)) {
            return RegExpSyntax.isValidForApps(pattern.slice(SLASH.length, -SLASH.length));
        }

        const [, ipv4, ipv6, port] = NETWORK_ADDRESS.exec(pattern) ?? [];
        const address = ipv4 ?? ipv6;

        return address !== undefined
            && IP_WILDCARD_VALUES.some((value) => isIp(address.replace(WILDCARD, value)))
            && (port === undefined || (Number(port) > 0 && Number(port) <= MAX_PORT));
    }

    /**
     * Validates a cosmetic rule.
     *
     * @param rule Cosmetic rule node.
     * @param platform Platform to validate against.
     * @param ctx Validation context to collect issues into.
     */
    private static validateCosmeticRule(rule: AnyCosmeticRule, platform: Platform, ctx: ValidationContext): void {
        if (platform.isDns) {
            ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.COSMETIC_RULE_FOR_DNS, rule);
            return;
        }

        const domains = rule.domains.children;
        const wholeRegexps = new Set(
            // A rule in the syntax of another product needs conversion
            hasProduct(rule.syntax, SYNTAX_ADG)
                ? domains.filter(({ value }) => RuleValidator.isWholeRegexp(value, platform))
                : [],
        );
        // The converter to AdGuard rejects these combinations with a path too
        const isPathInvalid = platform.product === ProductCode.Adg && (
            wholeRegexps.size > 0
            || domains.some(({ exception }) => exception)
            || (rule.modifiers?.children ?? []).some(({ name }) => PATH_MODIFIERS.has(name.value))
        );

        for (const domain of domains) {
            if (wholeRegexps.has(domain)) {
                ctx.addWarningFromNode(`${RULE_VALIDATION_MESSAGE.PATH_NOT_SEPARATED}: '${domain.value}'`, domain);
            } else if (!RuleValidator.isValidDomain(domain.value, platform, isPathInvalid)) {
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
     * Checks whether the browser extension of AdGuard compares a whole regular expression with the domain, although it
     * contains `\/`. Its path cannot be separated, e.g. in `/example\.org(\/|$)/`, so the rule is not converted.
     *
     * @param domain Domain with the path.
     * @param platform Platform to validate against.
     *
     * @returns Whether the platform is the browser extension, and the domain is such a regular expression.
     */
    private static isWholeRegexp(domain: string, platform: Platform): boolean {
        return platform.product === ProductCode.Adg
            && platform.type === PlatformType.Ext
            && RegExpUtils.isRegexPattern(domain)
            && !DomainPath.hasValidParts(domain)
            && DomainChecks.isValidRegexp(domain, platform);
    }

    /**
     * Checks a domain of a cosmetic rule, which can have a path, e.g. `example.com/path##.ad`.
     *
     * @param domain Domain with the path.
     * @param platform Platform to validate against.
     * @param isPathInvalid Whether the rest of the rule does not allow a path.
     *
     * @returns Whether the platform accepts the domain.
     */
    private static isValidDomain(domain: string, platform: Platform, isPathInvalid: boolean): boolean {
        const { domain: host, path } = DomainPath.split(domain);

        if ((path !== undefined && isPathInvalid) || DomainChecks.isTooLong(host, platform)) {
            return false;
        }

        const isExtension = platform.product === ProductCode.Adg && platform.type === PlatformType.Ext;

        if (DomainPath.isRegex(domain)) {
            return platform.product !== ProductCode.Abp
                && RegExpUtils.isRegexPattern(domain)
                && RuleValidator.isOneRegexp(domain, platform)
                && DomainChecks.isValidRegexp(host, platform)
                && (path === undefined || DomainChecks.isValidRegexp(path, platform));
        }

        if (INVALID_DOMAIN_CHARACTERS.test(host)) {
            return false;
        }

        if (platform.product === ProductCode.Ubo && !RuleValidator.isUboHost(host)) {
            return false;
        }

        if (platform.product === ProductCode.Abp && ABP_INVALID_WILDCARD.test(host)) {
            return false;
        }

        // The browser extension supports `*` only at the end of a domain
        if (isExtension && host !== '' && (
            !DomainUtils.isValidDomainOrHostname(host)
            || host.slice(0, -1).includes(WILDCARD)
        )) {
            return false;
        }

        if (path === undefined || (platform.product === ProductCode.Adg && platform.type !== PlatformType.Os)) {
            return true;
        }

        // AdGuard apps and uBlock Origin need a domain before the path
        return (platform.product === ProductCode.Adg || platform.product === ProductCode.Ubo)
            && host !== ''
            && !host.endsWith(ANCESTOR_SUFFIX);
    }

    /**
     * Checks whether uBlock Origin accepts a domain without a path.
     *
     * @param domain Domain, which is not a regular expression. It can end with `>>`.
     *
     * @returns Whether uBlock Origin accepts the domain.
     */
    private static isUboHost(domain: string): boolean {
        const host = domain.endsWith(ANCESTOR_SUFFIX) ? domain.slice(0, -ANCESTOR_SUFFIX.length) : domain;

        return UBO_HOST.test(host) || DomainChecks.isBracketedIpv6(host);
    }

    /**
     * Checks whether a platform reads a domain between slashes as one regular expression.
     *
     * AdGuard apps divide the list of domains at every unescaped comma, and drop a rule whose domain has a `$` before
     * its path. For uBlock Origin, the closing slash can be the start of the path, e.g. in `/a\\/`, and then the rule
     * has no effect.
     *
     * @param domain Domain between slashes.
     * @param platform Platform to validate against.
     *
     * @returns Whether the whole domain is one regular expression.
     */
    private static isOneRegexp(domain: string, platform: Platform): boolean {
        if (platform.type === PlatformType.Os) {
            const [host] = domain.split(ESCAPED_SLASH);

            return !UNESCAPED_COMMA.test(domain) && !host.endsWith(DOLLAR_SIGN);
        }

        return platform.product !== ProductCode.Ubo || (
            DomainChecks.isSingleRegexp(domain)
            && domain.indexOf(ESCAPED_SLASH) !== domain.length - ESCAPED_SLASH.length
        );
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

            // `#@%#//scriptlet('')` has an empty name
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
            platform.type !== PlatformType.Os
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
                } else if (part.value === CHILD_COMBINATOR && hasContentSelector) {
                    ctx.addErrorFromNode(RULE_VALIDATION_MESSAGE.CONTENT_BEFORE_CHILD, part);
                    break;
                }
            }
        }
    }
}
