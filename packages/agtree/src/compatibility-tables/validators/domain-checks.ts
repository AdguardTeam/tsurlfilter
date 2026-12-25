/**
 * @file Checks of the domains in domain lists and in cosmetic rules.
 */

import isIp from 'is-ip';

import { RegExpSyntax } from '../../utils/regexp-syntax';
import { type Platform, PlatformType } from '../platform';

/**
 * Matches a regular expression between slashes that has no other unescaped slash.
 */
const SINGLE_REGEXP = /^\/(?:\\.|[^\\/])+\/$/;

/**
 * Checks of a domain that is not a plain host name.
 */
export class DomainChecks {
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
     * Checks the syntax of a domain that is a regular expression.
     *
     * @param regexp Regular expression between slashes.
     * @param platform Platform to validate against.
     *
     * @returns `true` if the platform can use the regular expression, `false` otherwise.
     */
    public static isValidRegexp(regexp: string, platform?: Platform): boolean {
        const pattern = regexp.slice(1, -1);

        // Only AdGuard has apps
        return platform?.type === PlatformType.Os
            ? RegExpSyntax.isValidForApps(pattern)
            : RegExpSyntax.isValid(pattern);
    }
}
