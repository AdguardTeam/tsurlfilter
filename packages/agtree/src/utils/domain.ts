/**
 * @file Utility functions for domain and hostname validation.
 */

import { parse } from 'tldts';

import { DOT, WILDCARD } from './constants';

/**
 * Marker for a wildcard top-level domain — `.*`.
 *
 * @example
 * `example.*` — matches with any TLD, e.g. `example.org`, `example.com`, etc.
 */
export const WILDCARD_TLD = DOT + WILDCARD;

/**
 * Marker for a wildcard subdomain — `*.`.
 *
 * @example
 * `*.example.org` — matches with any subdomain, e.g. `foo.example.org` or `bar.example.org`
 */
export const WILDCARD_SUBDOMAIN = WILDCARD + DOT;

/**
 * Utility functions for domain and hostname validation.
 */
export class DomainUtils {
    /**
     * Lowercases the written domain for case-insensitive rule comparisons.
     * Mapping code points individually avoids contextual final sigma (ΟΣ → ος),
     * which would turn the written name into a different IDN. Keep Unicode
     * and explicit punycode spellings distinct for $badfilter.
     *
     * @param domain Literal domain or wildcard domain.
     *
     * @returns Lowercase spelling without IDNA or Unicode normalization.
     */
    public static lowercaseDomain(domain: string): string {
        return /[^\p{ASCII}]/u.test(domain)
            ? Array.from(domain, (character) => character.toLowerCase()).join('')
            : domain.toLowerCase();
    }

    /**
     * Converts a literal Unicode hostname using the browser's IDNA mapping.
     * ASCII input, rule syntax and unsafe conversions are left untouched.
     *
     * @param hostname Hostname without credentials, port or path.
     *
     * @returns The browser hostname or the original input.
     */
    public static toAsciiHostname(hostname: string): string {
        if (!/[^\p{ASCII}]/u.test(hostname)
            || /[^a-zA-Z0-9_.\-\u0080-\u{10ffff}]|\s|[\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(hostname)) {
            return hostname;
        }

        try {
            // Let URL handle case mapping, including context-sensitive letters.
            // Do not let a numeric host turn into a different IPv4 address.
            const ascii = new URL(`http://${hostname}/`).hostname;
            if (/^[\d.]+$/.test(ascii) || !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.?$/.test(ascii)) {
                return hostname;
            }
            return ascii;
        } catch {
            return hostname;
        }
    }

    /**
     * Check if the input is a valid domain or hostname.
     *
     * @param domain Domain to check.
     *
     * @returns `true` if the domain is valid, `false` otherwise.
     */
    public static isValidDomainOrHostname(domain: string): boolean {
        let domainToCheck = domain;

        // Wildcard-only domain, typically a generic rule
        if (domainToCheck === WILDCARD) {
            return true;
        }

        // https://adguard.com/kb/general/ad-filtering/create-own-filters/#wildcard-for-tld
        if (domainToCheck.endsWith(WILDCARD_TLD)) {
            // Remove the wildcard TLD
            domainToCheck = domainToCheck.substring(0, domainToCheck.length - WILDCARD_TLD.length);
        }

        if (domainToCheck.startsWith(WILDCARD_SUBDOMAIN)) {
            // Remove the wildcard subdomain
            domainToCheck = domainToCheck.substring(WILDCARD_SUBDOMAIN.length);
        }

        // A leading dot denotes an empty label, which is not valid in domain restrictions.
        if (domainToCheck.startsWith(DOT)) {
            return false;
        }

        // Parse the domain with tldts
        const tldtsResult = parse(domainToCheck);

        // Check if the domain is valid
        return domainToCheck === tldtsResult.domain || domainToCheck === tldtsResult.hostname;
    }
}
