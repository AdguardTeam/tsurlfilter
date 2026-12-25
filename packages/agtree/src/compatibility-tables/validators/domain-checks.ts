/**
 * @file Checks of the domains in domain lists and in cosmetic rules.
 */

import isIp from 'is-ip';

import { parseDomainList } from '../../ast-utils/parsing';
import {
    ANY_TLD_SUFFIX,
    COMMA,
    PIPE,
    TO_MODIFIER,
    WILDCARD,
} from '../../utils/constants';
import { RegExpUtils } from '../../utils/regexp';
import { RegExpSyntax } from '../../utils/regexp-syntax';
import {
    Platform,
    PlatformSpecific,
    PlatformType,
    ProductCode,
} from '../platform';

/**
 * Browsers whose extensions have Manifest V3.
 */
const MV3_BROWSERS: ReadonlySet<PlatformSpecific | undefined> = new Set([
    PlatformSpecific.ChromeMv3,
    PlatformSpecific.OperaMv3,
    PlatformSpecific.EdgeMv3,
    PlatformSpecific.FirefoxMv3,
]);

/**
 * Matches a domain between slashes that has no other unescaped slash.
 */
const SINGLE_REGEXP = /^\/(?:\\.|[^\\/])*\/$/;

/**
 * Length in bytes of the longest domain or regular expression that AdGuard apps accept in a domain list. The slashes of
 * a regular expression count, a `~` before it does not.
 */
const MAX_APP_DOMAIN_LENGTH = 255;

/**
 * Checks of a domain or of a regular expression in a domain list.
 */
export class DomainChecks {
    /**
     * Checks whether a platform is a browser extension with Manifest V3, where the browser applies most network rules.
     *
     * @param platform Platform to check.
     *
     * @returns `true` if the platform has Manifest V3, `false` otherwise, e.g. for `Platform.AdgExtAny`.
     */
    public static hasManifestV3(platform: Platform): boolean {
        return MV3_BROWSERS.has(platform.specific);
    }

    /**
     * Finds the domains that a browser with Manifest V3 does not support in the rules that it applies. It supports only
     * plain domains, but AdGuard also converts `example.*`, and `*` in `$to`.
     *
     * @see {@link https://adguard.com/kb/general/ad-filtering/create-own-filters/#domain-modifier-limitations}
     *
     * @param list Domain list.
     * @param modifierName Main name of its modifier, `domain` or `to`.
     * @param platform Browser extension of AdGuard or Adblock Plus.
     *
     * @returns Domains and regular expressions that the browser does not support.
     */
    public static findUnsupportedByBrowser(list: string, modifierName: string, platform: Platform): string[] {
        const domains = parseDomainList(list, 0, PIPE).children.map(({ value }) => value);

        return domains.filter((domain) => (
            platform.product === ProductCode.Abp
                ? domain.endsWith(ANY_TLD_SUFFIX)
                : RegExpUtils.isRegexPattern(domain) || (domain === WILDCARD && modifierName !== TO_MODIFIER)
        ));
    }

    /**
     * Checks whether a domain is too long for AdGuard apps, which drop such a rule. The other products have no limit.
     *
     * @param domain Domain or regular expression, as it is written in the rule. The path after it does not count.
     * @param platform Platform to validate against.
     *
     * @returns `true` if the platform has the limit and the domain is longer, `false` otherwise.
     */
    public static isTooLong(domain: string, platform: Platform): boolean {
        return (platform.type === PlatformType.Os || platform.matches(Platform.AdgOsAny))
            && new TextEncoder().encode(domain).length > MAX_APP_DOMAIN_LENGTH;
    }

    /**
     * Checks whether the input is an IPv6 address in brackets, e.g. `[::1]`.
     *
     * @param value Value to check.
     *
     * @returns `true` if the value is an IPv6 address in brackets, `false` otherwise.
     */
    public static isBracketedIpv6(value: string): boolean {
        return value.startsWith('[') && value.endsWith(']') && isIp.v6(value.slice(1, -1));
    }

    /**
     * Checks whether a domain between slashes is one regular expression for uBlock Origin, which ends it at the first
     * unescaped slash.
     *
     * @param domain Domain between slashes.
     *
     * @returns `true` if the domain has no other unescaped slash, `false` otherwise.
     */
    public static isSingleRegexp(domain: string): boolean {
        return SINGLE_REGEXP.test(domain);
    }

    /**
     * Checks the syntax of a regular expression in the domains of a cosmetic rule.
     *
     * @param regexp Regular expression between slashes.
     * @param platform Platform to validate against.
     *
     * @returns `true` if the platform can use the regular expression, `false` otherwise.
     */
    public static isValidRegexp(regexp: string, platform: Platform): boolean {
        // AdGuard unescapes the separator of these domains, and uBlock Origin unescapes `|`, as in `$domain`
        const pattern = RegExpSyntax.unescape(regexp.slice(1, -1), platform.product === ProductCode.Ubo ? PIPE : COMMA);

        // Only AdGuard has apps
        return platform.type === PlatformType.Os
            ? RegExpSyntax.isValidForApps(pattern)
            : RegExpSyntax.isValid(pattern);
    }
}
