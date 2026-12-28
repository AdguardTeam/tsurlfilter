/**
 * @file Modifier validation table. Every row runs through the public validator
 * and through the compatibility table, which must agree on the verdict.
 */
import { describe, expect, test } from 'vitest';

import { Platform, PlatformExpressionEvaluator } from '../../src/compatibility-tables';
import { ModifierChecks } from '../../src/compatibility-tables/modifier-checks';
import { modifiersCompatibilityTable } from '../../src/compatibility-tables/modifiers';
import { PlatformSpecific, PlatformType } from '../../src/compatibility-tables/platform';
import { SpecificPlatform } from '../../src/compatibility-tables/platform-compat';
import { validate } from '../../src/compatibility-tables/validators';
import { ValidationContext } from '../../src/compatibility-tables/validators/validation-context';
import { parseModifier } from '../../src/parser/fragments';
import { modifierValidator } from '../../src/validator';
import { VALIDATION_ERROR_PREFIX } from '../../src/validator/constants';
import { ProductCode } from '../../src/vocabulary/product-codes';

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
    error: string;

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
 * Modifier that is accepted with a warning.
 */
interface WarnedModifierRow {
    /**
     * Modifier text.
     */
    raw: string;

    /**
     * Warning of the public validator.
     */
    warn: string;

    /**
     * Message id of the compatibility table issue.
     */
    issue: string;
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
     * Modifiers that are accepted with a warning.
     */
    warned?: WarnedModifierRow[];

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
                error: 'Non-existent modifier',
            },
            {
                raw: 'protobuf',
                error: 'Non-existent modifier',
            },
            {
                raw: 'cname',
                error: 'AdGuard System-level App for Windows does not support the modifier',
            },
            {
                raw: 'object-subrequest',
                error: 'Removed and no longer supported modifier',
            },
            {
                raw: 'webrtc',
                error: 'Removed and no longer supported modifier',
            },
            {
                raw: '~popup',
                error: 'Non-negatable modifier',
            },
            {
                raw: '~domain=example.com',
                error: 'Non-negatable modifier',
            },
            {
                raw: '~app',
                error: 'Non-negatable modifier',
            },
            {
                raw: 'domain',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'denyallow',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'network=8.8.8.8',
                error: 'Value is not allowed for the modifier',
            },
            {
                raw: 'third-party=true',
                error: 'Value is not allowed for the modifier',
            },
            {
                raw: '__noop__',
                error: 'Invalid noop modifier',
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
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'extension',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'elemhide',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'genericblock',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'generichide',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'jsinject',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'specifichide',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'stealth',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'urlblock',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'cname',
                error: 'AdGuard System-level App for Windows does not support the modifier',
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
                error: 'Only blocking rules may contain the modifier',
            },
        ],
    },
    {
        name: 'AdGuard, optional value',
        platform: Platform.AdgOsWindows,
        exceptions: [undefined, true],
        valid: [
            'cookie',
            'removeparam',
        ],
    },
    {
        name: 'AdGuard, permissions separators',
        platform: Platform.AdgOsWindows,
        valid: [
            'permissions=storage-access=()|camera=()',
            // the adblockers do not check the directive names
            'permissions=private-state-token-issuance=()',
            String.raw`permissions=camera=()\, geolocation=()`,
            'permissions=geolocation=("https://example.com/?a=b")',
        ],
        invalid: [
            { raw: 'permissions=camera=self', error: 'Value is invalid for the modifier' },
            { raw: 'permissions=camera', error: 'Invalid Permissions-Policy directive for the modifier' },
        ],
    },
    {
        name: 'uBlock Origin, IPv6 addresses in domain lists',
        platform: Platform.UboExtFirefox,
        valid: ['domain=~[::1]|~[::]', 'to=[2001:db8::1]', 'denyallow=[::1]'],
        invalid: [
            { raw: 'domain=[::zz]', error: 'Invalid values for the modifier' },
            { raw: 'domain=::1', error: 'Invalid values for the modifier' },
        ],
    },
    ...[
        Platform.AdgOsWindows,
        Platform.AdgOsAny,
        Platform.AdgExtChrome,
        Platform.AdgExtAny,
        Platform.AdgExtChromeMv3,
        Platform.AdgCbAndroid,
        Platform.AdgCbIos,
        Platform.AdgCbSafari,
        Platform.AdgCbAny,
        Platform.AdgAny,
        Platform.UboExtFirefox,
        Platform.UboAny,
        ...Object.values(PlatformSpecific)
            .filter((browser) => browser.endsWith('_mv3'))
            .map((browser) => new Platform(ProductCode.Ubo, PlatformType.Ext, browser)),
        Platform.AbpExtChrome,
        Platform.AbpExtChromeMv3,
    ].map((platform) => {
        const isApp = platform.type === PlatformType.Os;
        const isSafari = platform === Platform.AdgCbIos || platform === Platform.AdgCbSafari;
        // They use the regular expressions of JavaScript as they are
        const isBrowser = isSafari
            || (platform.product === ProductCode.Adg && platform.type === PlatformType.Ext);
        const isUboLite = platform.product === ProductCode.Ubo && platform.specific?.endsWith('_mv3') === true;
        const isUbo = platform.product === ProductCode.Ubo && !isUboLite;
        // Not the content blocker of Android, uBlock Origin Lite and Adblock Plus
        const hasRegexps = isApp || isBrowser || isUbo || platform === Platform.AdgAny;
        const hasWildcard = hasRegexps && !isUbo && !isSafari;

        const values: [string, boolean][] = [
            ['EXAMPLE.org', true],
            ['example.*', !isUboLite],
            ['~example.*', !isUboLite],
            ['*', hasWildcard],
            ['~*', hasWildcard],
            ['*.example.org', isApp],
            ['*.example.*', isApp],
            ['/a', false],
            ['/a/', hasRegexps],
            ['/[/', false],
            [String.raw`/a\/b/`, hasRegexps],
            [String.raw`/(a\|b)/`, hasRegexps],
            // AdGuard apps and uBlock Origin end the regular expression at an unescaped `/`
            ['/a/b/', isBrowser],
            ['//a/', isBrowser],
            // The apps look only at the character before it
            [String.raw`/a\\/b/`, hasRegexps && !isUbo],
            // They divide the list at an unescaped `|`
            ['/(a|b)/', isBrowser || isUbo],
            ['/|a/', isBrowser || isUbo],
            // They have another syntax
            ['/(?i)a/', isApp],
            // The products read `\|` as `|`, which cannot be repeated, also after another `\`
            [String.raw`/a\|*b/`, false],
            [String.raw`/a\\|*b/`, hasRegexps],
            // The apps read `\$` and `\,` in the same way
            [String.raw`/^\$?a/`, isBrowser || isUbo],
            [String.raw`/a{2\,1}/`, isBrowser || isUbo],
        ];
        const accepted = values.filter(([, isValid]) => isValid).map(([value]) => value);
        // Only new versions of Safari have them
        const warned = isSafari ? accepted.filter((value) => value.startsWith('/')) : [];

        return {
            name: `${platform.toHumanReadable()}, items of a domain list`,
            platform,
            valid: accepted.filter((value) => !warned.includes(value)).map((value) => `domain=${value}`),
            warned: warned.map((value) => ({
                raw: `domain=example.com|${value}|~/a/`,
                warn: `${VALIDATION_ERROR_PREFIX.SAFARI_DOMAIN_REGEXP}: 'domain': '${value}', '/a/'`,
                issue: 'DOMAIN_REGEXP_IN_SAFARI',
            })),
            invalid: values.filter(([, isValid]) => !isValid).map(([value]) => ({
                raw: `domain=example.com|${value}`,
                error: `Invalid values for the modifier: 'domain': '${value.replace(/^~/, '')}'`,
            })),
        };
    }),
    ...[Platform.AdgOsWindows, Platform.AdgExtChrome, Platform.UboExtFirefox].map((platform) => ({
        name: `${platform.toHumanReadable()}, letter case that the product ignores`,
        platform,
        valid: [
            'denyallow=EXAMPLE.org',
            "csp=SCRIPT-SRC 'none'",
            "csp=Script-Src 'self'; UPGRADE-INSECURE-REQUESTS",
        ],
        invalid: [
            { raw: "csp=SCRIPT 'none'", error: 'Invalid CSP directives for the modifier: \'csp\': "SCRIPT"' },
            {
                raw: 'csp="SCRIPT-SRC" \'none\'',
                error: "CSP directives should not be quoted for the modifier: 'csp': 'SCRIPT-SRC'",
            },
        ],
    })),
    {
        name: 'Adblock Plus, $csp directive without a value',
        platform: Platform.AbpExtChrome,
        valid: ["csp=SCRIPT-SRC 'none'"],
        invalid: [{
            raw: 'csp=SCRIPT-SRC',
            error: "No CSP value for the modifier and the directive: 'csp': 'SCRIPT-SRC'",
        }],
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
                raw: 'hls',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'jsonprune',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'csp',
                error: 'Value is required for the modifier',
                issue: "Value is required for the modifier: 'csp'",
            },
            {
                raw: 'permissions',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'redirect',
                error: 'Value is required for the modifier',
                issue: "Value is required for the modifier: 'redirect'",
            },
            {
                raw: 'redirect-rule',
                error: 'Value is required for the modifier',
                issue: "Value is required for the modifier: 'redirect-rule'",
            },
            {
                raw: 'removeheader',
                error: 'Value is required for the modifier',
                issue: "Value is required for the modifier: 'removeheader'",
            },
            {
                raw: 'replace',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'urltransform',
                error: 'Value is required for the modifier',
            },
        ],
    },
    {
        name: 'AdGuard, value required in blocking rules only, exception rule',
        platform: Platform.AdgOsWindows,
        exceptions: [true],
        valid: [
            'hls',
            'jsonprune',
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
                error: 'Value list cannot start with a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot start with a separator' },
            },
            {
                raw: 'domain=example.com||example.org',
                error: 'Empty value specified in the list',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'domain=example.com| |example.org',
                error: 'Empty value specified in the list',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'domain=example.com|example.org|',
                error: 'Value list cannot end with a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot end with a separator' },
            },
            {
                raw: 'domain=~~example.com',
                error: 'Exception marker cannot be followed by another exception marker',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by another exception marker' },
            },
            {
                raw: 'domain=example.org|~|example.com',
                error: 'Exception marker cannot be followed by a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by a separator' },
            },
            {
                raw: 'domain=~ example.com',
                error: 'Exception marker cannot be followed by whitespace',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by whitespace' },
            },
            {
                raw: 'domain=example.com|example..org',
                error: "Invalid values for the modifier: 'domain': 'example..org'",
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['example..org'] },
            },
            {
                raw: 'domain=exam[le.org|example.com|example,org|example or',
                error: "Invalid values for the modifier: 'domain': 'exam[le.org', 'example,org', 'example or'",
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
                error: 'Value list cannot start with a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot start with a separator' },
            },
            {
                raw: 'denyallow=example.com||example.org',
                error: 'Empty value specified in the list',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'denyallow=example.com| |example.org',
                error: 'Empty value specified in the list',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'denyallow=example.com|example.org|',
                error: 'Value list cannot end with a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot end with a separator' },
            },
            {
                raw: 'denyallow=~~example.com',
                error: 'Exception marker cannot be followed by another exception marker',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by another exception marker' },
            },
            {
                raw: 'denyallow=example.org|~|example.com',
                error: 'Exception marker cannot be followed by a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by a separator' },
            },
            {
                raw: 'denyallow=~ example.com',
                error: 'Exception marker cannot be followed by whitespace',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by whitespace' },
            },
            {
                raw: 'denyallow=example.com|example..org',
                error: "Invalid values for the modifier: 'denyallow': 'example..org'",
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['example..org'] },
            },
            {
                raw: 'denyallow=exam[le.org|example.com|example,org|example or',
                error: "Invalid values for the modifier: 'denyallow': 'exam[le.org', 'example,org', 'example or'",
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['exam[le.org', 'example,org', 'example or'] },
            },
            // due to $denyallow restrictions: no wildcard tld, no negation
            {
                raw: 'denyallow=example.*',
                error: "Invalid values for the modifier: 'denyallow': 'example.*'",
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['example.*'] },
            },
            {
                raw: 'denyallow=example.org|test-example.*',
                error: "Invalid values for the modifier: 'denyallow': 'test-example.*'",
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['test-example.*'] },
            },
            {
                raw: 'denyallow=~example.com',
                error: "Values cannot be negated for the modifier: 'denyallow': 'example.com'",
                issue: 'NEGATED_DOMAIN_VALUES',
                data: { values: ['example.com'] },
            },
            {
                raw: 'denyallow=example.com|~example.org',
                error: "Values cannot be negated for the modifier: 'denyallow': 'example.org'",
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
            'app=com.example.*',
            'app=com.ad*',
            'app=org.example.app|org.example.*|/org\\.example\\.[a-z]+/',
            String.raw`app=/^org\.example\.app$\|^org\.example\.[ab].*/`,
            'app=~com.test_example.app',
            'app=Example.exe|com.example.app',
            'app=Example.exe|~com.example.app|com.example.osx',
            // the products use the text as it is
            'app=Example App (x64).exe|~example-helper+.exe',
            'app=com.example..app|Exam[le.exe',
            'app=/usr/bin/a(b|a(b/',
            String.raw`app=Example\,App.exe|com.example.app`,
        ],
        invalid: [
            {
                raw: 'app=|Example.exe|com.example.app',
                error: 'Value list cannot start with a separator',
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot start with a separator' },
            },
            {
                raw: 'app=Example.exe||com.example.app',
                error: 'Empty value specified in the list',
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'app=Example.exe| |com.example.app',
                error: 'Empty value specified in the list',
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'app=Example.exe|com.example.app|',
                error: 'Value list cannot end with a separator',
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot end with a separator' },
            },
            {
                raw: 'app=~~Example.exe',
                error: 'Exception marker cannot be followed by another exception marker',
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by another exception marker' },
            },
            {
                raw: 'app=Example.exe|~|com.example.app',
                error: 'Exception marker cannot be followed by a separator',
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by a separator' },
            },
            {
                raw: 'app=~ Example.exe',
                error: 'Exception marker cannot be followed by whitespace',
                issue: 'APP_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by whitespace' },
            },
            {
                raw: 'app=com.example.app|Example,exe',
                error: "Invalid values for the modifier: 'app': 'Example,exe'",
                issue: 'INVALID_APP_LIST_VALUES',
                data: { values: ['Example,exe'] },
            },
            // a wildcard is allowed only at the end
            ...['*', '*.example', 'com.*.music'].map((name) => ({
                raw: `app=Example.exe|${name}`,
                error: `Invalid values for the modifier: 'app': '${name}'`,
                issue: 'INVALID_APP_LIST_VALUES',
                data: { values: [name] },
            })),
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
                error: 'Value list cannot start with a separator',
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot start with a separator' },
            },
            {
                raw: 'method=get||post',
                error: 'Empty value specified in the list',
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'method=get| |post',
                error: 'Empty value specified in the list',
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'method=get|post|',
                error: 'Value list cannot end with a separator',
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot end with a separator' },
            },
            {
                raw: 'method=~~get',
                error: 'Exception marker cannot be followed by another exception marker',
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by another exception marker' },
            },
            {
                raw: 'method=get|~|put',
                error: 'Exception marker cannot be followed by a separator',
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by a separator' },
            },
            {
                raw: 'method=~ get',
                error: 'Exception marker cannot be followed by whitespace',
                issue: 'METHOD_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by whitespace' },
            },
            {
                raw: 'method=get|connect|disconnect',
                error: "Invalid values for the modifier: 'method': 'disconnect'",
                issue: 'INVALID_METHOD_LIST_VALUES',
                data: { values: ['disconnect'] },
            },
            // the apps accept only lower case
            {
                raw: 'method=GET',
                error: "Invalid values for the modifier: 'method': 'GET'",
                issue: 'INVALID_METHOD_LIST_VALUES',
                data: { values: ['GET'] },
            },
            // due to $method restrictions: no mixed negated and not negated values
            {
                raw: 'method=get|~post',
                // eslint-disable-next-line max-len
                error: "Simultaneous usage of negated and not negated values is forbidden for the modifier: 'method': 'post'",
                issue: 'MIXED_METHOD_NEGATIONS',
                data: { values: ['post'] },
            },
            {
                raw: 'method=~get|post|put',
                // eslint-disable-next-line max-len
                error: "Simultaneous usage of negated and not negated values is forbidden for the modifier: 'method': 'post', 'put'",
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
                error: 'Value list cannot start with a separator',
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot start with a separator' },
            },
            {
                raw: 'stealth=ip||useragent',
                error: 'Empty value specified in the list',
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'stealth=ip| |useragent',
                error: 'Empty value specified in the list',
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'stealth=useragent|dpi|',
                error: 'Value list cannot end with a separator',
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot end with a separator' },
            },
            {
                raw: 'stealth=~~searchqueries',
                error: 'Exception marker cannot be followed by another exception marker',
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by another exception marker' },
            },
            {
                raw: 'stealth=useragent|~|dpi',
                error: 'Exception marker cannot be followed by a separator',
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by a separator' },
            },
            {
                raw: 'stealth=~ dpi',
                error: 'Exception marker cannot be followed by whitespace',
                issue: 'STEALTH_OPTION_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by whitespace' },
            },
            {
                raw: 'stealth=3p-auth|mp3',
                error: "Invalid values for the modifier: 'stealth': 'mp3'",
                issue: 'INVALID_STEALTH_OPTION_LIST_VALUES',
                data: { values: ['mp3'] },
            },
            // due to $stealth restrictions: values should be lowercased, no negate values
            {
                raw: 'stealth=PUSH',
                error: "Invalid values for the modifier: 'stealth': 'PUSH'",
                issue: 'INVALID_STEALTH_OPTION_LIST_VALUES',
                data: { values: ['PUSH'] },
            },
            {
                raw: 'stealth=~ip',
                error: "Values cannot be negated for the modifier: 'stealth': 'ip'",
                issue: 'NEGATED_STEALTH_OPTION_VALUES',
                data: { values: ['ip'] },
            },
            {
                raw: 'stealth=~searchqueries|dpi',
                error: "Values cannot be negated for the modifier: 'stealth': 'searchqueries'",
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
            {
                raw: 'csp=;',
                error: 'Value is invalid for the modifier: \'csp\': ";"',
                issue: 'NO_CSP_DIRECTIVES',
            },
            {
                raw: 'csp=none',
                error: 'Invalid CSP directives for the modifier: \'csp\': "none"',
                issue: 'INVALID_CSP_DIRECTIVES',
                data: { directives: ['none'] },
            },
            {
                raw: 'csp=default',
                error: 'Invalid CSP directives for the modifier: \'csp\': "default"',
                issue: 'INVALID_CSP_DIRECTIVES',
                data: { directives: ['default'] },
            },
            {
                raw: "csp='child-src' 'none'",
                error: "CSP directives should not be quoted for the modifier: 'csp': 'child-src'",
                issue: 'CSP_DIRECTIVE_QUOTED',
                data: { directive: 'child-src' },
            },
            {
                raw: "csp=child-src 'none'; frame src 'self' *; workers 'none'",
                error: 'Invalid CSP directives for the modifier: \'csp\': "frame", "workers"',
                issue: 'INVALID_CSP_DIRECTIVES',
                data: { directives: ['frame', 'workers'] },
            },
            {
                raw: "csp=child-src 'none'; ; worker-src 'none'",
                error: 'Value is invalid for the modifier: \'csp\': "child-src \'none\'; ; worker-src \'none\'"',
                issue: 'EMPTY_CSP_DIRECTIVE',
            },
        ],
    },
    ...[Platform.AdgOsWindows, Platform.AdgExtChrome, Platform.UboExtChrome, Platform.AbpExtChrome].map((platform) => ({
        name: `${platform.toHumanReadable()}, CSP directives that send reports`,
        platform,
        exactError: true,
        invalid: ['report-uri', 'report-to', 'report-uri /csp', 'Report-To /csp'].map((value) => {
            const [directive] = value.split(' ');
            return {
                raw: `csp=${value}`,
                error: `CSP directive that sends reports is forbidden for the modifier: 'csp': '${directive}'`,
                issue: 'FORBIDDEN_CSP_DIRECTIVE',
                data: { directive },
            };
        }),
    })),
    ...[Platform.AdgAny, Platform.AdgExtChrome, Platform.UboExtChrome].map((platform) => ({
        name: `${platform.toHumanReadable()}, CSP directives that send reports, after a comma`,
        platform,
        exactError: true,
        valid: [String.raw`csp=script-src 'self'\, report-uris`, 'csp=img-src https://example.com/report-uri'],
        invalid: [
            [String.raw`csp=script-src 'self'\, report-uri /x`, 'report-uri'],
            [String.raw`csp=script-src 'self'\,Report-To x`, 'Report-To'],
        ].map(([raw, directive]) => ({
            raw,
            error: `CSP directive that sends reports is forbidden for the modifier: 'csp': '${directive}'`,
            issue: 'FORBIDDEN_CSP_DIRECTIVE',
            data: { directive },
        })),
    })),
    {
        name: 'AdGuard apps, CSP directives that send reports, after a comma',
        platform: Platform.AdgOsWindows,
        valid: [String.raw`csp=script-src 'self'\, report-uri /x`],
    },
    {
        name: 'Adblock Plus, CSP directives without a value',
        platform: Platform.AbpExtChrome,
        exactError: true,
        invalid: [
            {
                raw: 'csp=script-src',
                error: "No CSP value for the modifier and the directive: 'csp': 'script-src'",
                issue: 'CSP_DIRECTIVE_NO_VALUE',
                data: { directive: 'script-src' },
            },
            {
                raw: "csp=child-src 'none'; frame-src; worker-src 'none'",
                error: "No CSP value for the modifier and the directive: 'csp': 'frame-src'",
                issue: 'CSP_DIRECTIVE_NO_VALUE',
                data: { directive: 'frame-src' },
            },
        ],
    },
    {
        name: 'AdGuard apps, values that the products accept',
        platform: Platform.AdgOsWindows,
        valid: [
            'csp=script-src',
            'csp=upgrade-insecure-requests',
            "csp=child-src 'none'; frame-src; worker-src 'none'",
            'domain=~[::1]|~[::]',
        ],
        invalid: [{ raw: 'domain=[::zz]', error: 'Invalid values for the modifier' }],
    },
    {
        name: 'AdGuard browser extension, values that the product accepts',
        platform: Platform.AdgExtChrome,
        valid: [
            'csp=upgrade-insecure-requests',
            'domain=[::1]',
            'method=POST|Get|Trace',
        ],
        invalid: [{ raw: 'method=DISCONNECT', error: 'Invalid values for the modifier' }],
    },
    {
        name: 'uBlock Origin, methods',
        platform: Platform.UboExtChrome,
        valid: [
            'method=connect|delete|get|head|options|patch|post|put',
            'method=~CONNECT|~get',
        ],
        invalid: [
            { raw: 'method=Post', error: 'Invalid values for the modifier' },
            { raw: 'method=trace', error: 'Invalid values for the modifier' },
        ],
    },
    {
        name: 'AdGuard apps, methods',
        platform: Platform.AdgOsWindows,
        valid: ['method=connect|delete|get|head|options|patch|post|put|trace'],
        invalid: [
            { raw: 'method=TRACE', error: 'Invalid values for the modifier' },
            { raw: 'method=GET', error: 'Invalid values for the modifier' },
        ],
    },
    {
        name: 'Adblock Plus, IPv6 address in a domain list',
        platform: Platform.AbpExtChrome,
        valid: ['domain=~[::1]|~[::]'],
        invalid: [{ raw: 'domain=[::zz]', error: 'Invalid values for the modifier' }],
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
            'permissions=geolocation=(SELF)',
            'permissions=geolocation=(self "https://example.com")',
            'permissions=geolocation=("https://example.com" "https://*.example.com")',
            'permissions=geolocation=("https://example.com"  "https://*.example.com")',
            // multiple permissions
            'permissions=storage-access=()\\, camera=()',
            'permissions=join-ad-interest-group=()\\, run-ad-auction=()\\, browsing-topics=()',
            'permissions=ch-ua-wow64=()',
            // AdGuard apps do not read this `$` as the start of the modifiers
            'permissions=camera=("https://example.com/$")',
        ],
    },
    {
        name: 'AdGuard, invalid permissions',
        platform: Platform.AdgOsWindows,
        exactError: true,
        invalid: [
            {
                raw: 'permissions=Wi Fi=()',
                error: "Invalid Permissions-Policy directive for the modifier: 'permissions': 'Wi Fi'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid permission directive' },
            },
            {
                raw: 'permissions=wi_fi=()',
                error: "Invalid Permissions-Policy directive for the modifier: 'permissions': 'wi_fi'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid permission directive' },
            },
            {
                raw: 'permissions=autoplay=self',
                error: "Value is invalid for the modifier: 'permissions'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid allowlist format' },
            },
            {
                raw: 'permissions=autoplay=none',
                error: "Value is invalid for the modifier: 'permissions'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid allowlist format' },
            },
            // quotes are checked first
            {
                raw: "permissions=autoplay=('*')",
                // eslint-disable-next-line max-len
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'autoplay': '*'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            // so after quotes are corrected, the origin is being validated
            {
                raw: 'permissions=autoplay=("*")',
                // eslint-disable-next-line max-len
                error: "Origins in the value are invalid for the modifier and the directive: 'permissions': 'autoplay': '*'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=autoplay=(',
                error: "Value is invalid for the modifier: 'permissions'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid allowlist format' },
            },
            {
                raw: 'permissions=autoplay=)',
                error: "Value is invalid for the modifier: 'permissions'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid allowlist format' },
            },
            {
                raw: 'permissions=autoplay=())',
                // eslint-disable-next-line max-len
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'autoplay': ')'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(() "https://example.com")',
                // eslint-disable-next-line max-len
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'autoplay': '()'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(* "https://example.com")',
                // eslint-disable-next-line max-len
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'autoplay': '*'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(* self)',
                // eslint-disable-next-line max-len
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'autoplay': '*'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(hello "https://example.com")',
                // eslint-disable-next-line max-len
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'autoplay': 'hello'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=("https://example.com""https://example.org")',
                // eslint-disable-next-line max-len
                error: 'Origins in the value are invalid for the modifier and the directive: \'permissions\': \'autoplay\': \'https://example.com""https://example.org\'',
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=autoplay=(\t"https://example.com")',
                // eslint-disable-next-line max-len
                error: 'Double quotes should be used for origins in the value of the modifier: \'permissions\': \'autoplay\': \'\t"https://example.com"\'',
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                // Only a space can be between two origins
                raw: 'permissions=autoplay=("https://example.com"\t"https://example.org")',
                // eslint-disable-next-line max-len
                error: 'Origins in the value are invalid for the modifier and the directive: \'permissions\': \'autoplay\': \'https://example.com"\t"https://example.org\'',
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=autoplay=("https://example.com\t")',
                // eslint-disable-next-line max-len
                error: "Origins in the value are invalid for the modifier and the directive: 'permissions': 'autoplay': 'https://example.com\t'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=autoplay=("hello" "https://example.com")',
                // eslint-disable-next-line max-len
                error: "Origins in the value are invalid for the modifier and the directive: 'permissions': 'autoplay': 'hello'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=autoplay=("hello" "world")',
                // eslint-disable-next-line max-len
                error: "Origins in the value are invalid for the modifier and the directive: 'permissions': 'autoplay': 'hello', 'world'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=geolocation=(https://example.com https://*.example.com)',
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'geolocation': 'https://example.com'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: "permissions=geolocation=('https://example.com' 'https://*.example.com')",
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'geolocation': 'https://example.com'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: "permissions=autoplay=()\\, geolocation=('self')",
                // eslint-disable-next-line max-len
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'geolocation': 'self'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=(() self))',
                // eslint-disable-next-line max-len
                error: "Double quotes should be used for origins in the value of the modifier: 'permissions': 'autoplay': '()'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Double quotes should be used for origins' },
            },
            {
                raw: 'permissions=autoplay=("()" self)',
                // eslint-disable-next-line max-len
                error: "Origins in the value are invalid for the modifier and the directive: 'permissions': 'autoplay': '()'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid origin URL' },
            },
            {
                raw: 'permissions=geolocation=("https://example.com", "https://*.example.com")',
                error: 'Unescaped comma in the value is not allowed for the modifier: \'permissions\': \'geolocation=("https://example.com", "https://*.example.com")\'',
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Unescaped comma in permission' },
            },
            // the wrong policy is reported, not the last one
            {
                raw: 'permissions=Autoplay=*|camera=()',
                error: "Invalid Permissions-Policy directive for the modifier: 'permissions': 'Autoplay'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Invalid permission directive', permission: 'Autoplay=*' },
            },
            {
                raw: 'permissions=usb=()|midi=(),x|hid=()',
                error: "Unescaped comma in the value is not allowed for the modifier: 'permissions': 'midi=(),x'",
                issue: 'INVALID_PERMISSIONS_VALUE',
                data: { message: 'Unescaped comma in permission', permission: 'midi=(),x' },
            },
            {
                raw: 'permissions=camera=("https://example.com/$a")',
                error: `${VALIDATION_ERROR_PREFIX.DOLLAR_SIGN}: 'permissions'`,
                issue: `${VALIDATION_ERROR_PREFIX.DOLLAR_SIGN}: 'permissions'`,
            },
            {
                raw: 'permissions=storage-access=()\\, \\, camera=()',
                error: "Value is invalid for the modifier: 'permissions'",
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
                error: "Invalid Referrer-Policy directive for the modifier: 'referrerpolicy': 'autoplay=self'",
                issue: 'INVALID_REFERRER_POLICY_DIRECTIVE',
            },
            {
                raw: 'referrerpolicy=no-origin',
                error: "Invalid Referrer-Policy directive for the modifier: 'referrerpolicy': 'no-origin'",
                issue: 'INVALID_REFERRER_POLICY_DIRECTIVE',
                data: { value: 'no-origin' },
            },
            // non-latin "o" in "origin"
            {
                raw: 'referrerpolicy=оrigin',
                error: "Invalid Referrer-Policy directive for the modifier: 'referrerpolicy': 'оrigin'",
                issue: 'INVALID_REFERRER_POLICY_DIRECTIVE',
            },
            {
                raw: '~referrerpolicy=same-origin',
                error: "Non-negatable modifier: 'referrerpolicy'",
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
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=hd-main.js',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect-rule=nonexistent',
                error: "Value is invalid for the modifier: 'redirect-rule'",
            },
            // Only uBlock Origin has this keyword.
            {
                raw: 'redirect=none',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            // Domain-form aliases are declared by the uBO entry only.
            {
                raw: 'redirect=google-analytics.com/analytics.js',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=static.chartbeat.com/chartbeat.js',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=nonexistent-resource',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=scorecardresearch.com/beacon.js',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=nowebrtc',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=no-topics',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=no-protected-audience',
                error: "Value is invalid for the modifier: 'redirect'",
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
            '~popup',
            'object-subrequest',
            '____',
        ],
        invalid: [
            {
                raw: 'not-existent',
                error: 'Non-existent modifier',
            },
            {
                raw: 'protobuf',
                error: 'Non-existent modifier',
            },
            {
                raw: 'webrtc',
                error: 'Removed and no longer supported modifier',
            },
            {
                raw: 'genericblock',
                error: 'uBlock Origin Browser Extension for Firefox does not support the modifier',
            },
            {
                raw: 'app=com.test.app',
                error: 'uBlock Origin Browser Extension for Firefox does not support the modifier',
            },
            {
                raw: 'jsinject',
                error: 'uBlock Origin Browser Extension for Firefox does not support the modifier',
            },
            {
                raw: '~important',
                error: 'Non-negatable modifier',
            },
            {
                raw: '~domain=example.com',
                error: 'Non-negatable modifier',
            },
            {
                raw: 'domain',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'denyallow',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'third-party=true',
                error: 'Value is not allowed for the modifier',
            },
            {
                raw: '__-__',
                error: 'Invalid noop modifier',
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
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'ehide',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'generichide',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'specifichide',
                error: 'Only exception rules may contain the modifier',
            },
        ],
    },
    {
        name: 'uBlock Origin, exception rules',
        platform: Platform.UboExtFirefox,
        exceptions: [true],
        valid: [
            'popunder',
            'elemhide',
        ],
        invalid: [
            {
                raw: 'important',
                error: 'Only blocking rules may contain the modifier',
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
                error: 'Value list cannot start with a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot start with a separator' },
            },
            {
                raw: 'domain=example.com||example.org',
                error: 'Empty value specified in the list',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'domain=example.com| |example.org',
                error: 'Empty value specified in the list',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Empty value specified in the list' },
            },
            {
                raw: 'domain=example.com|example.org|',
                error: 'Value list cannot end with a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Value list cannot end with a separator' },
            },
            {
                raw: 'domain=~~example.com',
                error: 'Exception marker cannot be followed by another exception marker',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by another exception marker' },
            },
            {
                raw: 'domain=example.org|~|example.com',
                error: 'Exception marker cannot be followed by a separator',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by a separator' },
            },
            {
                raw: 'domain=~ example.com',
                error: 'Exception marker cannot be followed by whitespace',
                issue: 'DOMAIN_LIST_PARSE_ERROR',
                data: { message: 'Exception marker cannot be followed by whitespace' },
            },
            {
                raw: 'domain=example.com|example..org',
                error: "Invalid values for the modifier: 'domain': 'example..org'",
                issue: 'INVALID_DOMAIN_LIST_VALUES',
                data: { values: ['example..org'] },
            },
            {
                raw: 'domain=exam[le.org|example.com|example,org|example or',
                error: "Invalid values for the modifier: 'domain': 'exam[le.org', 'example,org', 'example or'",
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
            'redirect=none',
            'redirect-rule=none:10',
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
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=1x1-transparent-gif',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            // A suffix without a number is not a priority
            {
                raw: 'redirect=noop.js:',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=noop.js:abc',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            // The priority is only at the end
            {
                raw: 'redirect=noop:99.js',
                error: "Value is invalid for the modifier: 'redirect'",
            },
        ],
    },
    {
        name: 'uBlock Origin Lite, redirect resources',
        platform: Platform.UboExtChromeMv3,
        valid: ['redirect=noop.js', 'redirect=noop.js:15'],
        invalid: ['none', 'noop.js:-1', 'noop:99.js', '%noop.js'].map((name) => ({
            raw: `redirect=${name}`,
            error: "Value is invalid for the modifier: 'redirect'",
        })),
    },
    {
        name: 'Adblock Plus, supported',
        platform: Platform.AbpExtChrome,
        valid: [
            'domain=example.com',
            'third-party',
            'rewrite=abp-resource:blank-js',
        ],
        invalid: [
            {
                raw: 'not-existent',
                error: 'Non-existent modifier',
            },
            {
                raw: 'protobuf',
                error: 'Non-existent modifier',
            },
            {
                raw: 'object-subrequest',
                error: 'Adblock Plus Browser Extension for Chrome does not support the modifier',
            },
            {
                raw: 'app=com.test.app',
                error: 'Adblock Plus Browser Extension for Chrome does not support the modifier',
            },
            {
                raw: 'jsinject',
                error: 'Adblock Plus Browser Extension for Chrome does not support the modifier',
            },
            {
                raw: 'denyallow',
                error: 'Adblock Plus Browser Extension for Chrome does not support the modifier',
            },
            {
                raw: '~popup',
                error: 'Non-negatable modifier',
            },
            {
                raw: '~domain=example.com',
                error: 'Non-negatable modifier',
            },
            {
                raw: 'domain',
                error: 'Value is required for the modifier',
            },
            {
                raw: 'third-party=true',
                error: 'Value is not allowed for the modifier',
            },
            {
                raw: '___',
                error: 'Adblock Plus Browser Extension for Chrome does not support the modifier',
            },
            {
                raw: 'rewrite',
                error: 'Value is required for the modifier',
            },
            {
                raw: '~rewrite=abp-resource:blank-js',
                error: 'Non-negatable modifier',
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
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'genericblock',
                error: 'Only exception rules may contain the modifier',
            },
            {
                raw: 'generichide',
                error: 'Only exception rules may contain the modifier',
            },
        ],
    },
    {
        name: 'Adblock Plus, redirect resources',
        platform: Platform.AbpExtChrome,
        invalid: [
            // ABP knows only `blank-js`, and only with the prefix
            {
                raw: 'rewrite=blank-js',
                error: "Value is invalid for the modifier: 'rewrite'",
            },
            {
                raw: 'rewrite=abp-resource:noopjs',
                error: "Value is invalid for the modifier: 'rewrite'",
            },
            {
                raw: 'rewrite=abp-resource:nonexistent',
                error: "Value is invalid for the modifier: 'rewrite'",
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
                error: "Non-existent modifier: 'no-such-modifier'",
            },
            {
                raw: 'redirect=no-such-resource',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            {
                raw: 'redirect=abp-resource:blank-js',
                error: "Value is invalid for the modifier: 'redirect'",
            },
            // Removed in AdGuard but supported by ABP
            {
                raw: 'webrtc',
                error: "Removed and no longer supported modifier: 'webrtc'",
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
                error: 'Non-existent modifier',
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
        const warned = (group.warned ?? []).map((row) => [row.raw, row] as const);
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

        test.each(warned)('%s has a warning', (raw, { warn, issue }) => {
            expect(modifierValidator.validate([platform], parseModifier(raw), isException))
                .toEqual({ valid: true, warn });

            const ctx = validateWithTable(raw, platform, isException);

            expect(ctx.valid).toBe(true);
            expect(ctx.issues?.map(({ type, messageId }) => [type, messageId])).toEqual([['warn', issue]]);
        });

        test.each(invalid)('validator rejects %s', (raw, { error }) => {
            const result = modifierValidator.validate([platform], parseModifier(raw), isException);

            expect(result.valid).toBe(false);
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
        ['empty', Platform.AdgOsWindows, 'now but the support shall be removed in the future'],
        ['mp4', Platform.AdgOsWindows, 'now but the support shall be removed in the future'],
        ['webrtc', Platform.AbpExtChrome, 'it has no effect'],
    ] as const)('deprecated modifier %s is valid with a warning', (raw, platform, warning) => {
        const result = modifierValidator.validate([platform], parseModifier(raw));

        expect(result.valid).toBe(true);
        expect(result.error).toBeUndefined();
        expect(result.warn).toContain(warning);

        const ctx = validateWithTable(raw, platform);

        expect(ctx.valid).toBe(true);
        expect(ctx.issues).toEqual([
            expect.objectContaining({ type: 'warn', messageId: `Deprecated modifier: '${raw}'` }),
        ]);
    });
});

describe('characters of the modifier list in a value', () => {
    const { DOLLAR_SIGN, UNESCAPED_COMMA } = VALIDATION_ERROR_PREFIX;

    test.each([
        [String.raw`cookie=/a\,b/`, []],
        ['cookie=/a,b/', [UNESCAPED_COMMA]],
        ['cookie=/a$b/', [DOLLAR_SIGN]],
        ['cookie=/a$B/', [DOLLAR_SIGN]],
        ['cookie=/a$~b/', [DOLLAR_SIGN]],
        ['cookie=a$', [DOLLAR_SIGN]],
        ['cookie=$a', [DOLLAR_SIGN]],
        ['cookie=/a,b$c/', [UNESCAPED_COMMA, DOLLAR_SIGN]],
        [String.raw`cookie=/a$b\$/`, [DOLLAR_SIGN]],
        [String.raw`cookie=/a$b\d/`, [DOLLAR_SIGN]],
        [String.raw`cookie=/a\$b/`, []],
        ['cookie=/a$/', []],
        ['cookie=/a$|b/', []],
        ['cookie=a$.b', [DOLLAR_SIGN]],
        ['cookie=a$./b/', [DOLLAR_SIGN]],
        ['cookie=a/b$.c', []],
        // From the last `$`, the apps go to the last one before the nearest `/`
        ['cookie=/a$b/c$/', []],
        ['cookie=/a$b$./', []],
        ['cookie=a$b/c$/', [DOLLAR_SIGN]],
        ['cookie=/a$b/c$./d$./', []],
    ])('%s', (raw, expected) => {
        const modifier = parseModifier(raw);
        const messages = expected.map((prefix) => `${prefix}: 'cookie'`);

        expect(modifierValidator.validate([Platform.AdgOsWindows], modifier))
            .toEqual(messages.length > 0 ? { valid: false, error: messages[0] } : { valid: true });
        expect(modifierValidator.validate([Platform.AdgExtChrome], modifier))
            .toEqual(messages.length > 0 ? { valid: true, warn: messages.join('; ') } : { valid: true });
        expect(modifierValidator.validate([Platform.UboExtChrome], parseModifier(raw.replace('cookie', 'removeparam'))))
            .toEqual({ valid: true });

        for (const [platform, type] of [[Platform.AdgOsWindows, 'error'], [Platform.AdgExtChrome, 'warn']] as const) {
            expect((validateWithTable(raw, platform).issues ?? []).map((issue) => [issue.type, issue.messageId]))
                .toEqual(messages.map((message) => [type, message]));
        }
    });
});

describe('characters of the modifier list in a value for DNS products', () => {
    const HOME = Platform.AdgDnsHome;
    const CLOUD = Platform.AdgDnsCloud;
    const APPS = Platform.AdgDnsApps;
    const ANY = Platform.AdgDnsAny;

    test.each([
        ['a,b', "','", [HOME, CLOUD, APPS, ANY]],
        ['a$b', "'$'", [HOME, CLOUD, APPS, ANY]],
        ['a$b,c$d', "'$', ','", [HOME, CLOUD, APPS, ANY]],
        // The apps have no escapes
        [String.raw`a\,b`, "','", [APPS, ANY]],
        [String.raw`a\$b`, "'$'", [APPS, ANY]],
        ['a', '', []],
    ])('%s: %s on [%s]', (value, characters, expected) => {
        const modifier = parseModifier(`cookie=${value}`);

        for (const platform of [HOME, CLOUD, APPS, ANY]) {
            const problems = expected.includes(platform) ? [{
                message: `${VALIDATION_ERROR_PREFIX.DNS_LIST_CHARACTERS}: 'cookie': ${characters}`,
                isWarning: false,
            }] : [];

            expect(ModifierChecks.checkListCharacters(modifier, platform)).toEqual(problems);
        }
    });

    test('can be escaped in $client for all products, because the apps do not have it', () => {
        for (const platform of [HOME, CLOUD, ANY]) {
            expect(ModifierChecks.checkListCharacters(parseModifier(String.raw`client=a\,b\$c`), platform)).toEqual([]);
            expect(ModifierChecks.checkListCharacters(parseModifier('client=a,b'), platform)).toHaveLength(1);
        }
    });
});

describe('several DNS products', () => {
    const HOME = Platform.AdgDnsHome;
    const CLOUD = Platform.AdgDnsCloud;
    const APPS = Platform.AdgDnsApps;

    test.each<[string, Platform[], boolean]>([
        // Only AdGuard Home and AdGuard DNS read it as any TLD
        ['denyallow=example.*', [HOME, CLOUD], true],
        ['denyallow=example.*', [HOME, APPS], false],
        ['denyallow=example.*', [HOME, CLOUD, APPS], false],
        // Only the apps ignore the dot at the end
        ['denyallow=example.com.', [APPS], true],
        ['denyallow=example.com.', [CLOUD, APPS], false],
        ['denyallow=example.com', [HOME, CLOUD, APPS], true],
        ['important', [HOME, CLOUD, APPS], true],
        ['third-party', [HOME, APPS], false],
        // Only AdGuard Home has it
        ['ctag=device_phone', [HOME, CLOUD, APPS], true],
        ['ctag=device_car', [HOME, CLOUD, APPS], false],
        ['ctag=device_phone', [CLOUD, APPS], false],
        // AdGuard Home does not have it
        ['respgeo=US', [HOME, CLOUD], true],
        ['respgeo=USA', [HOME, CLOUD], false],
        // Only the apps know the number of a type, and only AdGuard Home and AdGuard DNS know `SRV` records
        ['dnstype=TYPE65', [APPS], true],
        ['dnstype=TYPE65', [HOME, APPS], false],
        ['dnsrewrite=NOERROR;SRV;1 2 3 example.com', [HOME, CLOUD], true],
        ['dnsrewrite=NOERROR;SRV;1 2 3 example.com', [CLOUD, APPS], false],
    ])('%s on [%s] is valid: %s, in any order', (raw, platforms, expected) => {
        const modifier = parseModifier(raw);

        expect(modifierValidator.validate(platforms, modifier).valid).toBe(expected);
        expect(modifierValidator.validate([...platforms].reverse(), modifier).valid).toBe(expected);
    });

    test.each([
        'badfilter',
        'denyallow=example.com',
        'denyallow=example.com.',
        'denyallow=example.*',
        'denyallow=a_b.com',
        'denyallow=xn--a.com',
        'domain=example.com',
        'client=192.0.2.1',
        'client=~',
        String.raw`client=a\,b`,
        'ctag=device_phone',
        'ctag=device_car',
        'dnsrewrite=NXDOMAIN',
        'dnsrewrite=nxdomain',
        'dnsrewrite=NOERROR;SRV;1 2 3 example.com',
        'dnstype=A',
        'dnstype=A|~A',
        'dnstype=TYPE65',
        'dnstype=RKEY',
        'respgeo=US',
        'respgeo=USA',
    ])('%s gives the same answer for all products as for `adg_dns_any`', (raw) => {
        const modifier = parseModifier(raw);

        expect(modifierValidator.validate(PlatformExpressionEvaluator.evaluate('adg_dns_any'), modifier).valid)
            .toBe(modifierValidator.validate([Platform.AdgDnsAny], modifier).valid);
    });

    test('for the other products, the first platform decides', () => {
        const modifier = parseModifier('cookie=/a$b/');

        expect(modifierValidator.validate([Platform.AdgExtChrome, Platform.AdgOsWindows], modifier).valid).toBe(true);
        expect(modifierValidator.validate([Platform.AdgOsWindows, Platform.AdgExtChrome], modifier).valid).toBe(false);
    });
});

test.each([
    ['app=Example,App.exe', 'Example,App.exe'],
    ['app=com.example|,App.exe', ',App.exe'],
])('a comma that makes the format of a value invalid is reported once: %s', (raw, name) => {
    for (const platform of [Platform.AdgOsWindows, Platform.AdgOsMac]) {
        const { error, warn } = modifierValidator.validate([platform], parseModifier(raw));

        expect(error).toBe(`${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'app': '${name}'`);
        expect(warn).toBeUndefined();
        expect(validateWithTable(raw, platform).issues).toHaveLength(1);
    }
});

test('the compatibility table checks the characters of a value also after another error', () => {
    const { issues } = validateWithTable('~cookie=/a,b/', Platform.AdgOsWindows);

    expect(issues?.map(({ messageId }) => messageId)).toEqual([
        `${VALIDATION_ERROR_PREFIX.NOT_NEGATABLE_MODIFIER}: 'cookie'`,
        `${VALIDATION_ERROR_PREFIX.UNESCAPED_COMMA}: 'cookie'`,
    ]);
});

test('an invalid deprecated modifier has the error and the warning', () => {
    const modifier = parseModifier('empty=a');
    const result = modifierValidator.validate([Platform.AdgOsWindows], modifier);

    expect(result.valid).toBe(false);
    expect(result.error).toBe("Value is not allowed for the modifier: 'empty'");
    expect(result.warn).toContain('support shall be removed in the future');
});

test('a name in upper case is only a warning if every platform is an AdGuard app', () => {
    const modifier = parseModifier('SCRIPT');

    expect(modifierValidator.validate([Platform.AdgOsWindows, Platform.AdgOsMac], modifier).valid).toBe(true);
    expect(modifierValidator.validate([Platform.AdgOsWindows, Platform.AdgExtChrome], modifier).valid).toBe(false);
    expect(() => modifierValidator.validate([], modifier)).toThrow('At least one platform');
});

describe('validation is skipped for several products', () => {
    const PLATFORM_SETS = [
        [Platform.AdgAny, Platform.UboAny],
        [Platform.AdgAny, Platform.AbpAny],
        [Platform.UboAny, Platform.AbpAny],
        [Platform.AdgAny, Platform.UboAny, Platform.AbpAny],
        [Platform.AdgAny, Platform.AdgDnsAny],
        [Platform.AdgDnsHome, Platform.AdgOsWindows],
    ];

    test.each<{ raw: string; isException?: boolean }>([
        // AdGuard-specific modifiers
        { raw: 'app=com.test.app' },
        { raw: 'jsinject' },
        { raw: 'stealth' },
        // uBlock-specific modifier
        { raw: 'cname' },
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
        // a value does not matter
        'app=com.test.app',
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
        expect(modifierValidator.exists(parseModifier(raw))).toBe(true);
    });

    test.each([
        'invalid',
        'protobuf',
        // few modifiers are not supported
        'third-party,important',
    ])('%s does not exist', (raw) => {
        expect(modifierValidator.exists(parseModifier(raw))).toBe(false);
    });
});

describe('agreement of the modifier validator and the compatibility table', () => {
    const VALUES = [
        '',
        '=a',
        '=/a,b/',
        String.raw`=a\,b`,
        '=example.com',
        '=%noop.js',
        "=frame-src 'none'",
        '=report-uri',
        '=camera=()',
        '=GET',
        '=/a$b/',
        String.raw`=script-src 'self'\, report-to x`,
    ];

    test.each([
        Platform.AdgOsWindows,
        Platform.AdgExtChrome,
        Platform.AdgCbSafari,
        Platform.AdgAny,
        Platform.AdgDnsHome,
        Platform.AdgDnsCloud,
        Platform.AdgDnsApps,
        Platform.AdgDnsAny,
        Platform.UboExtFirefox,
        Platform.AbpExtChrome,
        Platform.Any,
    ])('every modifier for %s', (platform) => {
        // `Platform.Any` does not contain the DNS products
        const names = [Platform.Any, Platform.AdgDnsAny]
            .flatMap((products) => [...modifiersCompatibilityTable.getAll(products).keys()]);
        const differences: string[] = [];

        for (const name of names.flatMap((known) => [known, known.toUpperCase(), `~${known}`])) {
            for (const text of VALUES.map((value) => `${name}${value}`)) {
                const modifier = parseModifier(text);

                for (const isException of [false, true]) {
                    const result = modifierValidator.validate([platform], modifier, isException);
                    const context = new ValidationContext();
                    modifiersCompatibilityTable.validate(modifier, context, platform, isException);
                    const hasWarning = context.issues?.some(({ type }) => type !== 'error') ?? false;

                    if (context.valid !== result.valid || (result.valid && hasWarning !== Boolean(result.warn))) {
                        differences.push(text);
                    }
                }
            }
        }

        expect(names.length).toBeGreaterThan(0);
        expect(differences).toEqual([]);
    });
});

test.each([
    ['csp_value', 'script-src'],
    ['csp_value', String.raw`script-src 'self'\, report-uri /x`],
    ['pipe_separated_domains', '/a/'],
    ['pipe_separated_domains', '*'],
    ['pipe_separated_domains', '*.example.org'],
    ['pipe_separated_methods', 'GET'],
    ['pipe_separated_methods', 'trace'],
])('%s is as strict for any product as without a platform: %s', (name, value) => {
    for (const platform of [undefined, Platform.Any]) {
        const context = new ValidationContext();
        validate(name, value, context, platform);
        expect(context.valid).toBe(false);
    }
});

describe('value validators', () => {
    const getIssues = (name: string, value: string): string[] => {
        const context = new ValidationContext();
        validate(name, value, context);
        return (context.issues ?? []).map(({ messageId }) => messageId);
    };

    test.each([
        ['csp_value', 'EMPTY_CSP_VALUE'],
        ['pipe_separated_client_tags', 'EMPTY_DNS_LIST'],
        ['pipe_separated_clients', 'EMPTY_DNS_LIST'],
        ['pipe_separated_dns_types', 'EMPTY_DNS_LIST'],
        ['pipe_separated_response_locations', 'EMPTY_DNS_LIST'],
        ['permissions_value', 'EMPTY_PERMISSIONS_VALUE'],
        ['pipe_separated_apps', 'EMPTY_APP_LIST'],
        ['pipe_separated_denyallow_domains', 'EMPTY_DOMAIN_LIST'],
        ['pipe_separated_domains', 'EMPTY_DOMAIN_LIST'],
        ['pipe_separated_methods', 'EMPTY_METHOD_LIST'],
        ['pipe_separated_stealth_options', 'EMPTY_STEALTH_OPTION_LIST'],
        ['referrerpolicy_value', 'EMPTY_REFERRER_POLICY_VALUE'],
        ['regexp', 'EMPTY_REGEXP'],
        ['url', 'EMPTY_URL'],
    ])('%s reports an empty value', (name, issue) => {
        expect(getIssues(name, '')).toEqual([issue]);
    });

    test('pipe_separated_denyallow_domains reports a negated domain once for DNS products', () => {
        const context = new ValidationContext();
        validate('pipe_separated_denyallow_domains', '~a.com|b', context, Platform.AdgDnsHome);

        expect(context.issues?.map(({ messageId, data }) => [messageId, data?.values])).toEqual([
            ['NEGATED_DOMAIN_VALUES', ['a.com']],
            ['INVALID_DOMAIN_LIST_VALUES', ['b']],
        ]);
    });

    test('dns_rewrite_value reports an empty value for every product', () => {
        for (const platform of [Platform.AdgDnsHome, Platform.AdgDnsCloud, Platform.AdgDnsApps, Platform.AdgDnsAny]) {
            const context = new ValidationContext();
            validate('dns_rewrite_value', '', context, platform);

            expect(context.issues?.map(({ messageId, data }) => [messageId, data?.message]))
                .toEqual([['INVALID_DNS_REWRITE', 'Wrong number of parts']]);
        }
    });

    test.each([
        ['dns_rewrite_value', 'NOERROR;SRV;1 2 3 example.net', ['INVALID_DNS_REWRITE']],
        ['pipe_separated_dns_types', 'A', []],
        ['pipe_separated_dns_types', 'NOTYPE|A|~A', ['INVALID_DNS_LIST_VALUES', 'REPEATED_DNS_TYPES']],
        ['pipe_separated_dns_types', 'TYPE65', ['INVALID_DNS_LIST_VALUES']],
        ['pipe_separated_dns_types', 'RESINFO', ['INVALID_DNS_LIST_VALUES']],
        ['regexp', 'a', []],
        ['regexp', '/a/', []],
        ['regexp', '[', ['INVALID_REGEXP']],
        ['regexp', '/+/', ['INVALID_REGEXP']],
        ['url', 'https://example.com', []],
        ['url', 'example', ['INVALID_URL']],
    ])('%s checks %s: %j', (name, value, issues) => {
        expect(getIssues(name, value)).toEqual(issues);
    });
});

test('an invalid value has no other warning', () => {
    const modifier = parseModifier('domain=/[a,b/');

    expect(modifierValidator.validate([Platform.AdgExtChrome], modifier)).toEqual({
        valid: false,
        error: `${VALIDATION_ERROR_PREFIX.INVALID_LIST_VALUES}: 'domain': '/[a,b/'`,
    });
});

test('`report-to` in $permissions has no other error', () => {
    const { issues } = validateWithTable(String.raw`permissions=a\, report-to=()`, Platform.UboExtFirefox);

    expect(issues?.map(({ messageId, data }) => [messageId, data?.permission])).toEqual([
        ['INVALID_PERMISSIONS_VALUE', 'report-to'],
    ]);
});

test('the letter case of a name is reported before another error', () => {
    const { error } = modifierValidator.validate([Platform.UboExtFirefox], parseModifier('SCRIPT=1'));
    const { issues } = validateWithTable('SCRIPT=1', Platform.UboExtFirefox);

    expect(error).toBe("Modifier names are case-sensitive: 'SCRIPT', use 'script'");
    expect(issues?.map(({ messageId }) => messageId)).toEqual([error]);
});

test('a wrong platform is an error, and a legacy one is not', () => {
    const modifier = parseModifier('strict1p');

    expect(modifierValidator.validate([SpecificPlatform.UboExtChrome], modifier)).toEqual({ valid: true });
    expect(modifierValidator.validate([SpecificPlatform.AdgExtChrome], modifier).valid).toBe(false);
    expect(() => modifierValidator.validate([0], modifier)).toThrow('Unknown platform: 0');
    expect(() => modifierValidator.validate(['adg' as unknown as Platform], modifier)).toThrow('Unknown platform: adg');
});
