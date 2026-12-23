/**
 * @file IPv6 addresses in domain lists.
 */

import isIp from 'is-ip';

/**
 * Checks whether the input is an IPv6 address in brackets, e.g. `[::1]`.
 *
 * @param value Value to check.
 *
 * @returns `true` if the value is an IPv6 address in brackets, `false` otherwise.
 */
export const isBracketedIpv6 = (value: string): boolean => {
    return value.startsWith('[') && value.endsWith(']') && isIp.v6(value.slice(1, -1));
};
