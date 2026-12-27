/**
 * @file Checks of the values that only the DNS products read.
 */

import { ANY_TLD_SUFFIX, DOT, PIPE } from '../../utils/constants';
import { isHostname } from '../../utils/hostname';
import { Platform, PlatformSpecific } from '../platform';

/**
 * Matches a domain with an `xn--` label that is too short for AdGuard Home and AdGuard DNS. It needs 8 characters.
 */
const SHORT_XN_LABEL = /(?:^|\.)xn--[^.]{0,3}(?:\.|$)/;

/**
 * Checks of the values that only the DNS products read.
 */
export class DnsChecks {
    /**
     * Splits a list at every `|`.
     *
     * @param value Value of a modifier.
     * @param platform DNS product, or all of them.
     *
     * @returns Items of the list. Only the apps ignore empty items and the spaces around an item.
     */
    public static splitList(value: string, platform: Platform): string[] {
        const items = value.split(PIPE);

        return DnsChecks.isApps(platform) ? items.map((item) => item.trim()).filter((item) => item !== '') : items;
    }

    /**
     * Checks a domain of a `$denyallow` list. The products compare it with the domain of a request in lower case, and
     * do not ignore the letter case.
     *
     * @see {@link https://adguard-dns.io/kb/general/dns-filtering-syntax/#denyallow-modifier}
     *
     * @param domain Domain from the list.
     * @param platform DNS product, or all of them.
     *
     * @returns `true` if the platform can use the domain, `false` otherwise.
     */
    public static isValidDomain(domain: string, platform: Platform): boolean {
        if (domain !== domain.toLowerCase()) {
            return false;
        }

        if (DnsChecks.isApps(platform)) {
            // Only the apps ignore the dot at the end
            return DnsChecks.isDnsName(domain.endsWith(DOT) ? domain.slice(0, -DOT.length) : domain);
        }

        if (domain.endsWith(ANY_TLD_SUFFIX)) {
            // Only AdGuard Home and AdGuard DNS read `example.*`, and they do not check the name before the `*`
            return !platform.matches(Platform.AdgDnsApps)
                && DnsChecks.isDnsName(`${domain.slice(0, -ANY_TLD_SUFFIX.length)}.com`);
        }

        return isHostname(domain) && !SHORT_XN_LABEL.test(domain);
    }

    /**
     * Checks a name that can have a `_`, unlike the name of a host.
     *
     * @param name Name to check.
     *
     * @returns `true` if the name can exist in DNS, e.g. `_dmarc.example.com`, `false` otherwise.
     */
    private static isDnsName(name: string): boolean {
        return isHostname(name.replace(/_/g, 'a'));
    }

    /**
     * Checks whether a value has to be valid only for the apps.
     *
     * @param platform DNS product, or all of them.
     *
     * @returns `true` for the DNS filtering of the apps, `false` for the other products and for all of them.
     */
    private static isApps(platform: Platform): boolean {
        return platform.specific === PlatformSpecific.Apps;
    }
}
