/**
 * @file Modifier validation table. Every row runs through the public validator
 * and through the compatibility table, which must agree on the verdict.
 */
import { sprintf } from 'sprintf-js';
import { describe, expect, test } from 'vitest';

import { LIST_PARSE_ERROR_PREFIX, parseModifier } from '../../src/ast-utils/parsing';
import { Platform } from '../../src/compatibility-tables';
import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { ValidationContext } from '../../src/compatibility-tables/validators/validation-context';
import { type Modifier } from '../../src/nodes';
import { StringUtils } from '../../src/utils/string';
import { modifierValidator } from '../../src/validator';
import { VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';

/**
 * Rejected modifier.
 */
interface InvalidModifierRow {
    /**
     * Modifier text.
     */
    raw: string;

    /**
     * Error of the public validator. It is a prefix unless the group sets
     * `exactError`.
     */
    error?: string;

    /**
     * Message id of the first compatibility table issue.
     */
    issue?: string;

    /**
     * Data of the first compatibility table issue.
     */
    data?: Record<string, unknown>;
}

/**
 * Rows which share a platform and the kinds of rule they are used in.
 */
interface ModifierGroup {
    /**
     * Group title.
     */
    name: string;

    /**
     * Platform to validate against.
     */
    platform: Platform;

    /**
     * Values of the exception flag. Every row runs with each of them. By
     * default, the flag is omitted.
     */
    exceptions?: (boolean | undefined)[];

    /**
     * Whether `error` is the complete error text.
     */
    exactError?: boolean;

    /**
     * Accepted modifiers.
     */
    valid?: string[];

    /**
     * Rejected modifiers.
     */
    invalid?: InvalidModifierRow[];
}

const GROUPS: ModifierGroup[] = [
    {
        name: 'AdGuard, supported',
        platform: Platform.AdgOsWindows,
        valid: [
            'all',
            'app=com.test.app',
            '~third-party',
            'badfilter',
            // valid noop modifiers may be used like this:
            '____',
        ],
        invalid: [
            {
                raw: 'not-existent',
                error: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
            },
            {
                raw: 'protobuf',
                error: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
            },
            {
                raw: 'popunder',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.AdgOsWindows.toHumanReadable()),
            },
            {
                raw: 'object-subrequest',
                error: VALIDATION_ERROR_PREFIX.REMOVED,
            },
            {
                raw: 'webrtc',
                error: VALIDATION_ERROR_PREFIX.REMOVED,
            },
            {
                raw: '~popup',
                error: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
            },
            {
                raw: '~domain=example.com',
                error: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
            },
            {
                raw: '~app',
                error: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
            },
            {
                raw: 'domain',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
            {
                raw: 'denyallow',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
            {
                raw: 'network=8.8.8.8',
                error: VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN,
            },
            {
                raw: 'third-party=true',
                error: VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN,
            },
            {
                raw: '__noop__',
                error: VALIDATION_ERROR_PREFIX.INVALID_NOOP,
            },
        ],
    },
    {
        name: 'AdGuard, blocking rules',
        platform: Platform.AdgOsWindows,
        exceptions: [false],
        valid: [
            'important',
            'script',
            'image',
            // no problem with 'all' modifier for blocking rules
            'all',
        ],
        invalid: [
            {
                raw: 'content',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'extension',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'elemhide',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'genericblock',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'generichide',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'jsinject',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'specifichide',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'stealth',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'urlblock',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'popunder',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.AdgOsWindows.toHumanReadable()),
            },
        ],
    },
    {
        name: 'AdGuard, exception rules',
        platform: Platform.AdgOsWindows,
        exceptions: [true],
        valid: [
            'important',
            'stealth',
        ],
        invalid: [
            {
                raw: 'all',
                error: VALIDATION_ERROR_PREFIX.BLOCK_ONLY,
            },
        ],
    },
    {
        name: 'AdGuard, optional value',
        platform: Platform.AdgOsWindows,
        exceptions: [undefined, true],
        valid: [
            'cookie',
            'hls',
            'jsonprune',
            'removeparam',
        ],
    },
    {
        name: 'AdGuard, value required in blocking rules only',
        platform: Platform.AdgOsWindows,
        exceptions: [undefined, false],
        valid: [
            'urltransform=/a/b/',
        ],
        invalid: [
            {
                raw: 'csp',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                issue: `${VALIDATION_ERROR_PREFIX.VALUE_REQUIRED}: 'csp'`,
            },
            {
                raw: 'permissions',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
            {
                raw: 'redirect',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                issue: `${VALIDATION_ERROR_PREFIX.VALUE_REQUIRED}: 'redirect'`,
            },
            {
                raw: 'redirect-rule',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                issue: `${VALIDATION_ERROR_PREFIX.VALUE_REQUIRED}: 'redirect-rule'`,
            },
            {
                raw: 'removeheader',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
                issue: `${VALIDATION_ERROR_PREFIX.VALUE_REQUIRED}: 'removeheader'`,
            },
            {
                raw: 'replace',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
            {
                raw: 'urltransform',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
        ],
    },
    {
        name: 'AdGuard, value required in blocking rules only, exception rule',
        platform: Platform.AdgOsWindows,
        exceptions: [true],
        valid: [
            'csp',
            'permissions',
            'redirect',
            'redirect-rule',
            'removeheader',
            'replace',
            'urltransform',
        ],
    },
    {
        name: 'AdGuard, regular expression values',
        platform: Platform.AdgOsWindows,
        valid: [
            'cookie=ABC',
            'cookie=/zmFQeXtI|JPIqApiY/',
            'csp=style-src *',
            "csp=worker-src 'none'",
            "csp=script-src 'self' * 'unsafe-inline'",
            "csp=script-src 'self' 'unsafe-inline' http: https: blob:",
            "csp=script-src 'self' * 'sha256-0McqMM66/wAVZmxF6zXpjNsb1UMbTl4LXBXdhqPKxws='",
            "csp=script-src-attr 'none'",
            'header=set-cookie',
            'header=set-cookie:foo',
            'header=set-cookie:/foo\\, bar\\$/',
            'hls=\\/video^?*&source=video_ads',
            'hls=/\\/video\\/?\\?.*\\&source=video_ads/i',
            'hls=/#UPLYNK-SEGMENT:.*\\,ad/t',
            'jsonprune=\\$..[one\\, "two three"]',
            'jsonprune=\\$.a[?(has ad_origin)]',
            "jsonprune=\\$.*.*[?(key-eq 'Some key' 'Some value')]",
            'jsonprune=\\$.elements[?(has "\\$.a.b.c")]',
            'jsonprune=\\$.elements[?(key-eq "\\$.a.b.c" "abc")]',
            'redirect=noopjs',
            'redirect=noopmp4-1s',
            'redirect=googletagmanager-gtm',
            'redirect-rule=noopjs',
            'redirect-rule=noopmp4-1s',
            'redirect-rule=googletagmanager-gtm',
            'removeheader=link',
            'removeheader=request:user-agent',
            'removeparam=cb',
            'removeparam=~red',
            'removeparam=/^__s=[A-Za-z0-9]{6\\,}/',
            'replace=/("ad":{).+"(\\}\\,"(?:log|watermark)")/\\$1\\$2/',
            'replace=/(<VAST[\\s\\S]*?>)[\\s\\S]*<\\/VAST>/\\$1<\\/VAST>/',
            'replace=/\\,this\\.createAdDisplayContainer\\(\\)\\,this\\.setUpIMA\\(\\)//',
            'replace=/fourthColumnWrapper//',
        ],
    },
    {
        name: 'AdGuard, domain list',
        platform: Platform.AdgOsWindows,
        valid: [
            'domain=example.com',
            'domain=~example.com',
            'domain=example.com|example.org',
            'domain=example.com|example.org|test-example.*',
        ],
        invalid: [
            {
                raw: 'domain=|example.com|example.org',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING },
            },
            {
                raw: 'domain=example.com||example.org',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'domain=example.com| |example.org',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'domain=example.com|example.org|',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END },
            },
            {
                raw: 'domain=~~example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION },
            },
            {
                raw: 'domain=example.org|~|example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION },
            },
            {
                raw: 'domain=~ example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION },
            },
            {
                raw: 'domain=example.com|example..org',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'example..org'`,
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['example..org'] },
            },
            {
                raw: 'domain=exam[le.org|example.com|example,org|example or',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'exam[le.org', 'example,org', 'example or'`,
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['exam[le.org', 'example,org', 'example or'] },
            },
        ],
    },
    {
        name: 'AdGuard, $denyallow domain list',
        platform: Platform.AdgOsWindows,
        valid: [
            'denyallow=example.com',
            'denyallow=example.com|example.org',
            'denyallow=example.com|example.org|test-example.com',
        ],
        invalid: [
            {
                raw: 'denyallow=|example.com|example.org',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING },
            },
            {
                raw: 'denyallow=example.com||example.org',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'denyallow=example.com| |example.org',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'denyallow=example.com|example.org|',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END },
            },
            {
                raw: 'denyallow=~~example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION },
            },
            {
                raw: 'denyallow=example.org|~|example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION },
            },
            {
                raw: 'denyallow=~ example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION },
            },
            {
                raw: 'denyallow=example.com|example..org',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow': 'example..org'`,
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['example..org'] },
            },
            {
                raw: 'denyallow=exam[le.org|example.com|example,org|example or',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow': 'exam[le.org', 'example,org', 'example or'`,
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['exam[le.org', 'example,org', 'example or'] },
            },
            // due to $denyallow restrictions: no wildcard tld, no negation
            {
                raw: 'denyallow=example.*',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow': 'example.*'`,
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['example.*'] },
            },
            {
                raw: 'denyallow=example.org|test-example.*',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'denyallow': 'test-example.*'`,
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['test-example.*'] },
            },
            {
                raw: 'denyallow=~example.com',
                error: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'denyallow': 'example.com'`,
                issue: 'NEGATED_DOMAIN_VALUES',
                data: { values: ['example.com'] },
            },
            {
                raw: 'denyallow=example.com|~example.org',
                error: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'denyallow': 'example.org'`,
                issue: 'NEGATED_DOMAIN_VALUES',
                data: { values: ['example.org'] },
            },
        ],
    },
    {
        name: 'AdGuard, app list',
        platform: Platform.AdgOsWindows,
        valid: [
            'app=Example.exe',
            'app=Example2.exe',
            'app=com.test_example.app',
            'app=~com.test_example.app',
            'app=Example.exe|com.example.app',
            'app=Example.exe|~com.example.app|com.example.osx',
        ],
        invalid: [
            {
                raw: 'app=|Example.exe|com.example.app',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING },
            },
            {
                raw: 'app=Example.exe||com.example.app',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'app=Example.exe| |com.example.app',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'app=Example.exe|com.example.app|',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END },
            },
            {
                raw: 'app=~~Example.exe',
                error: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION },
            },
            {
                raw: 'app=Example.exe|~|com.example.app',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION },
            },
            {
                raw: 'app=~ Example.exe',
                error: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION },
            },
            {
                raw: 'app=Example.exe|com.example..app',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': 'com.example..app'`,
                issue: 'INVALID_APP_LIST_VALUES',
                data: { values: ['com.example..app'] },
            },
            {
                raw: 'app=Exam[le.exe|com.example.app|Example,exe|Example exe',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': 'Exam[le.exe', 'Example,exe', 'Example exe'`,
                issue: 'INVALID_APP_LIST_VALUES',
                data: { values: ['Exam[le.exe', 'Example,exe', 'Example exe'] },
            },
            // due to $app restrictions: no wildcard tld
            {
                raw: 'app=Example.*',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': 'Example.*'`,
                issue: 'INVALID_APP_LIST_VALUES',
                data: { values: ['Example.*'] },
            },
            {
                raw: 'app=Example.exe|com.example.*',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': 'com.example.*'`,
                issue: 'INVALID_APP_LIST_VALUES',
                data: { values: ['com.example.*'] },
            },
        ],
    },
    {
        name: 'AdGuard, method list',
        platform: Platform.AdgOsWindows,
        valid: [
            'method=get',
            'method=~head',
            'method=post|put',
            'method=get|post|put',
        ],
        invalid: [
            {
                raw: 'method=|get|post',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING },
            },
            {
                raw: 'method=get||post',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'method=get| |post',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'method=get|post|',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END },
            },
            {
                raw: 'method=~~get',
                error: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION },
            },
            {
                raw: 'method=get|~|put',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION },
            },
            {
                raw: 'method=~ get',
                error: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION },
            },
            {
                raw: 'method=get|connect|disconnect',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'method': 'disconnect'`,
                issue: 'INVALID_METHOD_LIST_VALUES',
                data: { values: ['disconnect'] },
            },
            // despite the method is matched case-insensitively, the value should be lowercased
            {
                raw: 'method=GET',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'method': 'GET'`,
                issue: 'INVALID_METHOD_LIST_VALUES',
                data: { values: ['GET'] },
            },
            // due to $method restrictions: no mixed negated and not negated values
            {
                raw: 'method=get|~post',
                error: `${VALIDATION_ERROR_PREFIX.MIXED_NEGATIONS}: 'method': 'post'`,
                issue: 'MIXED_METHOD_NEGATIONS',
                data: { values: ['post'] },
            },
            {
                raw: 'method=~get|post|put',
                error: `${VALIDATION_ERROR_PREFIX.MIXED_NEGATIONS}: 'method': 'post', 'put'`,
                issue: 'MIXED_METHOD_NEGATIONS',
                data: { values: ['post', 'put'] },
            },
        ],
    },
    {
        name: 'AdGuard, stealth option list',
        platform: Platform.AdgOsWindows,
        exceptions: [true],
        exactError: true,
        valid: [
            'stealth',
            'stealth=searchqueries',
            'stealth=fingerprinting',
            'stealth=referrer|fingerprinting',
            'stealth=donottrack|3p-cookie|1p-cookie|3p-cache|3p-auth',
            'stealth=webrtc|push|location|flash|java|referrer',
            'stealth=useragent|ip|xclientdata|dpi',
        ],
        invalid: [
            {
                raw: 'stealth=|donottrack|ip',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING },
            },
            {
                raw: 'stealth=ip||useragent',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'stealth=ip| |useragent',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'stealth=useragent|dpi|',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END },
            },
            {
                raw: 'stealth=~~searchqueries',
                error: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION },
            },
            {
                raw: 'stealth=useragent|~|dpi',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION },
            },
            {
                raw: 'stealth=~ dpi',
                error: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION },
            },
            {
                raw: 'stealth=3p-auth|mp3',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'stealth': 'mp3'`,
                issue: 'INVALID_STEALTH_OPTION_LIST_VALUES',
                data: { values: ['mp3'] },
            },
            // due to $stealth restrictions: values should be lowercased, no negate values
            {
                raw: 'stealth=PUSH',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'stealth': 'PUSH'`,
                issue: 'INVALID_STEALTH_OPTION_LIST_VALUES',
                data: { values: ['PUSH'] },
            },
            {
                raw: 'stealth=~ip',
                error: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'stealth': 'ip'`,
                issue: 'NEGATED_STEALTH_OPTION_VALUES',
                data: { values: ['ip'] },
            },
            {
                raw: 'stealth=~searchqueries|dpi',
                error: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_VALUE}: 'stealth': 'searchqueries'`,
                issue: 'NEGATED_STEALTH_OPTION_VALUES',
                data: { values: ['searchqueries'] },
            },
        ],
    },
    {
        name: 'AdGuard, valid CSP',
        platform: Platform.AdgOsWindows,
        exceptions: [true],
        valid: [
            'csp',
            'csp=child-src *',
            'csp=sandbox allow-same-origin;',
            "csp=script-src 'self' '*' 'unsafe-inline' *.example.com *.example.org",
            "csp=script-src 'self' 'unsafe-inline' https://example.com *.example.com",
            // eslint-disable-next-line max-len
            "csp=default-src 'self' *.example.com fonts.example.org https://the-example.com https://the.example.com 'unsafe-inline' 'unsafe-eval' data: blob:",
            "csp=script-src 'self' * 'sha256-0McqMM16/wAVZmxF6zXpjNsb1UM6Tl4LXBxdhqPKxws='",
            // few directives
            "csp=child-src 'none'; frame-src 'self' *; worker-src 'none'",
            'csp=fenced-frame-src https://example.com/',
            'csp=referrer "none"',
            "csp=require-trusted-types-for 'script'",
            "csp=script-src-attr 'none'",
            'csp=script-src-elem https://example.com/',
            "csp=style-src-attr 'none'",
            'csp=style-src-elem https://example.com/',
            "csp=trusted-types foo bar 'allow-duplicates'",
        ],
    },
    {
        name: 'AdGuard, invalid CSP',
        platform: Platform.AdgOsWindows,
        exactError: true,
        invalid: [
            // no space in error message
            // because modifier value is trimmed during parsing into Modifier AST node
            {
                raw: 'csp= ;',
                error: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'csp': ";"`,
                issue: 'NO_CSP_DIRECTIVES',
            },
            {
                raw: 'csp=none',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_CSP_DIRECTIVES}: 'csp': "none"`,
                issue: 'INVALID_CSP_DIRECTIVES',
                data: { directives: ['none'] },
            },
            {
                raw: 'csp=default',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_CSP_DIRECTIVES}: 'csp': "default"`,
                issue: 'INVALID_CSP_DIRECTIVES',
                data: { directives: ['default'] },
            },
            {
                raw: "csp='child-src' 'none'",
                error: `${VALIDATION_ERROR_PREFIX.NO_CSP_DIRECTIVE_QUOTE}: 'csp': 'child-src'`,
                issue: 'CSP_DIRECTIVE_QUOTED',
                data: { directive: 'child-src' },
            },
            {
                raw: "csp=child-src 'none'; frame src 'self' *; workers 'none'",
                error: `${VALIDATION_ERROR_PREFIX.INVALID_CSP_DIRECTIVES}: 'csp': "frame", "workers"`,
                issue: 'INVALID_CSP_DIRECTIVES',
                data: { directives: ['frame', 'workers'] },
            },
            {
                raw: "csp=child-src 'none'; ; worker-src 'none'",
                error: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'csp': "child-src 'none'; ; worker-src 'none'"`,
                issue: 'EMPTY_CSP_DIRECTIVE',
            },
            {
                raw: 'csp=script-src',
                error: `${VALIDATION_ERROR_PREFIX.NO_CSP_VALUE}: 'csp': 'script-src'`,
                issue: 'CSP_DIRECTIVE_NO_VALUE',
                data: { directive: 'script-src' },
            },
            {
                raw: "csp=child-src 'none'; frame-src; worker-src 'none'",
                error: `${VALIDATION_ERROR_PREFIX.NO_CSP_VALUE}: 'csp': 'frame-src'`,
                issue: 'CSP_DIRECTIVE_NO_VALUE',
                data: { directive: 'frame-src' },
            },
        ],
    },
    {
        name: 'AdGuard, valid permissions',
        platform: Platform.AdgOsWindows,
        exceptions: [true],
        valid: [
            'permissions',
            'permissions=fullscreen=*',
            'permissions=autoplay=()',
            'permissions=geolocation=(self)',
            'permissions=geolocation=(self "https://example.com")',
            'permissions=geolocation=("https://example.com" "https://*.example.com")',
            'permissions=geolocation=("https://example.com"  "https://*.example.com")',
            // multiple permissions
            'permissions=storage-access=()\\, camera=()',
            'permissions=join-ad-interest-group=()\\, run-ad-auction=()\\, browsing-topics=()',
        ],
    },
    {
        name: 'AdGuard, invalid permissions',
        platform: Platform.AdgOsWindows,
        exactError: true,
        invalid: [
            {
                raw: 'permissions=wi-fi=()',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_DIRECTIVE}: 'permissions': 'wi-fi'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid permission directive' },
            },
            {
                raw: 'permissions=autoplay=self',
                error: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid allowlist format' },
            },
            {
                raw: 'permissions=autoplay=none',
                error: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid allowlist format' },
            },
            // quotes are checked first
            {
                raw: "permissions=autoplay=('*')",
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '*'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            // so after quotes are corrected, the origin is being validated
            {
                raw: 'permissions=autoplay=("*")',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS}: 'permissions': 'autoplay': '*'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=autoplay=(',
                error: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid allowlist format' },
            },
            {
                raw: 'permissions=autoplay=)',
                error: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid allowlist format' },
            },
            {
                raw: 'permissions=autoplay=())',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': ')'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(() "https://example.com")',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '()'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(* "https://example.com")',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '*'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(* self)',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '*'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(hello "https://example.com")',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': 'hello'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=("hello" "https://example.com")',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS}: 'permissions': 'autoplay': 'hello'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=autoplay=("hello" "world")',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS}: 'permissions': 'autoplay': 'hello', 'world'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=geolocation=(https://example.com https://*.example.com)',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'geolocation': 'https://example.com'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: "permissions=geolocation=('https://example.com' 'https://*.example.com')",
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'geolocation': 'https://example.com'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: "permissions=autoplay=()\\, geolocation=('self')",
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'geolocation': 'self'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(() self))',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGIN_QUOTES}: 'permissions': 'autoplay': '()'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=("()" self)',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_PERMISSION_ORIGINS}: 'permissions': 'autoplay': '()'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=geolocation=("https://example.com", "https://*.example.com")',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.NO_UNESCAPED_PERMISSION_COMMA}: 'permissions': 'geolocation=("https://example.com", "https://*.example.com")'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Unescaped comma in permission' },
            },
            {
                raw: 'permissions=storage-access=()\\, \\, camera=()',
                error: `${VALIDATION_ERROR_PREFIX.VALUE_INVALID}: 'permissions'`,
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Empty permission' },
            },
        ],
    },
    {
        name: 'AdGuard, valid referrer policy',
        platform: Platform.AdgOsWindows,
        exceptions: [true],
        valid: [
            'referrerpolicy=no-referrer',
            'referrerpolicy=no-referrer-when-downgrade',
            'referrerpolicy=origin',
            'referrerpolicy=origin-when-cross-origin',
            'referrerpolicy=same-origin',
            'referrerpolicy=strict-origin',
            'referrerpolicy=strict-origin-when-cross-origin',
            'referrerpolicy=unsafe-url',
            // value may be empty in unblocking rules
            'referrerpolicy',
        ],
    },
    {
        name: 'AdGuard, invalid referrer policy',
        platform: Platform.AdgOsWindows,
        exactError: true,
        invalid: [
            {
                raw: 'referrerpolicy=autoplay=self',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_REFERRER_POLICY_DIRECTIVE}: 'referrerpolicy': 'autoplay=self'`,
                issue: 'INVALID_REFERRER_POLICY_DIRECTIVE',
            },
            {
                raw: 'referrerpolicy=no-origin',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_REFERRER_POLICY_DIRECTIVE}: 'referrerpolicy': 'no-origin'`,
                issue: 'INVALID_REFERRER_POLICY_DIRECTIVE',
            },
            // non-latin "o" in "origin"
            {
                raw: 'referrerpolicy=оrigin',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_REFERRER_POLICY_DIRECTIVE}: 'referrerpolicy': 'оrigin'`,
                issue: 'INVALID_REFERRER_POLICY_DIRECTIVE',
            },
            {
                raw: '~referrerpolicy=same-origin',
                error: `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER}: 'referrerpolicy'`,
            },
        ],
    },
    {
        name: 'AdGuard, redirect resources',
        platform: Platform.AdgOsWindows,
        valid: [
            'redirect=noopjs',
            'redirect=noop.js',
            'redirect=noopvmap-1.0',
            'redirect-rule=noopjs',
            'redirect-rule=noopmp4-1s',
            'redirect=freewheel-admanager',
            'redirect=google-ima3-dai',
            'redirect=silent-noeval.js',
        ],
        invalid: [
            {
                raw: 'redirect=nonexistent',
            },
            {
                raw: 'redirect=hd-main.js',
            },
            {
                raw: 'redirect-rule=nonexistent',
            },
            // Domain-form aliases are declared by the uBO entry only.
            {
                raw: 'redirect=google-analytics.com/analytics.js',
            },
            {
                raw: 'redirect=static.chartbeat.com/chartbeat.js',
            },
            {
                raw: 'redirect=nonexistent-resource',
            },
            {
                raw: 'redirect=scorecardresearch.com/beacon.js',
            },
            {
                raw: 'redirect=nowebrtc',
            },
            {
                raw: 'redirect=no-topics',
            },
            {
                raw: 'redirect=no-protected-audience',
            },
        ],
    },
    {
        name: 'uBlock Origin, supported',
        platform: Platform.UboExtFirefox,
        valid: [
            'all',
            '~third-party',
            'badfilter',
            'popunder',
            '____',
        ],
        invalid: [
            {
                raw: 'not-existent',
                error: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
            },
            {
                raw: 'protobuf',
                error: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
            },
            {
                raw: 'webrtc',
                error: VALIDATION_ERROR_PREFIX.REMOVED,
            },
            {
                raw: 'genericblock',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.UboExtFirefox.toHumanReadable()),
            },
            {
                raw: 'object-subrequest',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.UboExtFirefox.toHumanReadable()),
            },
            {
                raw: 'app=com.test.app',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.UboExtFirefox.toHumanReadable()),
            },
            {
                raw: 'jsinject',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.UboExtFirefox.toHumanReadable()),
            },
            {
                raw: '~popup',
                error: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
            },
            {
                raw: '~domain=example.com',
                error: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
            },
            {
                raw: 'domain',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
            {
                raw: 'denyallow',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
            {
                raw: 'third-party=true',
                error: VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN,
            },
            {
                raw: '__-__',
                error: VALIDATION_ERROR_PREFIX.INVALID_NOOP,
            },
        ],
    },
    {
        name: 'uBlock Origin, blocking rules',
        platform: Platform.UboExtFirefox,
        exceptions: [false],
        valid: [
            // no problem with 'popunder' modifier for blocking rules
            'popunder',
        ],
        invalid: [
            {
                raw: 'cname',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'ehide',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'generichide',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'specifichide',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
        ],
    },
    {
        name: 'uBlock Origin, exception rules',
        platform: Platform.UboExtFirefox,
        exceptions: [true],
        valid: [
            'important',
            'elemhide',
        ],
        invalid: [
            {
                raw: 'popunder',
                error: VALIDATION_ERROR_PREFIX.BLOCK_ONLY,
            },
        ],
    },
    {
        name: 'uBlock Origin, domain list',
        platform: Platform.UboExtFirefox,
        valid: [
            'to=example.com',
            'to=~example.com',
            'to=example.com|example.org',
            'to=example.com|example.org|test-example.*',
        ],
        invalid: [
            {
                raw: 'domain=|example.com|example.org',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_BEGINNING },
            },
            {
                raw: 'domain=example.com||example.org',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'domain=example.com| |example.org',
                error: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.EMPTY_ITEM },
            },
            {
                raw: 'domain=example.com|example.org|',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AT_THE_END },
            },
            {
                raw: 'domain=~~example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_MULTIPLE_NEGATION },
            },
            {
                raw: 'domain=example.org|~|example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_SEPARATOR_AFTER_NEGATION },
            },
            {
                raw: 'domain=~ example.com',
                error: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION,
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: LIST_PARSE_ERROR_PREFIX.NO_WHITESPACE_AFTER_NEGATION },
            },
            {
                raw: 'domain=example.com|example..org',
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'example..org'`,
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['example..org'] },
            },
            {
                raw: 'domain=exam[le.org|example.com|example,org|example or',
                // eslint-disable-next-line max-len
                error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': 'exam[le.org', 'example,org', 'example or'`,
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['exam[le.org', 'example,org', 'example or'] },
            },
        ],
    },
    {
        name: 'uBlock Origin, redirect resources',
        platform: Platform.UboExtChrome,
        valid: [
            'redirect=noop.js:99',
            'redirect=noopjs',
            'redirect=noopvmap-1.0',
            'redirect=noop-vast2.xml',
            'redirect=noop.js',
            // A numeric priority suffix is stripped
            'redirect=noop.js:-1',
            'redirect=noop-vmap1.xml',
            'redirect=doubleclick.net/instream/ad_status.js',
            'redirect=google-ima-dai.js',
            'redirect=silent-noeval.js',
        ],
        invalid: [
            // A redirect name is checked against the entry of the platform itself:
            // `chartbeat` is the AdGuard name, uBO calls it `chartbeat.js` (F-025).
            {
                raw: 'redirect=chartbeat',
            },
            {
                raw: 'redirect=1x1-transparent-gif',
            },
            // A non-numeric suffix is not a priority
            {
                raw: 'redirect=noop.js:abc',
            },
        ],
    },
    {
        name: 'Adblock Plus, supported',
        platform: Platform.AbpExtChrome,
        valid: [
            'domain=example.com',
            'third-party',
            // 'webrtc' is fully supported by ABP, not deprecated
            'webrtc',
            'rewrite=abp-resource:blank-js',
        ],
        invalid: [
            {
                raw: 'not-existent',
                error: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
            },
            {
                raw: 'protobuf',
                error: VALIDATION_ERROR_PREFIX.NOT_EXISTENT,
            },
            {
                raw: 'object-subrequest',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.AbpExtChrome.toHumanReadable()),
            },
            {
                raw: 'app=com.test.app',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.AbpExtChrome.toHumanReadable()),
            },
            {
                raw: 'jsinject',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.AbpExtChrome.toHumanReadable()),
            },
            {
                raw: 'denyallow',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.AbpExtChrome.toHumanReadable()),
            },
            {
                raw: '~popup',
                error: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
            },
            {
                raw: '~domain=example.com',
                error: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
            },
            {
                raw: 'domain',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
            {
                raw: 'third-party=true',
                error: VALIDATION_ERROR_PREFIX.VALUE_FORBIDDEN,
            },
            {
                raw: '___',
                error: sprintf(VALIDATION_ERROR_PREFIX.NOT_SUPPORTED, Platform.AbpExtChrome.toHumanReadable()),
            },
            {
                raw: 'rewrite',
                error: VALIDATION_ERROR_PREFIX.VALUE_REQUIRED,
            },
            {
                raw: '~rewrite=abp-resource:blank-js',
                error: VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER,
            },
        ],
    },
    {
        name: 'Adblock Plus, blocking rules',
        platform: Platform.AbpExtChrome,
        exceptions: [false],
        valid: [
            // no problem with 'media' modifier for blocking rules
            'media',
        ],
        invalid: [
            {
                raw: 'elemhide',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'genericblock',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
            {
                raw: 'generichide',
                error: VALIDATION_ERROR_PREFIX.EXCEPTION_ONLY,
            },
        ],
    },
    {
        name: 'Adblock Plus, redirect resources',
        platform: Platform.AbpExtChrome,
        invalid: [
            // `blank-js` is the ABP name only.
            {
                raw: 'rewrite=abp-resource:noopjs',
            },
            {
                raw: 'rewrite=abp-resource:nonexistent',
            },
        ],
    },
    {
        name: 'AdGuard wildcard',
        platform: Platform.AdgAny,
        valid: [
            'third-party',
            'redirect=noop.txt',
            'redirect=noop.js',
        ],
        invalid: [
            {
                raw: 'no-such-modifier',
            },
            {
                raw: 'redirect=no-such-resource',
            },
            // Removed in AdGuard but supported by ABP
            {
                raw: 'webrtc',
            },
        ],
    },
    {
        name: 'uBlock Origin wildcard',
        platform: Platform.UboAny,
        valid: [
            'redirect=noop.txt',
        ],
    },
    {
        name: 'any-product wildcard checks only the existence',
        platform: Platform.Any,
        valid: [
            'third-party',
            'redirect=noop.txt',
            'redirect=noop.js',
        ],
        invalid: [
            {
                raw: 'no-such-modifier',
            },
        ],
    },
    {
        name: 'any-product wildcard checks only the existence, exception rule',
        platform: Platform.Any,
        exceptions: [true],
        valid: [
            // Removed in AdGuard but supported by ABP.
            'webrtc',
            // Block-only for AdGuard, but uBO accepts it in exceptions.
            'all',
            // Supported only by AdGuard.
            'app=com.x',
        ],
    },
];

/**
 * Validates a modifier with the compatibility table.
 *
 * @param raw Modifier text.
 * @param platform Platform to validate against.
 * @param isException Whether the modifier is used in an exception rule.
 *
 * @returns Validation context with the collected issues.
 */
const validateWithTable = (raw: string, platform: Platform, isException?: boolean): ValidationContext => {
    const ctx = new ValidationContext();
    modifiersCompatibilityTable.validate(raw, ctx, platform, isException);
    return ctx;
};

// Titles are passed as %s, because Vitest shortens the $ placeholders.
const RUNS = GROUPS.flatMap((group) => (group.exceptions ?? [undefined]).map((isException) => ({
    title: `${group.name} (isException: ${isException})`,
    group,
    isException,
})));

describe('modifier validation', () => {
    describe.each(RUNS.map((run) => [run.title, run] as const))('%s', (_title, { group, isException }) => {
        const { platform, exactError, valid = [] } = group;
        const invalid = (group.invalid ?? []).map((row) => [row.raw, row] as const);

        test.each(valid)('validator accepts %s', (raw) => {
            const result = modifierValidator.validate([platform], parseModifier(raw), isException);

            expect(result).toEqual({ valid: true });
        });

        test.each(valid)('compatibility table accepts %s', (raw) => {
            const ctx = validateWithTable(raw, platform, isException);

            expect(ctx.valid).toBe(true);
            expect(ctx.issues).toBeNull();
        });

        test.each(invalid)('validator rejects %s', (raw, { error = '' }) => {
            const result = modifierValidator.validate([platform], parseModifier(raw), isException);

            expect(result.valid).toBe(false);
            expect(result.error).toBeDefined();
            expect(exactError ? result.error : result.error?.slice(0, error.length)).toBe(error);
        });

        test.each(invalid)('compatibility table rejects %s', (raw, { issue, data }) => {
            const ctx = validateWithTable(raw, platform, isException);

            expect(ctx.valid).toBe(false);
            expect(ctx.issues?.[0]?.type).toBe('error');

            if (issue) {
                expect(ctx.issues?.[0]?.messageId).toBe(issue);
            }

            if (data) {
                expect(ctx.issues?.[0]?.data).toMatchObject(data);
            }
        });
    });

    // The compatibility table also checks the inverse conflicts of
    // $jsinject, and the validator does not, so the row is not shared.
    test('validator accepts jsinject in an AdGuard exception rule', () => {
        const result = modifierValidator.validate([Platform.AdgOsWindows], parseModifier('jsinject'), true);

        expect(result).toEqual({ valid: true });
    });

    test.each([
        'empty',
        'mp4',
    ])('deprecated modifier %s is valid with a warning', (raw) => {
        const result = modifierValidator.validate([Platform.AdgOsWindows], parseModifier(raw));

        expect(result.valid).toBe(true);
        expect(result.error).toBeUndefined();
        expect(result.warn).toContain('support shall be removed in the future');

        const ctx = validateWithTable(raw, Platform.AdgOsWindows);

        expect(ctx.valid).toBe(true);
        expect(ctx.issues).toEqual([
            expect.objectContaining({ type: 'warn', messageId: `Deprecated modifier: '${raw}'` }),
        ]);
    });
});

describe('validation is skipped for several products', () => {
    const PLATFORM_SETS = [
        [Platform.AdgAny, Platform.UboAny],
        [Platform.AdgAny, Platform.AbpAny],
        [Platform.UboAny, Platform.AbpAny],
        [Platform.AdgAny, Platform.UboAny, Platform.AbpAny],
    ];

    test.each<{ raw: string; isException?: boolean }>([
        // AdGuard-specific modifiers
        { raw: 'app=com.test.app' },
        { raw: 'jsinject' },
        { raw: 'stealth' },
        // uBlock-specific modifier
        { raw: 'popunder' },
        // Removed modifiers
        { raw: 'webrtc' },
        { raw: 'object-subrequest' },
        // Deprecated modifier: there is no warning
        { raw: 'empty' },
        // Invalid value
        { raw: 'domain=~~example.com' },
        // Exception-only for AdGuard
        { raw: 'elemhide', isException: false },
        // Block-only for AdGuard
        { raw: 'all', isException: true },
    ])('$raw', ({ raw, isException }) => {
        for (const platforms of PLATFORM_SETS) {
            expect(modifierValidator.validate(platforms, parseModifier(raw), isException)).toEqual({ valid: true });
        }
    });
});

describe('ModifierValidator.exists', () => {
    /**
     * Returns the modifier node of a row.
     *
     * @param modifier Modifier text or node.
     *
     * @returns Modifier node.
     */
    const toModifier = (modifier: string | Modifier): Modifier => (
        StringUtils.isString(modifier) ? parseModifier(modifier) : modifier
    );

    test.each([
        'app',
        'badfilter',
        'cname',
        'content',
        'cookie',
        'csp',
        'denyallow',
        'document',
        'domain',
        'elemhide',
        'first-party',
        'extension',
        'font',
        'genericblock',
        'generichide',
        'header',
        'hls',
        'image',
        'important',
        'inline-font',
        'inline-script',
        'jsinject',
        'jsonprune',
        'match-case',
        'media',
        'method',
        'network',
        'object',
        'other',
        'permissions',
        'ping',
        'popup',
        'redirect-rule',
        'redirect',
        'referrerpolicy',
        'rewrite',
        'removeheader',
        'removeparam',
        'replace',
        'script',
        'specifichide',
        'stealth',
        'stylesheet',
        'subdocument',
        'third-party',
        'to',
        'urlblock',
        'websocket',
        'xmlhttprequest',
        // not supported by Adg and Ubo but supported by Abp
        'webrtc',
        // noop
        '_',
        // aliases are supported
        '3p',
        'ghide',
        'from',
        'frame',
        // negated modifiers are supported
        '~third-party',
        // not supported by Adg but supported by Ubo
        'popunder',
        'strict1p',
        'strict3p',
        // deprecated modifiers are existent as well (because they are supported)
        // and should be skipped during validation
        'empty',
        'mp4',
        // removed modifiers are not supported but they exist
        // and should be skipped during the validation
        'object-subrequest',
    ])('%s exists', (raw) => {
        expect(modifierValidator.exists(toModifier(raw))).toBe(true);
    });

    test.each([
        'invalid',
        'protobuf',
        // few modifiers are not supported
        'third-party,important',
    ])('%s does not exist', (raw) => {
        expect(modifierValidator.exists(toModifier(raw))).toBe(false);
    });

    test.each([
        {
            name: 'app=com.test.app',
            node: {
                type: 'Modifier',
                name: { type: 'Value', value: 'app' },
                value: { type: 'Value', value: 'com.test.app' },
                exception: false,
            },
            exists: true,
        },
        {
            name: '~third-party',
            node: {
                type: 'Modifier',
                name: { type: 'Value', value: 'third-party' },
                exception: true,
            },
            exists: true,
        },
        {
            name: 'protobuf',
            node: {
                type: 'Modifier',
                name: { type: 'Value', value: 'protobuf' },
                exception: false,
            },
            exists: false,
        },
    ])('modifier node without a location: $name', ({ node, exists }) => {
        expect(modifierValidator.exists(toModifier(node as Modifier))).toBe(exists);
    });
});
