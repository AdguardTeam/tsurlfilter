/**
 * @file Validator for the value of the $dnsrewrite modifier.
 */

import isIp from 'is-ip';

import {
    DOT,
    DOUBLE_QUOTE,
    EQUALS,
    SEMICOLON,
    SPACE,
} from '../../shared/constants';
import { Platform } from '../platform';

import { DnsChecks } from './dns-checks';
import { DnsRecordTypes } from './dns-record-types';
import { DnsRewriteProblem, ValueIssueId } from './messages';
import { type ValidationContext, type Validator } from './types';

/**
 * Types of the records that a rewritten response can contain.
 */
enum RecordType {
    A = 'A',
    Aaaa = 'AAAA',
    Cname = 'CNAME',
    Https = 'HTTPS',
    Mx = 'MX',
    Ptr = 'PTR',
    Srv = 'SRV',
    Svcb = 'SVCB',
    Txt = 'TXT',
}

/**
 * Response code without an error. AdGuard Home and AdGuard DNS read a record only after it.
 */
const NO_ERROR = 'NOERROR';

/**
 * Response codes that AdGuard Home and AdGuard DNS read without a type and a record.
 */
const SHORT_CODES: ReadonlySet<string> = new Set([NO_ERROR, 'NXDOMAIN', 'REFUSED', 'SERVFAIL']);

/**
 * Response codes that the apps know.
 */
const APP_CODES: ReadonlySet<string> = new Set([
    ...SHORT_CODES,
    'FORMERR', 'NOTAUTH', 'NOTIMPL', 'NOTZONE', 'NXRRSET', 'YXDOMAIN', 'YXRRSET',
]);

/**
 * Response codes that AdGuard Home and AdGuard DNS know.
 */
const SERVER_CODES: ReadonlySet<string> = new Set([
    ...APP_CODES,
    'BADALG', 'BADCOOKIE', 'BADKEY', 'BADMODE', 'BADNAME', 'BADSIG', 'BADTIME', 'BADTRUNC', 'DSOTYPENI', 'NOTIMP',
]);

/**
 * Parameters of an `HTTPS` or `SVCB` record whose values the apps check, in the order of their numbers.
 */
enum ServiceParameter {
    Mandatory = 'mandatory',
    Alpn = 'alpn',
    NoDefaultAlpn = 'no-default-alpn',
    Port = 'port',
    Ipv4Hint = 'ipv4hint',
    EchConfig = 'echconfig',
    Ipv6Hint = 'ipv6hint',
}

/**
 * Matches the number of a parameter, e.g. `key1`, which is the same as `alpn`.
 */
const PARAMETER_NUMBER = /^key(\d{1,5})$/;

/**
 * Matches Base64 with or without the `=` at its end. The unused bits of the last character have to be zero.
 */
const BASE64 = /^(?=.)(?:[A-Za-z\d+/]{4})*(?:[A-Za-z\d+/][AQgw]={0,2}|[A-Za-z\d+/]{2}[AEIMQUYcgkosw048]=?)?$/;

/**
 * Matches the characters of an IPv6 address in a parameter.
 */
const IPV6_CHARACTERS = /^[a-f\d:]+$/i;

/**
 * Matches a word that AdGuard Home and AdGuard DNS read only as a response code.
 */
const UPPER_CASE_WORD = /^[A-Z]+$/;

/**
 * Finds a type by its name.
 *
 * @param name Name in any letter case. The apps also read a number, e.g. `TYPE65`.
 * @param isApps Whether the apps read it. They do not support `SRV`.
 *
 * @returns Type, or `undefined` if the products do not support it.
 */
const findRecordType = (name: string, isApps: boolean): RecordType | undefined => {
    const typeName = isApps ? DnsRecordTypes.findAppType(name) : name.toUpperCase();
    const type = Object.values(RecordType).find((value) => value === typeName);

    return isApps && type === RecordType.Srv ? undefined : type;
};

/**
 * Checks a number of 16 bits.
 *
 * @param value Value to check.
 *
 * @returns `true` if the value is such a number, `false` otherwise.
 */
const isUint16 = (value: string): boolean => /^\d+$/.test(value) && Number(value) <= 0xFFFF;

/**
 * Finds the number of a parameter of an `HTTPS` or `SVCB` record.
 *
 * @param name Name of the parameter, or e.g. `key65000`.
 *
 * @returns Number, or `undefined` if the apps do not know the parameter.
 */
const findParameterNumber = (name: string): number | undefined => {
    const index = Object.values<string>(ServiceParameter).indexOf(name);
    const digits = PARAMETER_NUMBER.exec(name)?.[1];

    if (digits === undefined) {
        return index === -1 ? undefined : index;
    }

    return isUint16(digits) ? Number(digits) : undefined;
};

/**
 * Checks a parameter of an `HTTPS` or `SVCB` record for the apps. A value cannot have a `,` there, so it is never a
 * list.
 *
 * @param parameter Name, and an optional value after `=`.
 *
 * @returns `true` if the apps can read the parameter, `false` otherwise.
 */
const isAppParameter = (parameter: string): boolean => {
    const [name] = parameter.split(EQUALS, 1);
    const number = findParameterNumber(name);

    // Every parameter can be without `=`
    if (number === undefined || name === parameter) {
        return number !== undefined;
    }

    let value = parameter.slice(name.length + EQUALS.length);

    if (value.startsWith(DOUBLE_QUOTE)) {
        if (value.indexOf(DOUBLE_QUOTE, DOUBLE_QUOTE.length) !== value.length - DOUBLE_QUOTE.length) {
            return false;
        }
        value = value.slice(DOUBLE_QUOTE.length, -DOUBLE_QUOTE.length);
    }

    switch (Object.values(ServiceParameter)[number]) {
        case ServiceParameter.Mandatory:
            return findParameterNumber(value) !== undefined;
        case ServiceParameter.Alpn:
            return value !== '';
        case ServiceParameter.NoDefaultAlpn:
            return false;
        case ServiceParameter.Port:
            return isUint16(value);
        case ServiceParameter.Ipv4Hint:
            return isIp.v4(value);
        case ServiceParameter.EchConfig:
            return BASE64.test(value);
        case ServiceParameter.Ipv6Hint:
            return IPV6_CHARACTERS.test(value) && isIp.v6(value);
        default:
            return true;
    }
};

/**
 * Checks the content of a record.
 *
 * @param type Type of the record.
 * @param record Content of the record.
 * @param isApps Whether the apps read it, and not AdGuard Home or AdGuard DNS.
 *
 * @returns `true` if the record is valid, `false` otherwise.
 */
const isValidRecord = (type: RecordType, record: string, isApps: boolean): boolean => {
    // Only the apps accept several spaces between the fields
    const fields = isApps ? record.split(SPACE).filter((field) => field !== '') : record.split(SPACE);
    const [first, second = '', third = '', target = ''] = fields;
    const isTarget = (name: string): boolean => name === DOT || DnsChecks.isHost(name, isApps);

    switch (type) {
        case RecordType.A:
            return isIp.v4(record);
        case RecordType.Aaaa:
            return isIp.v6(record);
        case RecordType.Cname:
            return DnsChecks.isHost(isApps ? DnsChecks.removeLastDot(record) : record, isApps);
        case RecordType.Ptr:
            // Only the apps need the dot at the end
            return (!isApps || record.endsWith(DOT))
                && DnsChecks.isHost(DnsChecks.removeLastDot(record), isApps);
        case RecordType.Mx:
            return fields.length === 2 && isUint16(first) && DnsChecks.isHost(second, isApps);
        case RecordType.Srv:
            return [first, second, third].every(isUint16) && isTarget(target);
        case RecordType.Https:
        case RecordType.Svcb:
            return isUint16(first) && isTarget(second) && fields.slice(2).every((parameter) => (
                isApps ? isAppParameter(parameter) : parameter.split(EQUALS).length === 2
            ));
        default:
            return true;
    }
};

/**
 * Finds the problem of a value in AdGuard Home and AdGuard DNS. They drop the rule, except for a known type that the
 * documentation does not list, e.g. `NOERROR;NS;example.net`. Then their response has no records, so the rule blocks
 * the domain.
 *
 * @param value Value of the modifier.
 *
 * @returns Problem, or `undefined` if the value is valid.
 */
const findServerProblem = (value: string): DnsRewriteProblem | undefined => {
    const [first, typeName, ...rest] = value.split(SEMICOLON);

    if (typeName === undefined) {
        if (UPPER_CASE_WORD.test(first)) {
            return SHORT_CODES.has(first) ? undefined : DnsRewriteProblem.InvalidResponseCode;
        }
        return isIp(first) || DnsChecks.isHost(first, false) ? undefined : DnsRewriteProblem.InvalidRecord;
    }

    if (rest.length === 0) {
        return DnsRewriteProblem.WrongNumberOfParts;
    }

    const code = first.toUpperCase();
    const record = rest.join(SEMICOLON);

    if (!SERVER_CODES.has(code)) {
        return DnsRewriteProblem.InvalidResponseCode;
    }

    if (code !== NO_ERROR || (typeName === '' && record === '')) {
        return undefined;
    }

    const type = findRecordType(typeName, false);

    if (!type) {
        return DnsRewriteProblem.InvalidRecordType;
    }

    return isValidRecord(type, record, false) ? undefined : DnsRewriteProblem.InvalidRecord;
};

/**
 * Splits a value as the apps do. They ignore empty parts, so `NXDOMAIN;;` has one part.
 *
 * @param value Value of the modifier.
 *
 * @returns Parts without the spaces around them.
 */
const splitAppValue = (value: string): string[] => (
    value.split(SEMICOLON).filter((part) => part !== '').map((part) => part.trim())
);

/**
 * Finds the problem that makes the apps drop the rule.
 *
 * @param value Value of the modifier.
 *
 * @returns Problem, or `undefined` if the value is valid.
 */
const findAppProblem = (value: string): DnsRewriteProblem | undefined => {
    const parts = splitAppValue(value);
    const isShort = parts.length === 1;

    if (parts.length === 2 || parts.length > 3) {
        return DnsRewriteProblem.WrongNumberOfParts;
    }

    const [code = '', typeName = '', record = ''] = isShort && !APP_CODES.has(parts[0]) ? ['', '', parts[0]] : parts;

    if (code !== '' && !APP_CODES.has(code)) {
        return DnsRewriteProblem.InvalidResponseCode;
    }

    const type = findRecordType(typeName, true);

    if (type) {
        return isValidRecord(type, record, true) ? undefined : DnsRewriteProblem.InvalidRecord;
    }

    // A type needs all three parts
    if (typeName !== '' || (isShort && findRecordType(record, true))) {
        return DnsRewriteProblem.InvalidRecordType;
    }

    return record === '' || isIp(record) || DnsChecks.isHost(DnsChecks.removeLastDot(record), true)
        ? undefined
        : DnsRewriteProblem.InvalidRecord;
};

/**
 * Checks of a `$dnsrewrite` value that need other parts of the rule.
 */
export class DnsRewriteChecks {
    /**
     * Checks whether the apps read a `PTR` record from a value.
     *
     * @param value Value of the modifier.
     *
     * @returns `true` if the value is valid for the apps and has such a record, `false` otherwise.
     */
    public static hasAppPtrRecord(value: string): boolean {
        const [, typeName = ''] = splitAppValue(value);

        return findRecordType(typeName, true) === RecordType.Ptr && findAppProblem(value) === undefined;
    }
}

/**
 * Validates dns_rewrite_value format.
 * Used for $dnsrewrite modifier.
 *
 * @param value String value to validate.
 * @param ctx Validation context to collect issues into.
 * @param platform DNS product, or all of them.
 */
const validateDnsRewriteValue = (
    value: string,
    ctx: ValidationContext,
    platform: Platform = Platform.AdgDnsAny,
): void => {
    if (value === '') {
        ctx.addError(ValueIssueId.InvalidDnsRewrite, { message: DnsRewriteProblem.WrongNumberOfParts });
        return;
    }

    const problem = (DnsChecks.isApps(platform) ? undefined : findServerProblem(value))
        ?? (platform.matches(Platform.AdgDnsApps) ? findAppProblem(value) : undefined);

    if (problem) {
        ctx.addError(ValueIssueId.InvalidDnsRewrite, { message: problem });
    }
};

/**
 * Value of the $dnsrewrite modifier validator.
 */
export const DnsRewriteValueValidator: Validator = {
    name: 'dns_rewrite_value',
    validate: validateDnsRewriteValue,
};
