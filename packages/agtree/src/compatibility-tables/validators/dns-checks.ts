/**
 * @file Checks of the values that only the DNS products read.
 */

import isIp from 'is-ip';

import { ANY_TLD_SUFFIX, DOT, PIPE } from '../../shared/constants';
import { isHostname, MAX_HOSTNAME_LENGTH } from '../../shared/hostname';
import { Platform, PlatformSpecific } from '../platform';

/**
 * Matches a domain with an `xn--` label that is too short for AdGuard Home and AdGuard DNS. It needs 8 characters.
 */
const SHORT_XN_LABEL = /(?:^|\.)xn--[^.]{0,3}(?:\.|$)/;

/**
 * Matches a label of the name of a host in AdGuard Home and AdGuard DNS: letters, digits and `-`. They convert the
 * characters that are not ASCII to Punycode.
 */
const HOST_LABEL = /^[a-z\d\u0080-\uffff](?:[a-z\d\u0080-\uffff-]{0,61}[a-z\d\u0080-\uffff])?$/i;

/**
 * Matches a character that is not ASCII.
 */
const NON_ASCII = /[\u0080-\uffff]/;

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
            return DnsChecks.isDnsName(DnsChecks.removeLastDot(domain));
        }

        if (domain.endsWith(ANY_TLD_SUFFIX)) {
            // Only AdGuard Home and AdGuard DNS read `example.*`, and they do not check the name before the `*`
            return !platform.matches(Platform.AdgDnsApps)
                && DnsChecks.isDnsName(`${domain.slice(0, -ANY_TLD_SUFFIX.length)}.com`);
        }

        return isHostname(domain) && !SHORT_XN_LABEL.test(domain);
    }

    /**
     * Removes the dot at the end of a name.
     *
     * @param name Name of a host.
     *
     * @returns Name without the dot.
     */
    public static removeLastDot(name: string): string {
        return name.endsWith(DOT) ? name.slice(0, -DOT.length) : name;
    }

    /**
     * Checks the name of a host that a rewritten response contains. It does not decode an `xn--` label. AdGuard Home
     * and AdGuard DNS do, and drop a rule with a wrong one, e.g. `xn--zzzzzzzzz.com`.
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

        if (!labels.every((label) => HOST_LABEL.test(label)) || /^\d+$/.test(last)) {
            return false;
        }

        const asciiName = DnsChecks.toPunycode(name);

        return asciiName.length <= MAX_HOSTNAME_LENGTH
            && asciiName.split(DOT).every((label) => HOST_LABEL.test(label));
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

    /**
     * Converts the name of a host to Punycode. `new URL()` also replaces some characters first, e.g. a full-width `ａ`
     * with `a`, which AdGuard Home and AdGuard DNS do not do. This matters only for the length of such a name.
     *
     * @param name Name that has only letters, digits, `-` and dots.
     *
     * @returns Name in ASCII, or the same name if it is ASCII already or cannot be converted.
     */
    private static toPunycode(name: string): string {
        if (!NON_ASCII.test(name)) {
            return name;
        }

        try {
            return new URL(`http://${name}`).hostname;
        } catch {
            return name;
        }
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
}
