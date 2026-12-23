/**
 * @file IPv6 addresses in domain lists.
 */

import isIp from 'is-ip';

import { type Platform, ProductCode } from '../platform';

/**
 * Checks whether the input is an IPv6 address in brackets, e.g. `[::1]`, that the platform accepts in domain lists.
 *
 * @param value Value to check.
 * @param platform Platform to validate against.
 *
 * @returns `true` if the value is an IPv6 address for AdGuard or uBlock Origin, `false` otherwise.
 */
export const isSupportedIpv6 = (value: string, platform?: Platform): boolean => {
    return (platform?.product === ProductCode.Adg || platform?.product === ProductCode.Ubo)
        && value.startsWith('[') && value.endsWith(']') && isIp.v6(value.slice(1, -1));
};
