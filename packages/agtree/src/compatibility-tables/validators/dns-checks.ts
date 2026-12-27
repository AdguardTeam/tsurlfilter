/**
 * @file Checks of the values that only the DNS products read.
 */

import isIp from 'is-ip';

import { ANY_TLD_SUFFIX, DOT, PIPE } from '../../utils/constants';
import { Platform, PlatformSpecific } from '../platform';

/**
 * Length of the longest domain in DNS, without the dot at its end.
 */
const MAX_DOMAIN_LENGTH = 253;

/**
 * Matches a domain as AdGuard Home and AdGuard DNS read it: labels of ASCII letters, digits and `-`, and a TLD that
 * starts and ends with a letter.
 */
const DOMAIN = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)*[a-z][a-z\d-]{0,61}[a-z]$/i;

/**
 * Matches a label of the name of a host in AdGuard Home and AdGuard DNS: letters, digits and `-`. They convert the
 * characters that are not ASCII.
 */
const HOST_LABEL = /^[a-z\d\u0080-\uffff](?:[a-z\d\u0080-\uffff-]{0,61}[a-z\d\u0080-\uffff])?$/i;

/**
 * Matches a label of the name of a host in the apps: ASCII letters, digits, `-` and `_`.
 */
const APP_HOST_LABEL = /^[\w-]{0,63}$/;

/**
 * Length of the longest name of a host in the apps.
 */
const MAX_APP_HOST_LENGTH = 255;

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
     * Checks a domain of a `$denyallow` list.
     *
     * @see {@link https://adguard-dns.io/kb/general/dns-filtering-syntax/#denyallow-modifier}
     *
     * @param domain Domain from the list.
     * @param platform DNS product, or all of them.
     *
     * @returns `true` if the platform can use the domain, `false` otherwise.
     */
    public static isValidDomain(domain: string, platform: Platform): boolean {
        let name = domain;

        if (domain.endsWith(ANY_TLD_SUFFIX) && !platform.matches(Platform.AdgDnsApps)) {
            // Only AdGuard Home and AdGuard DNS read `example.*`
            name = `${domain.slice(0, -ANY_TLD_SUFFIX.length)}.com`;
        } else if (domain.endsWith(DOT) && DnsChecks.isApps(platform)) {
            // Only the apps ignore the dot at the end
            name = domain.slice(0, -DOT.length);
        }

        return name.length <= MAX_DOMAIN_LENGTH && DOMAIN.test(name);
    }

    /**
     * Checks the name of a host that a rewritten response contains.
     *
     * @param name Name to check, without a dot at its end.
     * @param isApps Whether the apps read it, and not AdGuard Home or AdGuard DNS.
     *
     * @returns `true` if the name is valid, `false` otherwise. An IP address is not a name.
     */
    public static isHost(name: string, isApps: boolean): boolean {
        const labels = name.split(DOT);
        const [first] = labels;
        const last = labels[labels.length - 1];

        if (isApps) {
            // They accept empty labels, but not at the ends
            return name.length <= MAX_APP_HOST_LENGTH
                && first !== ''
                && last !== ''
                && labels.every((label) => APP_HOST_LABEL.test(label))
                && !isIp(name);
        }

        return name.length <= MAX_DOMAIN_LENGTH
            && labels.every((label) => HOST_LABEL.test(label))
            && !/^\d+$/.test(last);
    }

    /**
     * Checks whether a value has to be valid only for the apps.
     *
     * @param platform DNS product, or all of them.
     *
     * @returns `true` for the DNS filtering of the apps, `false` for the other products and for all of them.
     */
    public static isApps(platform: Platform): boolean {
        return platform.specific === PlatformSpecific.Apps;
    }
}
