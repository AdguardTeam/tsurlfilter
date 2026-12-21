/* eslint-disable jsdoc/require-description-complete-sentence */
/* eslint-disable jsdoc/no-multi-asterisks */
/* eslint-disable max-len */
/**
 * @file Describes how to convert one {@link Rule} into one or many {@link DeclarativeRule}.
 *
 *      Heir classes                                        RuleConverter
 *
 *                            │                                         │
 *    *override layer*        │              *protected layer*          │              *private layer*
 *                            │                                         │
 *                            │                                         │
 * Subclasses should define   │    Converts a set of {@link Rule}│
 * the logic in this method.  │    into {@link DeclarativeRule} while   │
 *                            │    handling errors.                     │
 *  ┌─────────────────────┐   │   ┌───────────────────────────┐         │
 *  │                     │   │   │                           │         │
 *  │   public convert()  ├───┼──►│  protected convertRules() │         │
 *  │                     │   │   │                           │         │
 *  └─────────────────────┘   │   └─────────────┬─────────────┘         │
 *                            │                 │                       │
 *                            │                 │                       │
 *                            │   ┌─────────────▼─────────────┐         │
 *                            │   │                           │         │
 *                            │   │  protected convertRule()  ├─────────┼───────────────────────┐
 *                            │   │                           │         │                       │
 *                            │   └───────────────────────────┘         │                       │
 *                            │   Transforms a single                   │                       │
 *                            │   {@link Rule} into one.         │     ┌─────────────────▼────────────────────┐
 *                            │   or several {@link DeclarativeRule}    │     │                                      │
 *                            │                                         │  ┌──┤      private getAction()             │
 *                            │                                         │  │  │                                      │
 *                            │                                         │  │  └──────────────────────────────────────┘
 *                            │                                         │  │  Generates the action section
 *                            │                                         │  │  of a declarative rule.
 *                            │                                         │  │
 *                            │                                         │  │  ┌───────────────────────────────────────────┐
 *                            │                                         │  └──►                                           │
 *                            │                                         │     │         private getRedirectAction()       │
 *                            │                                         │     │    static getRemoveParamRedirectAction()  │
 *                            │                                         │     │       static getModifyHeadersAction()     │
 *                            │                                         │     │ static getRemovingCookieHeadersAction()   │
 *                            │                                         │     │      static getAddingCspHeadersAction()   │
 *                            │                                         │  ┌──┤ static getAddingPermissionsHeadersAction()│
 *                            │                                         │  │  └───────────────────────────────────────────┘
 *                            │                                         │  │  Modifier-specific methods. A distinct
 *                            │                                         │  │  section will be created for each modifier.
 *                            │                                         │  │
 *                            │                                         │  │  ┌─────────────────────────┐
 *                            │                                         │  └──►                         │
 *                            │                                         │     │  static getCondition()  │
 *                            │                                         │  ┌──┤                         │
 *                            │                                         │  │  └─────────────────────────┘
 *                            │                                         │  │  Generates the condition section
 *                            │                                         │  │  of a declarative rule.
 *                            │                                         │  │
 *                            │                                         │  │  ┌────────────────────────────────────┐
 *                            │                                         │  └──►                                    │
 *                            │                                         │     │  public Rule.getPriority()  │
 *                            │                                         │  ┌──┤                                    │
 *                            │                                         │  │  └────────────────────────────────────┘
 *                            │                                         │  │  Generates the priority of
 *                            │                                         │  │  a declarative rule.
 *                            │                                         │  │
 *                            │                                         │  │  ┌───────────────────────────────────────┐
 *                            │                                         │  └──►                                       │
 *                            │                                         │     │     static checkRuleApplication()     │
 *                            │                                         │  ┌──┤                                       │
 *                            │                                         │  │  └───────────────────────────────────────┘
 *                            │                                         │  │  After conversion, checks if the generated
 *                            │                                         │  │  declarative rule contains any unsupported
 *                            │                                         │  │  values.
 *                            │                                         │  │
 *                            │                                         │  │  ┌─────────────────────────────────────┐
 *                            │                                         │  └──►                                     │
 *                            │                                         │     │    static catchConversionError()    │
 *                            │               ┌─────────────────────────┼─────┤                                     │
 *                            │               │                         │     └─────────────────────────────────────┘
 *                            │   ┌───────────▼────────────────────┐    │     Handles errors during conversion.
 *                            │   │                                │    │
 *                            │   │ protected groupConvertedRules()│    │
 *                            │   │                                │    │
 *                            │   └────────────────────────────────┘    │
 *                            │                                         │
 *                            │   Groups converted declarative rules    │
 *                            │   using the provided grouper-functions. │
 *                            │                                         │
 *                            │   This method is optional and is not    │
 *                            │   used by all derived classes.          │
 *                            │                                         │
 */
/* eslint-enable jsdoc/require-description-complete-sentence */
/* eslint-enable jsdoc/no-multi-asterisks */
/* eslint-enable max-len */
import { RuleGenerator } from '@adguard/agtree/generator';
import {
    ADBLOCK_URL_SEPARATOR,
    ADBLOCK_URL_SEPARATOR_REGEX,
    ADBLOCK_URL_START,
    ADBLOCK_URL_START_REGEX,
    DomainUtils,
    RegExpUtils,
} from '@adguard/agtree/utils';
import { getRedirectFilename } from '@adguard/scriptlets/redirects';

import {
    CSP_HEADER_NAME,
    MASK_ANY_CHARACTER,
    MASK_NEGATE_CHARACTER,
    MASK_REGEX_RULE,
    PERMISSIONS_POLICY_HEADER_NAME,
} from '../constants';
import { POPULAR_TLDS } from '../constants/popular-tlds';
import {
    type DeclarativeRule,
    DomainType,
    type HeaderInfo,
    HeaderOperation,
    type ModifyHeaderInfo,
    type Redirect,
    ResourceType,
    type RuleAction,
    type RuleActionHeaders,
    RuleActionType,
    type RuleCondition,
} from '../declarative-rule';
import {
    type ConversionError,
    EmptyDomainsError,
    EmptyResourcesError,
    isConversionError,
    UnexpectedConversionError,
    UnrepresentableDomainsError,
    UnsupportedModifierError,
    UnsupportedRegexpError,
} from '../errors/conversion-errors';
import { ResourcesPathError } from '../errors/converter-options-errors';
import { re2Validator } from '../re2-regexp/re2-validator';
import { OPTION_NAMES } from '../rule/option-names';
import { type Rule } from '../rule/rule';
import { RuleDeclarativeValidator } from '../rule/rule-validator';
import { isWildcardTldDomain, WILDCARD_TLD } from '../utils/domain';
import { getErrorMessage } from '../utils/error';
import {
    encodeNonAscii,
    isRegexPattern,
    prepareASCII,
    removeSlashes,
    toASCII,
} from '../utils/string';

import { ActionKind, selectActionKinds } from './action-kind';
import { type ConvertedRules } from './converted-rules';

/**
 * @typedef {import('../errors/conversion-errors').UnsupportedModifierError} UnsupportedModifierError
 */

/**
 * Contains the generic logic for converting a {@link Rule} into a {@link DeclarativeRule}.
 *
 * Descendant classes can override the {@link RegularRuleConverter.convert}
 * method to add post-processing logic (e.g. grouping similar rules).
 *
 * Also descendant classes can use {@link RegularRuleConverter.convertRules},
 * {@link RegularRuleConverter.convertRule} and {@link RegularRuleConverter.groupConvertedRules}
 * methods, which contains the general logic of transformation and grouping of rules.
 */
export class RegularRuleConverter {
    /**
     * Resource types that are compatible with {@link RuleActionType.AllowAllRequests}.
     */
    private static readonly ALLOW_ALL_REQUEST_COMPATIBLE_RESOURCE_TYPES: Set<ResourceType> = new Set([
        ResourceType.MainFrame,
        ResourceType.SubFrame,
    ]);

    /**
     * Characters that have special meaning in Chrome DNR urlFilter syntax.
     * If a $removeparam param name contains any of these, we cannot safely
     * embed it as a urlFilter token and must skip the augmentation.
     */
    private static readonly URL_FILTER_SPECIAL_CHARS = /[|*^]/;

    /**
     * Pipe character used as a separator in $removeparam multi-value rules,
     * e.g. `$removeparam=utm_source|utm_medium`.
     */
    private static readonly PIPE_SEPARATOR = '|';

    /**
     * Separator between a host and a port in a URL.
     */
    private static readonly PORT_SEPARATOR = ':';

    /**
     * Pattern prefixes that target a specific domain.
     *
     * AdGuard matches the `$domain` modifier against the target hostname of
     * a document request when the pattern is not domain-specific, or when the
     * `$domain` list contains only excluded domains. This mirrors
     * `NetworkRule.matchDomainModifier()` and
     * `Pattern.isPatternDomainSpecific()` in `@adguard/tsurlfilter`.
     *
     * @see {@link https://github.com/AdguardTeam/tsurlfilter/blob/master/packages/tsurlfilter/src/rules/network-rule.ts | NetworkRule.matchDomainModifier()}
     * @see {@link https://github.com/AdguardTeam/tsurlfilter/blob/master/packages/tsurlfilter/src/rules/pattern.ts | Pattern.isPatternDomainSpecific()}
     */
    private static readonly DOMAIN_SPECIFIC_PATTERN_PREFIXES = [ADBLOCK_URL_START, 'http://', 'https:/', '://'];

    /**
     * Start of an anchored pattern: the `|` or `||` anchor and an optional
     * scheme. What follows it is the host and, after the first `/`, the path.
     */
    private static readonly ANCHORED_PATTERN_START = /^\|{1,2}(?:[a-z][a-z0-9+.-]*:\/\/)?/i;

    /**
     * String path to web accessible resources, relative to the extension root dir.
     * Should start with leading slash and end without trailing slash (`'/'`).
     */
    protected webAccessibleResourcesPath?: string;

    /**
     * Constructor of {@link RegularRuleConverter}.
     *
     * @param webAccessibleResourcesPath Path to web accessible resources.
     */
    constructor(webAccessibleResourcesPath?: string) {
        this.webAccessibleResourcesPath = webAccessibleResourcesPath;
    }

    /**
     * Converts a URL filter to an ASCII-only string.
     *
     * The hostname is converted to punycode, while the rest of the pattern is
     * percent-encoded: this is how DNR matches it against a request URL. An
     * explicit port belongs to the rest of the pattern, not to the hostname.
     *
     * The hostname is the leading part of the pattern after an optional domain
     * anchor, scheme and `*`/`*.` wildcard. A leading part without a dot is
     * percent-encoded as a path fragment, unless the pattern is anchored to a
     * domain or a scheme, where the hostname is guaranteed.
     *
     * @param pattern URL filter pattern.
     * @param isCaseSensitive Whether the pattern is matched case-sensitively.
     *
     * @returns URL filter pattern with non-ASCII characters converted.
     */
    private static prepareUrlFilter(pattern: string, isCaseSensitive: boolean): string {
        const domainAnchor = pattern.startsWith('||') ? '||' : '';
        let rest = pattern.substring(domainAnchor.length);

        const schemeMatch = /^(?:\|?[a-z*][a-z0-9+.*-]*)?:\/\//i.exec(rest);
        const scheme = schemeMatch ? schemeMatch[0] : '';
        rest = rest.substring(scheme.length);

        const authority = scheme ? rest.split(/[/\\?#^|]/, 1)[0] : '';
        const userinfo = authority.slice(0, authority.lastIndexOf('@') + 1);
        rest = rest.substring(userinfo.length);

        const wildcardMatch = /^\*\.?/.exec(rest);
        const wildcard = wildcardMatch ? wildcardMatch[0] : '';
        rest = rest.substring(wildcard.length);

        // A `*` inside an anchored hostname is a wildcard, not a separator, so
        // a pattern like `||foo*.пример.рф^` keeps the whole hostname. An
        // unanchored pattern has no hostname before the `*`: the leading part
        // is a path fragment there.
        const hasAnchor = domainAnchor !== '' || scheme !== '';
        const hostnameEndIndex = rest.search(hasAnchor ? /[\^/|?:#]/ : /[*^/|?:#]/);
        const hostname = hostnameEndIndex === -1 ? rest : rest.substring(0, hostnameEndIndex);
        const suffix = hostnameEndIndex === -1 ? '' : rest.substring(hostnameEndIndex);

        const isHostname = hasAnchor || /[.\u3002\uff0e\uff61]/.test(hostname);
        const preparedHostname = isHostname
            ? RegularRuleConverter.prepareHostname(hostname, isCaseSensitive)
            : encodeNonAscii(hostname);

        const prefix = `${domainAnchor}${scheme}${encodeNonAscii(userinfo)}${wildcard}`;
        return `${prefix}${preparedHostname}${encodeNonAscii(suffix)}`;
    }

    /**
     * Converts a hostname, possibly containing `*` wildcards, to ASCII.
     *
     * The parts between the wildcards are converted separately: punycode
     * cannot encode a `*`, so converting the whole string would fold it into a
     * label and the rule would never match.
     *
     * Browser IDNA mapping handles the case of literal Unicode hostnames.
     * Keep the existing case handling for ASCII and wildcard fragments.
     *
     * @param hostname Hostname with optional `*` wildcards.
     * @param isCaseSensitive Whether the pattern is matched case-sensitively.
     *
     * @returns ASCII hostname.
     */
    private static prepareHostname(hostname: string, isCaseSensitive: boolean): string {
        // A wildcard TLD follows complete labels. Keep wildcards within a
        // label on the existing fragment conversion path.
        const ascii = hostname.endsWith('.*')
            ? `${DomainUtils.toAsciiHostname(hostname.slice(0, -2))}.*`
            : DomainUtils.toAsciiHostname(hostname);
        const prepared = isCaseSensitive ? ascii : ascii.toLowerCase();

        return prepared
            .split('*')
            .map((part) => (part === '' ? part : prepareASCII(part)))
            .join('*');
    }

    /**
     * Expands wildcard TLD domain into concrete popular TLD domains.
     *
     * @param domain Wildcard TLD domain.
     *
     * @returns Expanded domain list.
     */
    private static expandWildcardTldDomain(domain: string): string[] {
        const domainPrefix = domain.slice(0, -WILDCARD_TLD.length);

        return POPULAR_TLDS.map((tld) => `${domainPrefix}.${tld}`);
    }

    /**
     * Checks whether a domain from a network rule modifier can be represented
     * in a DNR condition.
     *
     * @param domain Domain to check.
     *
     * @returns `true` if DNR supports the domain.
     */
    private static isRepresentableDomain(domain: string): boolean {
        return !isRegexPattern(domain)
            && (
                !domain.includes(MASK_ANY_CHARACTER)
                || isWildcardTldDomain(domain)
            );
    }

    /**
     * Compiles `$to` wildcard fragments in the same way as MV2, without
     * changing the written values used for rule identity.
     *
     * @param domain Written `$to` value.
     *
     * @returns Matching value, or the unchanged value if a fragment is unsafe.
     */
    private static normalizeToMatchingDomain(domain: string): string {
        if (isRegexPattern(domain) || !domain.includes(MASK_ANY_CHARACTER)) {
            return domain;
        }

        const parts: string[] = [];
        for (const label of domain.split(/([*.\u3002\uff0e\uff61])/u)) {
            if (label === MASK_ANY_CHARACTER) {
                parts.push(label);
            } else if (/^[.\u3002\uff0e\uff61]$/u.test(label)) {
                parts.push('.');
            } else {
                // A fragment is not a hostname: avoid IPv4 parsing for numeric labels.
                const suffix = '.invalid';
                const ascii = DomainUtils.toAsciiHostname(`${label}${suffix}`).slice(0, -suffix.length);
                if (/[^\p{ASCII}]/u.test(ascii)) {
                    return domain;
                }
                parts.push(ascii);
            }
        }

        return parts.join('').toLowerCase();
    }

    /**
     * Checks a compiled `$to` value before expansion into DNR domains.
     *
     * @param domain Matching `$to` value.
     *
     * @returns Whether the value is representable.
     */
    private static isRepresentableToDomain(domain: string): boolean {
        return !(domain.includes(MASK_ANY_CHARACTER) && /[^\p{ASCII}]/u.test(domain))
            && RegularRuleConverter.isRepresentableDomain(domain);
    }

    /**
     * Checks every matching `$to` value for representability.
     *
     * @param domains Written `$to` values.
     *
     * @returns Whether every value is representable.
     */
    private static areToDomainsRepresentable(domains: string[] | null): boolean {
        return domains?.every((domain) => RegularRuleConverter.isRepresentableToDomain(
            RegularRuleConverter.normalizeToMatchingDomain(domain),
        )) ?? true;
    }

    /**
     * Prepares `$to` values without converting unsafe wildcard fragments separately.
     *
     * @param domains Written `$to` values.
     *
     * @returns Domains for a DNR condition.
     */
    private static prepareToDeclarativeDomains(domains: string[] | null): string[] {
        const matchingDomains = domains?.map(RegularRuleConverter.normalizeToMatchingDomain)
            .filter(RegularRuleConverter.isRepresentableToDomain) ?? [];
        return RegularRuleConverter.prepareDeclarativeDomains(matchingDomains);
    }

    /**
     * Prepares domains for DNR condition arrays.
     *
     * Regex and non-TLD wildcard domains are not representable in DNR and are
     * dropped; wildcard TLD domains (e.g. `example.*`) are expanded to the
     * popular TLD list.
     *
     * Literal Unicode domains use browser IDNA mapping before lowercasing.
     * Remaining entries are converted to ASCII after lowercasing, and
     * duplicates are removed for DNR conditions and CSP comparisons.
     *
     * A permitted `$to` list that loses every entry has no DNR form either:
     * {@link RegularRuleConverter.checkRuleApplication} rejects such a rule
     * instead of letting it match every request.
     *
     * @param domains Domains from network rule modifier.
     *
     * @returns Lowercased ASCII-only unique domains supported by DNR.
     */
    private static prepareDeclarativeDomains(domains: string[] | null | undefined): string[] {
        const expandedDomains = domains?.flatMap((domain) => {
            if (!RegularRuleConverter.isRepresentableDomain(domain)) {
                return [];
            }

            if (isWildcardTldDomain(domain)) {
                return RegularRuleConverter.expandWildcardTldDomain(domain);
            }

            return [domain];
        }) ?? [];

        const normalized = expandedDomains.map((domain) => DomainUtils.toAsciiHostname(domain).toLowerCase());
        return [...new Set(toASCII(normalized))];
    }

    /**
     * Checks whether all domain conditions can be represented in DNR.
     *
     * A port cannot appear in a DNR domain list, so a `$domain` entry written
     * as `example.com:8080` is not a domain which drops a part of the
     * condition: it has no valid declarative form at all.
     *
     * @param rule Source rule.
     *
     * @returns `true` if conversion does not drop any domain condition.
     */
    public static areDomainConditionsRepresentable(rule: Rule): boolean {
        const domainLists = [
            rule.permittedDomains,
            rule.restrictedDomains,
            rule.denyAllowDomains,
        ];

        const toLists = [rule.permittedToDomains, rule.restrictedToDomains];
        return domainLists.every((domains) => domains?.every((domain) => (
            RegularRuleConverter.isRepresentableDomain(domain)
            && !domain.includes(RegularRuleConverter.PORT_SEPARATOR)
        )) ?? true) && toLists.every((domains) => domains?.every((domain) => {
            const matching = RegularRuleConverter.normalizeToMatchingDomain(domain);
            return RegularRuleConverter.isRepresentableToDomain(matching)
                && !matching.includes(RegularRuleConverter.PORT_SEPARATOR);
        }) ?? true);
    }

    /**
     * Checks whether a condition keeps every restriction of the rule.
     *
     * {@link RegularRuleConverter.getCondition} stores one inclusion list per
     * field, so a rule which combines an inclusion with an exclusion in the
     * same field loses the inclusion: `$csp,script,~image` keeps only `~image`.
     * A CSP exception would then cancel more than written, so it must not be
     * applied.
     *
     * @param rule Source rule.
     *
     * @returns `true` if the condition keeps all restrictions of the rule.
     */
    public static areConditionRestrictionsRepresentable(rule: Rule): boolean {
        const hasPermittedResourceTypes = rule.permittedResourceTypes.length !== 0;
        const hasRestrictedResourceTypes = rule.restrictedResourceTypes.length !== 0;

        return !(hasPermittedResourceTypes && hasRestrictedResourceTypes);
    }

    /**
     * Checks whether every domain from a network rule modifier can be
     * represented in a DNR condition.
     *
     * @param domains Domains from network rule modifier.
     *
     * @returns `true` if every domain is supported by DNR.
     */
    private static areDomainsRepresentable(domains: string[] | null | undefined): boolean {
        return domains?.every((domain) => RegularRuleConverter.isRepresentableDomain(domain)) ?? true;
    }

    /**
     * Checks whether a `$to` list contains a regexp value that DNR cannot
     * represent.
     *
     * A non-TLD wildcard value such as `foo*` or `*.example.com` matches no
     * host in MV2, so dropping it does not change the matched requests. A
     * regexp value can match a host, so DNR must not drop it silently.
     *
     * @param domains `$to` domains from a network rule.
     *
     * @returns `true` if the list contains a regexp value DNR drops.
     */
    private static hasUnrepresentableToRegexp(domains: string[] | null | undefined): boolean {
        return domains?.some((domain) => isRegexPattern(domain)) ?? false;
    }

    /**
     * Checks if {@link Rule} can be converted to {@link RuleActionType.AllowAllRequests}.
     *
     * @param rule {@link Rule} to check.
     *
     * @returns Is rule compatible with {@link RuleActionType.AllowAllRequests}.
     */
    private static isCompatibleWithAllowAllRequests(rule: Rule): boolean {
        const types = rule.permittedResourceTypes;

        if (types.some((type) => !RegularRuleConverter.ALLOW_ALL_REQUEST_COMPATIBLE_RESOURCE_TYPES.has(type))) {
            return false;
        }

        return true;
    }

    /**
     * Retrieves the redirect action for the provided {@link Rule}.
     *
     * @param rule {@link Rule} to get action for.
     *
     * @returns Redirect action, which describes where and how the request should be redirected.
     *
     * @throws Error {@link ResourcesPathError} when a network rule has
     * a `$redirect` modifier and no path to web-accessible resources is specified.
     */
    private getRedirectAction(rule: Rule): Redirect | null {
        if (!rule.isModifierEnabled(OPTION_NAMES.REDIRECT)) {
            return null;
        }

        const value = rule.advancedModifierValue;
        if (!value) {
            return null;
        }

        const resourcesPath = this.webAccessibleResourcesPath;
        if (!resourcesPath) {
            throw new ResourcesPathError('Empty web accessible resources path');
        }

        const filename = getRedirectFilename(value);
        return {
            extensionPath: `${resourcesPath}/${filename}`,
        };
    }

    /**
     * Returns a redirect action for a `$removeparam` rule.
     *
     * A value-less `$removeparam` (e.g. `||example.org^$removeparam`) removes
     * the whole query string via `transform.query: ''`.
     *
     * Pipe-separated values (e.g. `utm_source|utm_medium`) are
     * split into individual `removeParams` entries.
     *
     * In case if a param is an encoded URI, it is decoded first:
     * https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3014.
     *
     * @param rule {@link Rule} to get action for.
     *
     * @returns Redirect action, or `null` if the rule does not have a
     * `$removeparam` modifier.
     *
     * @throws {UnsupportedModifierError} If a param value cannot be URI-decoded.
     */
    private static getRemoveParamRedirectAction(rule: Rule): Redirect | null {
        if (!rule.isModifierEnabled(OPTION_NAMES.REMOVEPARAM)) {
            return null;
        }

        const value = rule.advancedModifierValue;

        // Value-less `$removeparam` — remove all query parameters.
        // `Rule` stores such a value as `''`; `null` is not expected here,
        // but is handled the same way defensively: a `$removeparam` rule must
        // never silently degrade into a plain blocking rule.
        // See https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3602.
        if (!value) {
            return { transform: { query: '' } };
        }

        // Split on pipe to support multiple param names in a single rule.
        // If any segment contains invalid percent-encoding, decoding throws;
        // report it as a conversion error so that the rule is skipped instead
        // of being converted into a blocking rule.
        let removeParams: string[];
        try {
            removeParams = value
                .split(RegularRuleConverter.PIPE_SEPARATOR)
                .map((p) => decodeURIComponent(p));
        } catch {
            throw new UnsupportedModifierError(
                'Network rule with $removeparam modifier contains value that cannot be decoded',
                rule,
            );
        }

        return {
            transform: {
                queryTransform: { removeParams },
            },
        };
    }

    /**
     * Builds a param-aware urlFilter token for a $removeparam rule.
     *
     * For a rule like `$removeparam=utm_source` this method
     * returns the string `^utm_source=` where the caret acts
     * as a DNR separator matching query delimiters.
     *
     * Returns `null` when augmentation should be skipped:
     * - empty or null param value (strip-all-params rule).
     * - negation (`~param`).
     * - regex (`/pattern/`).
     * - pipe-separated values (`a|b`) — cannot generate a single token.
     * - whitespace-only param name.
     * - value cannot be URI-decoded.
     * - param name contains urlFilter special characters (`|`, `*`, `^`).
     *
     * Non-ASCII characters in the param name are percent-encoded, because
     * the token is matched against a url where they are encoded as well.
     *
     * @param rule Rule with $removeparam modifier enabled.
     *
     * @returns A urlFilter token string, or null if augmentation should be skipped.
     */
    private static getRemoveParamToken(rule: Rule): string | null {
        const value = rule.advancedModifierValue;

        // Skip augmentation for strip-all, negation, regex, and pipe-separated params.
        if (
            !value
            || value.startsWith(MASK_NEGATE_CHARACTER)
            || value.startsWith(MASK_REGEX_RULE)
            || value.includes(RegularRuleConverter.PIPE_SEPARATOR)
        ) {
            return null;
        }

        let decoded: string;
        try {
            decoded = decodeURIComponent(value);
        } catch {
            return null;
        }

        // Whitespace-only param names cannot form a useful urlFilter token.
        if (!decoded || decoded.trim() === '') {
            return null;
        }

        // If the decoded param name contains urlFilter special characters,
        // we cannot safely embed it — fall back to non-augmented behavior.
        if (RegularRuleConverter.URL_FILTER_SPECIAL_CHARS.test(decoded)) {
            return null;
        }

        // The token is matched against the url, where non-ASCII characters are percent-encoded.
        return `^${encodeNonAscii(decoded)}=`;
    }

    /**
     * Returns rule modify headers action.
     *
     * @param rule {@link Rule} to get action for.
     *
     * @returns Modify headers action, which describes which
     * headers should be changed: added, set or deleted.
     */
    private static getModifyHeadersAction(rule: Rule): RuleActionHeaders | null {
        if (!rule.isModifierEnabled(OPTION_NAMES.REMOVEHEADER)) {
            return null;
        }

        const removeRequestHeader = rule.getApplicableHeaderName(true);
        if (removeRequestHeader) {
            return {
                requestHeaders: [{
                    header: removeRequestHeader,
                    operation: HeaderOperation.Remove,
                }],
            };
        }

        const removeResponseHeader = rule.getApplicableHeaderName(false);
        if (removeResponseHeader) {
            return {
                responseHeaders: [{
                    header: removeResponseHeader,
                    operation: HeaderOperation.Remove,
                }],
            };
        }

        return null;
    }

    /**
     * Returns rule modify headers action with removing Cookie headers from response and request.
     *
     * @param rule {@link Rule} to get action for.
     *
     * @returns Add headers action, which describes which headers should be added.
     */
    private static getRemovingCookieHeadersAction(rule: Rule): RuleActionHeaders | null {
        if (!rule.isModifierEnabled(OPTION_NAMES.COOKIE)) {
            return null;
        }

        return {
            responseHeaders: [{
                operation: HeaderOperation.Remove,
                header: 'Set-Cookie',
            }],
            requestHeaders: [{
                operation: HeaderOperation.Remove,
                header: 'Cookie',
            }],
        };
    }

    /**
     * Returns rule modify headers action with adding CSP headers to response.
     *
     * @param rule {@link Rule} to get action for.
     *
     * @returns Add headers action, which describes what headers should be added.
     */
    private static getAddingCspHeadersAction(rule: Rule): ModifyHeaderInfo | null {
        if (!rule.isModifierEnabled(OPTION_NAMES.CSP)) {
            return null;
        }

        const cspHeaderValue = rule.cspDirective;
        if (!cspHeaderValue) {
            return null;
        }

        return {
            operation: HeaderOperation.Append,
            header: CSP_HEADER_NAME,
            value: cspHeaderValue,
        };
    }

    /**
     * Returns rule modify headers action with adding Permissions headers to response.
     *
     * @param rule {@link Rule} to get action for.
     *
     * @returns Add headers action, which describes what headers should be added.
     */
    private static getAddingPermissionsHeadersAction(rule: Rule): ModifyHeaderInfo | null {
        if (!rule.isModifierEnabled(OPTION_NAMES.PERMISSIONS)) {
            return null;
        }

        const permissionsHeaderValue = rule.advancedModifierValue;
        if (!permissionsHeaderValue) {
            return null;
        }

        return {
            operation: HeaderOperation.Append,
            header: PERMISSIONS_POLICY_HEADER_NAME,
            value: permissionsHeaderValue,
        };
    }

    /**
     * Retrieves the action for the provided {@link Rule}.
     *
     * @param rule {@link Rule} to get action for.
     *
     * @returns The action of a rule that describes what should be done with the request.
     *
     * @throws Error {@link ResourcesPathError} when specified an empty path to the web accessible resources.
     * @throws Error {@link UnsupportedModifierError} when a `$removeparam` value cannot be URI-decoded.
     */
    private getAction(rule: Rule): RuleAction {
        const kinds = selectActionKinds(rule);

        for (let i = 0; i < kinds.length; i += 1) {
            const action = this.buildAction(rule, kinds[i]);
            if (action) {
                return action;
            }
        }

        return { type: RuleActionType.Block };
    }

    /**
     * Builds the action of the given kind for a rule.
     *
     * @param rule {@link Rule} to build an action for.
     * @param kind Action kind to build.
     *
     * @returns Action or `null` when the modifier cannot produce it, so the
     * next kind in {@link selectActionKinds} is used.
     */
    private buildAction(rule: Rule, kind: ActionKind): RuleAction | null {
        switch (kind) {
            case ActionKind.Allow: {
                if (rule.isFilteringDisabled() && RegularRuleConverter.isCompatibleWithAllowAllRequests(rule)) {
                    return { type: RuleActionType.AllowAllRequests };
                }

                return { type: RuleActionType.Allow };
            }
            case ActionKind.Redirect: {
                const redirectAction = this.getRedirectAction(rule);

                return redirectAction
                    ? { type: RuleActionType.Redirect, redirect: redirectAction }
                    : null;
            }
            case ActionKind.RemoveParamRedirect: {
                const removeParamRedirectAction = RegularRuleConverter.getRemoveParamRedirectAction(rule);

                return removeParamRedirectAction
                    ? { type: RuleActionType.Redirect, redirect: removeParamRedirectAction }
                    : null;
            }
            case ActionKind.RemoveHeader: {
                const modifyHeadersAction = RegularRuleConverter.getModifyHeadersAction(rule);

                if (modifyHeadersAction?.requestHeaders) {
                    return {
                        type: RuleActionType.ModifyHeaders,
                        requestHeaders: modifyHeadersAction.requestHeaders,
                    };
                }

                if (modifyHeadersAction?.responseHeaders) {
                    return {
                        type: RuleActionType.ModifyHeaders,
                        responseHeaders: modifyHeadersAction.responseHeaders,
                    };
                }

                return null;
            }
            case ActionKind.Csp: {
                const headersAction = RegularRuleConverter.getAddingCspHeadersAction(rule);

                return headersAction
                    ? { type: RuleActionType.ModifyHeaders, responseHeaders: [headersAction] }
                    : null;
            }
            case ActionKind.Permissions: {
                const headersAction = RegularRuleConverter.getAddingPermissionsHeadersAction(rule);

                return headersAction
                    ? { type: RuleActionType.ModifyHeaders, responseHeaders: [headersAction] }
                    : null;
            }
            case ActionKind.Cookie: {
                const removeCookieHeaders = RegularRuleConverter.getRemovingCookieHeadersAction(rule);
                if (!removeCookieHeaders) {
                    return null;
                }

                const { responseHeaders, requestHeaders } = removeCookieHeaders;

                return {
                    type: RuleActionType.ModifyHeaders,
                    responseHeaders,
                    requestHeaders,
                };
            }
            case ActionKind.Block: {
                return { type: RuleActionType.Block };
            }
            default: {
                // A new action kind must be handled explicitly instead of
                // silently becoming a blocking rule.
                const unknownKind: never = kind;

                throw new Error(`Unhandled action kind: ${unknownKind as string}`);
            }
        }
    }

    /**
     * Retrieves the condition for the provided {@link Rule}.
     *
     * @param rule {@link Rule} to get condition for.
     * @param useRemoveParamRegex Whether to use a regexp for eligible named parameter removal.
     *
     * @returns A rule condition that describes to which request the declarative rule should be applied.
     */
    public static getCondition(rule: Rule, useRemoveParamRegex = true): RuleCondition {
        const condition: RuleCondition = {};

        // set `urlFilter` or `regexFilter` depending on the pattern type
        const { pattern } = rule;
        if (pattern) {
            if (rule.isRegexRule()) {
                condition.regexFilter = prepareASCII(removeSlashes(pattern));
            } else {
                // A pattern beginning with ||* is not allowed. Use * instead.
                const patternWithoutVerticals = pattern.startsWith('||*')
                    ? pattern.substring(2)
                    : pattern;
                condition.urlFilter = RegularRuleConverter.prepareUrlFilter(
                    patternWithoutVerticals,
                    rule.isModifierEnabled(OPTION_NAMES.MATCH_CASE),
                );
            }
        }

        // For $removeparam rules with a specific named parameter, add
        // a parameter-aware URL condition that stops matching after removal.
        // This enables Chrome DNR to chain multiple redirect hops,
        // stripping one parameter per hop until all are removed.
        if (rule.isModifierEnabled(OPTION_NAMES.REMOVEPARAM)) {
            const paramToken = RegularRuleConverter.getRemoveParamToken(rule);
            if (paramToken !== null) {
                if (condition.urlFilter) {
                    const prefix = condition.urlFilter.slice(0, -ADBLOCK_URL_SEPARATOR.length);
                    const hasDomainAnchor = prefix.startsWith(ADBLOCK_URL_START);
                    const authority = hasDomainAnchor ? prefix.slice(ADBLOCK_URL_START.length).split('/')[0] : '';
                    // The trailing separator can take the query delimiter only when the pattern ends
                    // inside the path. After a bare host it matches the `/` or the port colon,
                    // so the native URL filter already finds the first parameter there.
                    const hasPath = prefix.replace(RegularRuleConverter.ANCHORED_PATTERN_START, '').includes('/');
                    if (
                        useRemoveParamRegex
                        && condition.urlFilter.endsWith(ADBLOCK_URL_SEPARATOR)
                        && prefix.startsWith('|')
                        && hasPath
                        && !/[*?#^]/.test(prefix)
                        && (!hasDomainAnchor || (authority.length > 0 && !authority.includes('@')))
                    ) {
                        // Share the trailing separator with the query delimiter when the parameter is first.
                        // Anchoring keeps this delimiter at the actual query boundary.
                        // Unanchored patterns can match inside the query and retain native URL-filter matching.
                        // Patterns without a path keep it too: a filter list has thousands of them,
                        // and DNR allows only 1000 regexp rules.
                        const patternRegexp = RegExpUtils.patternToRegexp(condition.urlFilter);
                        let prefixRegexp = patternRegexp.slice(0, -ADBLOCK_URL_SEPARATOR_REGEX.length);
                        if (hasDomainAnchor) {
                            // Domain anchors start at the parsed host, after any credentials, on any URL scheme.
                            prefixRegexp = prefixRegexp.replace(
                                ADBLOCK_URL_START_REGEX,
                                '^[a-z][a-z0-9+.-]*://(?:[^[:^ascii:]/?#@]*@)?(?:[^[:^ascii:]/?#@]*\\.)?',
                            );
                        }
                        const paramRegexp = RegExpUtils.patternToRegexp(paramToken);
                        const paramNameRegexp = paramRegexp.slice(ADBLOCK_URL_SEPARATOR_REGEX.length);
                        // DNR matches ASCII-serialized URLs. Bound classes to ASCII to keep RE2 compilation small.
                        const pathSeparator = '[^[:^ascii:] a-zA-Z0-9.%_?#-]';
                        const pathTail = `(?:${pathSeparator}[^[:^ascii:]?#]*)?`;
                        condition.regexFilter = `${prefixRegexp}${pathTail}`
                            + `\\?(?:[^[:^ascii:]#]*&)?${paramNameRegexp}`;
                        delete condition.urlFilter;
                    } else {
                        condition.urlFilter += `*${paramToken}`;
                    }
                } else if (!condition.regexFilter) {
                    condition.urlFilter = paramToken;
                }
            }
        }

        // set `domainType`
        if (rule.isModifierEnabled(OPTION_NAMES.THIRD_PARTY)) {
            condition.domainType = DomainType.ThirdParty;
        } else if (rule.isModifierDisabled(OPTION_NAMES.THIRD_PARTY)) {
            condition.domainType = DomainType.FirstParty;
        }

        // set `initiatorDomains` and `excludedInitiatorDomains`
        const permittedDomains = RegularRuleConverter.prepareDeclarativeDomains(rule.permittedDomains);
        const excludedDomains = RegularRuleConverter.prepareDeclarativeDomains(rule.restrictedDomains);
        const excludedDomainsSet = new Set(excludedDomains);
        const initiatorDomains = permittedDomains.filter((domain) => !excludedDomainsSet.has(domain));

        if (initiatorDomains.length > 0) {
            condition.initiatorDomains = initiatorDomains;
        } else if (permittedDomains.length > 0) {
            // DNR gives `excludedInitiatorDomains` precedence over
            // `initiatorDomains`, so keeping the overlap makes the rule match
            // nothing. Dropping the last permitted entry would make the rule
            // match every initiator except the excluded ones.
            condition.initiatorDomains = permittedDomains;
        }

        if (excludedDomains.length > 0) {
            condition.excludedInitiatorDomains = excludedDomains;
        }

        // set `requestDomains`
        // A permitted `$to` list narrows the condition together with a negated
        // one, as in MV2: `$to=a.com|~b.a.com` applies to `a.com` and its
        // subdomains, except `b.a.com`. A permitted bare `*` means no
        // restriction; see AG-62981.
        const permittedToDomains = !rule.permittedToDomains?.includes(MASK_ANY_CHARACTER)
            ? RegularRuleConverter.prepareToDeclarativeDomains(rule.permittedToDomains)
            : [];
        if (permittedToDomains.length > 0) {
            condition.requestDomains = permittedToDomains;
        }

        // Can be specified `$to` or `$denyallow`, but not together.
        const denyAllowDomains = RegularRuleConverter.prepareDeclarativeDomains(rule.denyAllowDomains);
        const restrictedToDomains = RegularRuleConverter.prepareToDeclarativeDomains(rule.restrictedToDomains);

        // set `excludedRequestDomains`
        if (denyAllowDomains.length !== 0) {
            condition.excludedRequestDomains = denyAllowDomains;
        } else if (restrictedToDomains.length !== 0) {
            condition.excludedRequestDomains = restrictedToDomains;
        }

        // set `excludedResourceTypes`
        const { restrictedResourceTypes } = rule;
        const hasExcludedResourceTypes = restrictedResourceTypes.length !== 0;
        if (hasExcludedResourceTypes) {
            // Shallow copy to drop reference linking (elements are primitive enum values)
            condition.excludedResourceTypes = [...restrictedResourceTypes];

            /**
             * By default, we do not block the requests that
             * are loaded in the browser tab ({@link ResourceType.MainFrame}).
             */
            if (!condition.excludedResourceTypes.includes(ResourceType.MainFrame)) {
                condition.excludedResourceTypes.push(ResourceType.MainFrame);
            }
        }

        // set `resourceTypes`
        const { permittedResourceTypes } = rule;
        if (!hasExcludedResourceTypes && permittedResourceTypes.length !== 0) {
            condition.resourceTypes = permittedResourceTypes;
        }

        // set `requestMethods`
        const { permittedMethods } = rule;
        if (permittedMethods && permittedMethods.length !== 0) {
            condition.requestMethods = permittedMethods;
        }

        // set `excludedRequestMethods`
        const { restrictedMethods } = rule;
        if (restrictedMethods && restrictedMethods.length !== 0) {
            condition.excludedRequestMethods = restrictedMethods;
        }

        /**
         * Set `isUrlFilterCaseSensitive` if the `$match-case` modifier is specified,
         * because by default this option is false, so no need to specify it everywhere.
         */
        if (rule.isModifierEnabled(OPTION_NAMES.MATCH_CASE)) {
            condition.isUrlFilterCaseSensitive = true;
        }

        /**
         * Adds the {@link ResourceType.MainFrame} to the `resourceTypes`
         * if the popup modifier is enabled. Popup rules apply only
         * to document requests, so adding {@link ResourceType.MainFrame}
         * ensures the rules are correctly applied.
         */
        if (rule.isModifierEnabled(OPTION_NAMES.POPUP)) {
            condition.resourceTypes = condition.resourceTypes || [];
            if (!condition.resourceTypes.includes(ResourceType.MainFrame)) {
                condition.resourceTypes.push(ResourceType.MainFrame);
            }
        }

        const emptyResourceTypes = !condition.resourceTypes && !condition.excludedResourceTypes;
        if (emptyResourceTypes) {
            /**
             * Here we need to set {@link ResourceType.MainFrame} to apply to document requests
             * as well (because by default it applies to all requests except document).
             * And if we specify {@link ResourceType.MainFrame}, then we also need to specify all
             * other types, so that it works not only for document requests, but
             * also for all other types of requests.
             */
            const shouldMatchAllResourcesTypes = rule.isModifierEnabled(OPTION_NAMES.REMOVEHEADER)
                || rule.isModifierEnabled(OPTION_NAMES.CSP)
                || rule.isModifierEnabled(OPTION_NAMES.COOKIE)
                || rule.isModifierEnabled(OPTION_NAMES.TO)
                || rule.isModifierEnabled(OPTION_NAMES.METHOD)
                // `$urltransform` rules without content-type modifiers apply to
                // every request type, including document navigations, so the
                // full list must be set explicitly.
                || rule.isModifierEnabled(OPTION_NAMES.URLTRANSFORM);

            /**
             * `$permissions` and `$removeparam` modifiers must be applied only to `document` content-type
             * ({@link ResourceType.MainFrame} and {@link ResourceType.SubFrame}) if they don't have resource types.
             */
            const shouldMatchOnlyDocument = rule.isModifierEnabled(OPTION_NAMES.REMOVEPARAM)
                || rule.isModifierEnabled(OPTION_NAMES.PERMISSIONS);

            if (shouldMatchAllResourcesTypes) {
                condition.resourceTypes = [
                    ResourceType.MainFrame,
                    ResourceType.SubFrame,
                    ResourceType.Stylesheet,
                    ResourceType.Script,
                    ResourceType.Image,
                    ResourceType.Font,
                    ResourceType.Object,
                    ResourceType.XmlHttpRequest,
                    ResourceType.Ping,
                    ResourceType.CspReport,
                    ResourceType.Media,
                    ResourceType.WebSocket,
                    ResourceType.WebTransport,
                    ResourceType.WebBundle,
                    ResourceType.Other,
                ];
            } else if (shouldMatchOnlyDocument) {
                condition.resourceTypes = [ResourceType.MainFrame, ResourceType.SubFrame];
            }
        }

        // set response headers
        if (rule.isModifierEnabled(OPTION_NAMES.HEADER)) {
            const headerModifierMatcher = rule.headerMatcher;
            if (headerModifierMatcher) {
                const headerInfo: HeaderInfo = { header: headerModifierMatcher.header };

                // Add values array if a value pattern is specified and is not a regex
                // DNR does not support regex in the header info values field
                // as of 14 November 2025 https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-HeaderInfo
                const { value } = headerModifierMatcher;
                if (typeof value === 'string' && !headerModifierMatcher.isRegExp) {
                    headerInfo.values = [value];
                }

                condition.responseHeaders = [headerInfo];
            }
        }

        return condition;
    }

    /**
     * Converts the {@link Rule} into a {@link DeclarativeRule}.
     *
     * @param id Rule ID.
     * @param rule {@link Rule} to convert.
     *
     * @returns Converted {@link DeclarativeRule}.
     *
     * @throws An {@link UnsupportedModifierError} if the network rule contains an unsupported modifier
     * OR an {@link EmptyResourcesError} if there is empty resources in the rule
     * OR an {@link UnsupportedRegexpError} if regexp is not supported in the RE2 syntax.
     * OR a {@link ResourcesPathError} when specified an empty path to the web accessible resources.
     */
    protected async convertRule(
        id: number,
        rule: Rule,
    ): Promise<DeclarativeRule> {
        // Build declarative rule
        const declarativeRule: DeclarativeRule = {
            id,
            action: this.getAction(rule),
            condition: RegularRuleConverter.getCondition(rule),
        };

        // Set calculated priority
        declarativeRule.priority = rule.priority;

        // Validate created declarative rule and throw error if not valid
        let conversionErr = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
        if (
            conversionErr instanceof UnsupportedRegexpError
            && !rule.isRegexRule()
            && rule.isModifierEnabled(OPTION_NAMES.REMOVEPARAM)
        ) {
            // Preserve native URL-filter matching when the generated parameter-aware regexp is unsupported.
            declarativeRule.condition = RegularRuleConverter.getCondition(rule, false);
            conversionErr = await RegularRuleConverter.checkRuleApplication(rule, declarativeRule);
        }
        if (conversionErr) {
            throw conversionErr;
        }

        return declarativeRule;
    }

    /**
     * Checks whether {@link convertRules} builds the additional `main_frame`
     * rule for a rule, see {@link buildTargetDomainRule}.
     *
     * @param rule Source {@link Rule}.
     *
     * @returns `true` if the additional rule is built.
     */
    public static hasTargetDomainRule(rule: Rule): boolean {
        return RegularRuleConverter.getTargetDomainCondition(rule, {
            id: 0,
            action: { type: RuleActionType.Block },
            condition: RegularRuleConverter.getCondition(rule),
        }) !== null;
    }

    /**
     * Builds the additional `main_frame` rule when the `$domain` modifier
     * must also match the target hostname of a document request.
     *
     * Chrome matches `initiatorDomains` against the request initiator only,
     * and a document request started by the browser (new tab page, address
     * bar, bookmark, reload) has no initiator. AdGuard matches `$domain`
     * against the target hostname for document requests when the pattern is
     * not domain-specific, or when the `$domain` list contains only excluded
     * domains, so the additional rule keeps the same behavior.
     *
     * @param rule Source {@link Rule}.
     * @param declarativeRule Converted {@link DeclarativeRule}.
     * @param usedIds Set with already used IDs to exclude duplications in IDs.
     *
     * @returns Additional {@link DeclarativeRule}, or `null` when the
     * additional rule is not needed.
     */
    private static buildTargetDomainRule(
        rule: Rule,
        declarativeRule: DeclarativeRule,
        usedIds: Set<number>,
    ): DeclarativeRule | null {
        const targetDomainCondition = RegularRuleConverter.getTargetDomainCondition(rule, declarativeRule);

        if (!targetDomainCondition) {
            return null;
        }

        return {
            id: RegularRuleConverter.generateId(rule, usedIds),
            action: JSON.parse(JSON.stringify(declarativeRule.action)) as RuleAction,
            condition: targetDomainCondition,
            priority: declarativeRule.priority,
        };
    }

    /**
     * Builds the condition of the additional `main_frame` rule that matches
     * the `$domain` modifier against the request URL hostname.
     *
     * Note: for a `$domain` list with only excluded domains, the original
     * rule still matches a browser-initiated document request to an excluded
     * domain, because DNR has no condition for a missing initiator. AdGuard
     * does not match that request.
     *
     * @param rule Source {@link Rule}.
     * @param declarativeRule Converted {@link DeclarativeRule}.
     *
     * @returns Condition for the additional rule, or `null` when the
     * additional rule is not needed.
     */
    private static getTargetDomainCondition(
        rule: Rule,
        declarativeRule: DeclarativeRule,
    ): RuleCondition | null {
        /**
         * DNR cannot express "first party or no initiator". Chrome treats a
         * request without an initiator as third-party, while MV2 treats it as
         * first-party, so the additional rule would widen a `$third-party`
         * or a `$~third-party` rule. Skip it in this case.
         */
        if (declarativeRule.condition.domainType) {
            return null;
        }

        const permittedDomains = declarativeRule.condition.initiatorDomains ?? [];
        const excludedDomains = declarativeRule.condition.excludedInitiatorDomains ?? [];

        if (permittedDomains.length === 0 && excludedDomains.length === 0) {
            return null;
        }

        /**
         * Every domain condition must be fully representable in the
         * additional rule. Otherwise it would drop a constraint that the
         * source rule has and match requests the source rule does not.
         */
        if (
            !RegularRuleConverter.areDomainsRepresentable(rule.permittedDomains)
            || !RegularRuleConverter.areDomainsRepresentable(rule.restrictedDomains)
            || !RegularRuleConverter.areToDomainsRepresentable(rule.permittedToDomains)
            || !RegularRuleConverter.areToDomainsRepresentable(rule.restrictedToDomains)
            || !RegularRuleConverter.areDomainsRepresentable(rule.denyAllowDomains)
        ) {
            return null;
        }

        /**
         * A permitted `$to` list sets `requestDomains`, and the additional
         * rule would replace them with the `$domain` domains, so the skip
         * keeps the `$to` restriction. A permitted bare `*` is skipped by the
         * check above and stays with AG-63560. Every other `$to` list that
         * reaches this point is fully representable, so a permitted list
         * always produces `requestDomains`. `$denyallow` and a negated `$to`
         * only add `excludedRequestDomains`, which the additional rule merges.
         */
        if ((rule.permittedToDomains?.length ?? 0) > 0 && permittedDomains.length > 0) {
            return null;
        }

        if (!declarativeRule.condition.resourceTypes?.includes(ResourceType.MainFrame)) {
            return null;
        }

        /**
         * AdGuard matches the target hostname for a document request when
         * the pattern is not domain-specific or when the `$domain` list
         * contains only excluded domains.
         */
        const hasOnlyExcludedDomains = permittedDomains.length === 0 && excludedDomains.length > 0;
        if (
            !hasOnlyExcludedDomains
            && (
                rule.isRegexRule()
                || RegularRuleConverter.DOMAIN_SPECIFIC_PATTERN_PREFIXES.some(
                    (prefix) => rule.pattern.startsWith(prefix),
                )
            )
        ) {
            return null;
        }

        const condition: RuleCondition = {
            ...declarativeRule.condition,
            resourceTypes: [ResourceType.MainFrame],
        };

        delete condition.initiatorDomains;
        delete condition.excludedInitiatorDomains;

        if (permittedDomains.length > 0) {
            condition.requestDomains = [...permittedDomains];
        }

        if (excludedDomains.length > 0) {
            condition.excludedRequestDomains = Array.from(new Set([
                ...(condition.excludedRequestDomains ?? []),
                ...excludedDomains,
            ]));
        }

        return condition;
    }

    /**
     * Verifies whether the converted {@link DeclarativeRule}:
     * - has non-empty resource types,
     * - has non-empty initiator domains if the original rule has permitted domains,
     * - does not drop a `$to` regexp value that DNR cannot represent,
     * - has non-empty request domains if the original rule has permitted `$to`
     *   values that DNR cannot represent,
     * - has supported regexp syntax in the `regexFilter` key.
     *
     * Note: some complex regexps are not allowed, e.g. back references,
     * possessive quantifiers, negative lookaheads.
     *
     * @see {@link https://github.com/google/re2/wiki/Syntax}.
     *
     * @param rule The original {@link Rule}.
     * @param declarativeRule The converted {@link DeclarativeRule}.
     *
     * @returns Different errors:
     * - {@link EmptyResourcesError} if the rule has empty resources,
     * - {@link UnsupportedRegexpError} if the regexp is not supported
     *   by RE2 syntax (See {@link https://github.com/google/re2/wiki/Syntax | syntax}),
     * - {@link EmptyDomainsError} if the declarative rule has empty domains
     *   while the original rule has non-empty domains,
     * - {@link UnrepresentableDomainsError} if the declarative rule cannot
     *   keep a `$to` value that matches hosts in MV2.
     */
    protected static async checkRuleApplication(
        rule: Rule,
        declarativeRule: DeclarativeRule,
    ): Promise<ConversionError | null> {
        const { regexFilter, resourceTypes } = declarativeRule.condition;

        // Check for empty resource types
        if (resourceTypes?.length === 0) {
            return new EmptyResourcesError('Conversion resourceTypes is empty', rule, declarativeRule);
        }

        // Check for empty initiator domains if the rule has permitted domains
        const { permittedDomains } = rule;
        if (permittedDomains && permittedDomains.length > 0) {
            const { initiatorDomains } = declarativeRule.condition;
            if (!initiatorDomains || initiatorDomains.length === 0) {
                const ruleText = RuleGenerator.generate(rule.node);
                const permittedDomainsText = permittedDomains.join('|');
                const msg = 'Conversion initiatorDomains is empty, but the rule\'s permitted domains '
                    + `are not representable in DNR: "${permittedDomainsText}" (rule: "${ruleText}")`;
                return new EmptyDomainsError(msg, rule, declarativeRule);
            }
        }

        // Check for empty request domains if the original rule has permitted
        // `$to` domains that DNR cannot represent. Without `requestDomains`
        // the rule matches every request, while MV2 matches no host for a
        // value such as `foo*`. A bare `*` in the permitted list produces no
        // `requestDomains` and keeps its meaning there; see AG-62981.
        const { permittedToDomains, restrictedToDomains } = rule;
        const { requestDomains } = declarativeRule.condition;
        if (
            permittedToDomains
            && permittedToDomains.length > 0
            && !permittedToDomains.includes(MASK_ANY_CHARACTER)
            && (!requestDomains || requestDomains.length === 0)
        ) {
            const ruleText = RuleGenerator.generate(rule.node);
            const msg = `Conversion requestDomains is empty, but original rule's $to domains not: "${ruleText}"`;
            return new EmptyDomainsError(msg, rule, declarativeRule);
        }

        // A `$to` regexp value has no DNR form, so it must not disappear from
        // the converted rule: a lost permitted regexp narrows the rule, and a
        // lost restricted regexp widens it. A non-TLD wildcard such as `foo*`
        // matches no host in MV2, so dropping it changes nothing; a bare `*`
        // is handled above and stays with AG-62981.
        const permittedHasBareWildcard = permittedToDomains?.includes(MASK_ANY_CHARACTER) ?? false;
        const hasLostPermittedToDomains = !permittedHasBareWildcard
            && RegularRuleConverter.hasUnrepresentableToRegexp(permittedToDomains);
        const hasLostRestrictedToDomains = RegularRuleConverter.hasUnrepresentableToRegexp(restrictedToDomains);
        if (hasLostPermittedToDomains || hasLostRestrictedToDomains) {
            const ruleText = RuleGenerator.generate(rule.node);
            const msg = `Conversion cannot represent $to domains of the original rule: "${ruleText}"`;
            return new UnrepresentableDomainsError(msg, rule, declarativeRule);
        }

        // Check for unsupported regexps
        if (regexFilter) {
            try {
                await re2Validator.isRegexSupported(regexFilter);
            } catch (e) {
                const ruleText = RuleGenerator.generate(rule.node);
                const message = `Regex is unsupported in rule: "${ruleText}"`;
                return new UnsupportedRegexpError(
                    message,
                    rule,
                    declarativeRule,
                    getErrorMessage(e),
                );
            }
        }

        return null;
    }

    /**
     * Checks the captured conversion error, if it is one of the expected
     * conversion errors - returns it, otherwise packages it into a new error
     * which keeps the original rule and the captured error as a cause.
     *
     * @param rule {@link Rule} which could not be converted.
     * @param id Identifier of the desired declarative rule.
     * @param error Captured error.
     *
     * @returns Initial error or new packaged error.
     */
    private static catchConversionError(
        rule: Rule,
        id: number,
        error: unknown,
    ): ConversionError {
        if (isConversionError(error)) {
            return error;
        }

        const message = `Non-categorized error during a conversion rule (index - ${rule.index}, id - ${id})`;

        return new UnexpectedConversionError(message, rule, error);
    }

    /**
     * Converts the provided list of {@link Rule} into {@link DeclarativeRule},
     * collecting source rule identifiers for declarative rules and catching conversion errors.
     *
     * @param filterListId Filter list ID.
     * @param rules List of {@link Rule}.
     * @param usedIds Set with already used IDs to exclude duplications in IDs.
     * Since we use hash of the rule text to generate ID, we need to ensure that
     * the ID is unique for the whole ruleset (especially when we convert
     * several filters into one ruleset).
     *
     * @returns Object of {@link ConvertedRules} which containing
     * declarative rules, source rule identifiers, errors.
     */
    protected async convertRules(
        filterListId: number,
        rules: Rule[],
        usedIds: Set<number>,
    ): Promise<ConvertedRules> {
        const res: ConvertedRules = {
            declarativeRules: [],
            errors: [],
            sourceMapValues: [],
        };

        await Promise.all(rules.map(async (rule: Rule) => {
            const { index } = rule;
            const id = RegularRuleConverter.generateId(rule, usedIds);

            try {
                // Validate rule can be converted to DNR format
                const shouldConvert = RuleDeclarativeValidator.shouldConvertRule(rule);
                if (!shouldConvert) {
                    // Rule doesn't require conversion (e.g. $elemhide-only rules)
                    return;
                }

                // Convert rule and collect source map values
                const declarativeRule = await this.convertRule(id, rule);
                const convertedRules = [declarativeRule];
                const targetDomainRule = RegularRuleConverter.buildTargetDomainRule(
                    rule,
                    declarativeRule,
                    usedIds,
                );
                if (targetDomainRule) {
                    convertedRules.push(targetDomainRule);
                }

                convertedRules.forEach((converted) => {
                    res.sourceMapValues.push({
                        declarativeRuleId: converted.id,
                        sourceRuleIndex: index,
                        filterId: filterListId,
                    });
                    res.declarativeRules.push(converted);
                });
            } catch (e) {
                const err = RegularRuleConverter.catchConversionError(rule, id, e);
                res.errors.push(err);
            }
        }));

        return res;
    }

    /**
     * This function groups similar rules among those already
     * converted into {@link DeclarativeRule}. If a similar
     * rule is found, it combines the two {@link DeclarativeRule} into one.
     *
     * @param converted An instance of {@link ConvertedRules} that includes
     * converted declarative rules, recorded errors, and a hash mapping
     * declarative rule IDs to corresponding source test rule IDs.
     * @param createRuleTemplate A function that generates the template of
     * a declarative rule. This template is used to compare different
     * declarative rules.
     * @param combineRulePair A function that combines two similar
     * declarative rules into one by merging their specific properties, or
     * returns `null` when the two rules cannot be combined and must stay
     * separate.
     *
     * @returns Object with grouped similar declarative rules.
     */
    protected static groupConvertedRules(
        converted: ConvertedRules,
        createRuleTemplate: (rule: DeclarativeRule) => string,
        combineRulePair: (
            sourceRule: DeclarativeRule,
            ruleToMerge: DeclarativeRule,
        ) => DeclarativeRule | null,
    ): ConvertedRules {
        /**
         * Rules of one template, in order. A template describes the matching
         * condition, so the rules of one bucket may still be incompatible with
         * each other, e.g. two `$csp` rules with conflicting directives.
         */
        const rulesTemplates = new Map<string, DeclarativeRule[]>();

        const result: ConvertedRules = {
            declarativeRules: [],
            sourceMapValues: [],
            errors: converted.errors,
        };

        const { sourceMapValues, declarativeRules } = converted;
        declarativeRules.forEach((declarativeRule) => {
            // Try to find a sibling declarative rule
            const template = createRuleTemplate(declarativeRule);
            const siblings = rulesTemplates.get(template) ?? [];

            // Try to find the source mapping for the current declarative rule
            const source = sourceMapValues.find((s) => s.declarativeRuleId === declarativeRule.id);
            if (source === undefined) {
                result.errors.push(new Error(`Cannot find source for converted rule "${declarativeRule}"`));
                return;
            }

            /**
             * If a sibling can be combined with the current rule, replace it
             * with the combined rule and update the source mapping to reflect
             * the combined rule ID.
             *
             * If no sibling accepts the rule, it is added to the bucket as is:
             * a rule which cannot be merged must not be merged with a rule it
             * contradicts.
             */
            let siblingIndex = -1;
            let combinedRule: DeclarativeRule | null = null;

            for (let index = 0; index < siblings.length; index += 1) {
                const candidate = combineRulePair(siblings[index], declarativeRule);

                if (candidate !== null) {
                    siblingIndex = index;
                    combinedRule = candidate;
                    break;
                }
            }

            if (siblingIndex === -1 || combinedRule === null) {
                rulesTemplates.set(template, [...siblings, declarativeRule]);
                result.sourceMapValues.push(source);
                return;
            }

            const mergedRule = combinedRule;
            rulesTemplates.set(template, siblings.map((rule, index) => (
                index === siblingIndex ? mergedRule : rule
            )));
            result.sourceMapValues.push({
                ...source,
                declarativeRuleId: mergedRule.id,
            });
        });

        result.declarativeRules = Array.from(rulesTemplates.values()).flat();

        return result;
    }

    /**
     * Creates unique ID for rule via adding salt to the hash of the rule if found duplicate ID.
     *
     * @param rule {@link Rule} to generate ID for.
     * @param usedIds Set with already used IDs to exclude duplications in IDs.
     *
     * @returns Unique ID for the rule.
     */
    private static generateId(rule: Rule, usedIds: Set<number>): number {
        let id = rule.getTextHash();

        // While the ID is already used, we add salt to the hash of the rule
        let salt = 0;
        while (usedIds.has(id)) {
            salt += 1;
            id = rule.getTextHash(salt);
        }

        usedIds.add(id);

        return id;
    }

    /**
     * Groups converted rules. Base implementation returns rules as-is without
     * grouping.
     *
     * Subclasses (e.g. {@link CspConverter}, {@link RemoveHeaderConverter})
     * override this to merge rules with identical conditions.
     *
     * @param converted Converted rules before grouping.
     *
     * @returns Converted rules after grouping.
     */
    // eslint-disable-next-line class-methods-use-this -- template method, overridden by subclasses
    protected groupConverted(converted: ConvertedRules): ConvertedRules {
        return converted;
    }

    /**
     * Converts provided bunch of {@link Rule} to {@link DeclarativeRule}
     * via generating source map for it and catching errors of conversations.
     *
     * Subclasses can add post-processing logic by overriding
     * {@link RegularRuleConverter.groupConverted}.
     *
     * @param filterListId Filter list ID.
     * @param rules List of {@link Rule}.
     * @param usedIds Set with already used IDs to exclude duplications in IDs.
     *
     * @returns Object of {@link ConvertedRules} which containing
     * declarative rules, source rule identifiers, errors.
     */
    public async convert(
        filterListId: number,
        rules: Rule[],
        usedIds: Set<number>,
    ): Promise<ConvertedRules> {
        const converted = await this.convertRules(filterListId, rules, usedIds);
        return this.groupConverted(converted);
    }
}
