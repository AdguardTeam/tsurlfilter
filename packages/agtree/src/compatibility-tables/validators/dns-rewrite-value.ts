/**
 * @file Validator for the value of the $dnsrewrite modifier.
 */

import isIp from 'is-ip';

import {
    DOT,
    EQUALS,
    SEMICOLON,
    SPACE,
} from '../../utils/constants';
import { Platform } from '../platform';

import { DnsChecks } from './dns-checks';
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
    'BADALG', 'BADCOOKIE', 'BADKEY', 'BADMODE', 'BADNAME', 'BADSIG', 'BADTIME', 'BADTRUNC', 'BADVERS', 'DSOTYPENI',
    'NOTIMP',
]);

/**
 * Start of the name of a parameter that has only a number, e.g. `key65000`.
 */
const PARAMETER_NUMBER_PREFIX = 'key';

/**
 * Matches a word that AdGuard Home and AdGuard DNS read only as a response code.
 */
const UPPER_CASE_WORD = /^[A-Z]+$/;

/**
 * Finds a type by its name.
 *
 * @param name Name in any letter case.
 * @param isApps Whether the apps read it. They do not support `SRV`.
 *
 * @returns Type, or `undefined` if the products do not support it.
 */
const findRecordType = (name: string, isApps: boolean): RecordType | undefined => {
    const type = Object.values(RecordType).find((value) => value === name.toUpperCase());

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
 * Checks a parameter of an `HTTPS` or `SVCB` record for the apps.
 *
 * @param parameter Name, and an optional value after `=`.
 *
 * @returns `true` if the apps can read the parameter, `false` otherwise.
 */
const isAppParameter = (parameter: string): boolean => {
    const [name] = parameter.split(EQUALS, 1);
    // Every parameter can be without `=`
    const value = name === parameter ? undefined : parameter.slice(name.length + EQUALS.length);

    switch (name) {
        case 'alpn':
        case 'echconfig':
        case 'mandatory':
            return value !== '';
        case 'ipv4hint':
            return value === undefined || isIp.v4(value);
        case 'ipv6hint':
            return value === undefined || isIp.v6(value);
        case 'no-default-alpn':
            return value === undefined;
        case 'port':
            return value === undefined || isUint16(value);
        default:
            return name.startsWith(PARAMETER_NUMBER_PREFIX) && isUint16(name.slice(PARAMETER_NUMBER_PREFIX.length));
    }
};

/**
 * Removes the dot at the end of a name.
 *
 * @param name Name of a host.
 *
 * @returns Name without the dot.
 */
const removeLastDot = (name: string): string => (name.endsWith(DOT) ? name.slice(0, -DOT.length) : name);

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
            return DnsChecks.isHost(isApps ? removeLastDot(record) : record, isApps);
        case RecordType.Ptr:
            // Only the apps need the dot at the end
            return (!isApps || record.endsWith(DOT)) && DnsChecks.isHost(removeLastDot(record), isApps);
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
 * Finds the problem that makes AdGuard Home and AdGuard DNS drop the rule.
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
 * Finds the problem that makes the apps drop the rule.
 *
 * @param value Value of the modifier.
 *
 * @returns Problem, or `undefined` if the value is valid.
 */
const findAppProblem = (value: string): DnsRewriteProblem | undefined => {
    // They ignore empty parts, so `NXDOMAIN;;` has one part
    const parts = value.split(SEMICOLON).filter((part) => part !== '').map((part) => part.trim());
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

    return record === '' || isIp(record) || DnsChecks.isHost(removeLastDot(record), true)
        ? undefined
        : DnsRewriteProblem.InvalidRecord;
};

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
