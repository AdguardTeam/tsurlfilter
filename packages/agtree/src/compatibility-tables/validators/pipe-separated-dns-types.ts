/**
 * @file Validator for pipe-separated types of DNS records.
 */

import { NEGATION_MARKER } from '../../utils/constants';
import { Platform } from '../platform';

import { DnsChecks } from './dns-checks';
import { ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Types that all DNS products know.
 */
const COMMON_TYPES = [
    'A', 'AAAA', 'AFSDB', 'ANY', 'APL', 'ATMA', 'AXFR', 'CAA', 'CDNSKEY', 'CDS', 'CERT', 'CNAME', 'CSYNC', 'DHCID',
    'DLV', 'DNAME', 'DNSKEY', 'DS', 'EID', 'EUI48', 'EUI64', 'GPOS', 'HINFO', 'HIP', 'HTTPS', 'IPSECKEY', 'ISDN',
    'IXFR', 'KEY', 'KX', 'L32', 'L64', 'LOC', 'LP', 'MAILA', 'MAILB', 'MB', 'MD', 'MF', 'MG', 'MINFO', 'MR', 'MX',
    'NAPTR', 'NID', 'NIMLOC', 'NS', 'NSAP-PTR', 'NSEC', 'NSEC3', 'NSEC3PARAM', 'NULL', 'NXT', 'OPENPGPKEY', 'OPT',
    'PTR', 'PX', 'RP', 'RRSIG', 'RT', 'SIG', 'SMIMEA', 'SOA', 'SPF', 'SRV', 'SSHFP', 'SVCB', 'TALINK', 'TKEY', 'TLSA',
    'TSIG', 'TXT', 'URI', 'X25', 'ZONEMD',
];

/**
 * Types that AdGuard Home and AdGuard DNS know.
 */
const SERVER_TYPES: ReadonlySet<string> = new Set([
    ...COMMON_TYPES,
    'AMTRELAY', 'AVC', 'GID', 'NINFO', 'NXNAME', 'RESINFO', 'RKEY', 'TA', 'UID', 'UINFO', 'UNSPEC',
]);

/**
 * Types that the apps know.
 */
const APP_TYPES: ReadonlySet<string> = new Set([...COMMON_TYPES, 'A6', 'NSAP', 'SINK', 'WKS']);

/**
 * Matches the number of a type, e.g. `TYPE65`. Only the apps read it.
 */
const TYPE_NUMBER = /^TYPE0*[1-9]\d*$/;

/**
 * Checks the type of a DNS record.
 *
 * @param type Type in capital letters.
 * @param platform DNS product, or all of them.
 *
 * @returns `true` if the platform knows the type, `false` otherwise.
 */
const isKnownType = (type: string, platform: Platform): boolean => {
    return (DnsChecks.isApps(platform) || SERVER_TYPES.has(type))
        && (!platform.matches(Platform.AdgDnsApps) || APP_TYPES.has(type) || TYPE_NUMBER.test(type));
};

/**
 * Validates pipe_separated_dns_types format.
 * Used for $dnstype modifier. Allows negation, also together with types that are not negated.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform DNS product, or all of them.
 */
const validatePipeSeparatedDnsTypes = (
    value: string,
    ctx: ValidationContext,
    platform: Platform = Platform.AdgDnsAny,
): void => {
    const items = DnsChecks.splitList(value, platform);

    if (value === '' || items.length === 0) {
        ctx.addError(ValueIssueId.EmptyDnsList);
        return;
    }

    const invalidItems: string[] = [];
    const repeatedItems: string[] = [];
    // The apps compare a type with all types of the other kind, but only with the last type of its own kind
    const types: Record<'included' | 'excluded', string[]> = { included: [], excluded: [] };

    for (const item of items) {
        const isExcluded = item.startsWith(NEGATION_MARKER);
        const type = (isExcluded ? item.slice(NEGATION_MARKER.length) : item).toUpperCase();
        const [own, other] = isExcluded ? [types.excluded, types.included] : [types.included, types.excluded];

        if (!isKnownType(type, platform)) {
            invalidItems.push(item);
        } else if (other.includes(type) || own.at(-1) === type) {
            repeatedItems.push(item);
        }

        own.push(type);
    }

    if (invalidItems.length > 0) {
        ctx.addError(ValueIssueId.InvalidDnsListValues, { values: invalidItems });
    }

    if (repeatedItems.length > 0 && platform.matches(Platform.AdgDnsApps)) {
        ctx.addError(ValueIssueId.RepeatedDnsTypes, { values: repeatedItems });
    }
};

/**
 * Pipe-separated types of DNS records validator.
 */
export const PipeSeparatedDnsTypesValidator: Validator = {
    name: 'pipe_separated_dns_types',
    validate: validatePipeSeparatedDnsTypes,
};
