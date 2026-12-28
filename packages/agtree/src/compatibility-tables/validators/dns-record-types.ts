/**
 * @file Types of DNS records.
 */

/**
 * Names and numbers of the types that all DNS products know.
 */
const COMMON_TYPES: readonly (readonly [name: string, number: number])[] = [
    ['A', 1], ['AAAA', 28], ['AFSDB', 18], ['ANY', 255], ['APL', 42], ['ATMA', 34], ['AXFR', 252], ['CAA', 257],
    ['CDNSKEY', 60], ['CDS', 59], ['CERT', 37], ['CNAME', 5], ['CSYNC', 62], ['DHCID', 49], ['DLV', 32769],
    ['DNAME', 39], ['DNSKEY', 48], ['DS', 43], ['EID', 31], ['EUI48', 108], ['EUI64', 109], ['GPOS', 27],
    ['HINFO', 13], ['HIP', 55], ['HTTPS', 65], ['IPSECKEY', 45], ['ISDN', 20], ['IXFR', 251], ['KEY', 25], ['KX', 36],
    ['L32', 105], ['L64', 106], ['LOC', 29], ['LP', 107], ['MAILA', 254], ['MAILB', 253], ['MB', 7], ['MD', 3],
    ['MF', 4], ['MG', 8], ['MINFO', 14], ['MR', 9], ['MX', 15], ['NAPTR', 35], ['NID', 104], ['NIMLOC', 32],
    ['NS', 2], ['NSAP-PTR', 23], ['NSEC', 47], ['NSEC3', 50], ['NSEC3PARAM', 51], ['NULL', 10], ['NXT', 30],
    ['OPENPGPKEY', 61], ['OPT', 41], ['PTR', 12], ['PX', 26], ['RP', 17], ['RRSIG', 46], ['RT', 21], ['SIG', 24],
    ['SMIMEA', 53], ['SOA', 6], ['SPF', 99], ['SRV', 33], ['SSHFP', 44], ['SVCB', 64], ['TALINK', 58], ['TKEY', 249],
    ['TLSA', 52], ['TSIG', 250], ['TXT', 16], ['URI', 256], ['X25', 19], ['ZONEMD', 63],
];

/**
 * Names of the types that AdGuard Home and AdGuard DNS know.
 */
const SERVER_TYPES: ReadonlySet<string> = new Set([
    ...COMMON_TYPES.map(([name]) => name),
    'AMTRELAY', 'AVC', 'GID', 'NINFO', 'NXNAME', 'RESINFO', 'RKEY', 'TA', 'UID', 'UINFO', 'UNSPEC',
]);

/**
 * Numbers of the types that the apps know, by name.
 */
const APP_TYPES: ReadonlyMap<string, number> = new Map([
    ...COMMON_TYPES,
    ['A6', 38], ['NSAP', 22], ['SINK', 40], ['WKS', 11],
]);

/**
 * Names of the types that the apps know, by number.
 */
const APP_TYPE_NAMES: ReadonlyMap<number, string> = new Map([...APP_TYPES].map(([name, number]) => [number, name]));

/**
 * Matches the number of a type, e.g. `TYPE65`.
 */
const TYPE_NUMBER = /^TYPE(\d+)$/;

/**
 * Largest number of a type.
 */
const MAX_TYPE_NUMBER = 0xFFFF;

/**
 * Types of DNS records that the products know.
 */
export class DnsRecordTypes {
    /**
     * Checks whether AdGuard Home and AdGuard DNS know a type.
     *
     * @param name Name in any letter case.
     *
     * @returns `true` if they know the type, `false` otherwise.
     */
    public static isServerType(name: string): boolean {
        return SERVER_TYPES.has(name.toUpperCase());
    }

    /**
     * Finds a type that the apps know. They also read its number, so `TYPE65` is the same as `HTTPS`.
     *
     * @param name Name or number in any letter case.
     *
     * @returns Name of the type, or e.g. `TYPE1000` if the number has no name. `undefined` for an unknown type.
     */
    public static findAppType(name: string): string | undefined {
        const type = name.toUpperCase();
        const digits = TYPE_NUMBER.exec(type)?.[1];

        if (digits === undefined) {
            return APP_TYPES.has(type) ? type : undefined;
        }

        const number = Number(digits);

        return number > 0 && number <= MAX_TYPE_NUMBER ? APP_TYPE_NAMES.get(number) ?? `TYPE${number}` : undefined;
    }
}
