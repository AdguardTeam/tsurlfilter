/**
 * @file Reviewed validator and compatibility-data edge cases.
 */

/* eslint-disable max-len -- a rule text cannot be wrapped. */
import { ValidationKind, ValidationPlatform, ValidationVerdict } from '../test/cases/_schema';
import { KnownIssue } from '../test/known-issues';

import type { CaseOverride, EdgeCase, RuleValidation } from './syntax-matrix-types';

const ADG_OS = [ValidationPlatform.AdgOsWindows, ValidationPlatform.AdgOsMac, ValidationPlatform.AdgOsAndroid];
const ADG_OS_LINUX = [...ADG_OS, ValidationPlatform.AdgOsLinux];
const ADG_PERMISSIONS = [
    ValidationPlatform.AdgExtChrome,
    ValidationPlatform.AdgExtChromeMv3,
    ValidationPlatform.AdgExtFirefox,
];
const ADG_REASON = [
    ...ADG_OS,
    ValidationPlatform.AdgExtChrome,
    ValidationPlatform.AdgExtChromeMv3,
    ValidationPlatform.AdgExtFirefox,
];
const ADG_UNSUPPORTED = [ValidationPlatform.AdgExtChrome, ValidationPlatform.AdgCbAndroid];

/**
 * Creates rule-level validation expectations.
 *
 * @param platforms Product codes.
 * @param verdict Expected verdict.
 * @param known Optional issue behind a current failure.
 * @param message Optional diagnostic substring.
 *
 * @returns Validation expectations.
 */
function rules(
    platforms: readonly ValidationPlatform[],
    verdict: ValidationVerdict,
    known?: KnownIssue,
    message?: string,
): RuleValidation[] {
    return platforms.map((platform) => ({
        kind: ValidationKind.Rule,
        platform,
        verdict,
        ...(known ? { known } : {}),
        ...(message ? { message } : {}),
    }));
}

/**
 * Creates a network-rule case with semantic expectations.
 *
 * @param id Case ID.
 * @param input Rule input.
 * @param spec Matrix row IDs.
 * @param validation Validation expectations.
 * @param extra Additional case fields.
 *
 * @returns Case definition.
 */
function network(
    id: string,
    input: string,
    spec: string[],
    validation: RuleValidation[],
    extra: CaseOverride = {},
): EdgeCase {
    return {
        id,
        input,
        spec,
        facts: { kind: 'Network', type: 'NetworkRule', syntax: 'Common' },
        validation,
        ...extra,
    };
}

/**
 * Additional expectations for edge cases of other files.
 */
export const SEMANTIC_CASE_OVERRIDES: Readonly<Record<string, CaseOverride>> = {
    'doc-network-019': {
        validation: [
            ...rules(ADG_OS, ValidationVerdict.Warning, undefined, 'lower case'),
            ...rules(
                [ValidationPlatform.AdgExtChrome],
                ValidationVerdict.Error,
                undefined,
                'case-sensitive',
            ),
        ],
    },
    'doc-network-025': {
        validation: rules(
            [ValidationPlatform.AdgAny, ValidationPlatform.UboAny, ValidationPlatform.AbpAny],
            ValidationVerdict.Warning,
            undefined,
            'whitespace',
        ),
    },
    'doc-cosmetic-008': {
        validation: rules([ValidationPlatform.AbpAny], ValidationVerdict.Error),
    },
    'doc-cosmetic-010': {
        validation: rules([ValidationPlatform.UboAny], ValidationVerdict.Warning),
    },
};

/**
 * Edge cases with rule-level validation expectations.
 */
export const SEMANTIC_CASES: readonly EdgeCase[] = [
    network(
        'doc-validation-001',
        "@@||example.com^$extension='Example Script'|'Example Script (Beta)'",
        ['MODG-06'],
        rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-002',
        '@@||example.com^$extension="AdGuard Assistant"',
        ['MODG-06'],
        rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-003',
        '@@||example.com^$extension=MyUserscript',
        ['MODG-06'],
        rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-004',
        '@@||example.com^$extension=~"A"',
        ['MODG-06'],
        rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network('doc-validation-005', '@@||example.com^$extension', ['MODG-06'], rules(ADG_OS, ValidationVerdict.Ok)),
    network(
        'doc-validation-006',
        '@@||example.com^$extension="A\\"B\\,C\\|D"',
        ['MODG-06'],
        rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-007',
        '@@||example.com^$extension=~A|B',
        ['MODG-06'],
        rules(ADG_OS, ValidationVerdict.Error),
    ),
    network(
        'doc-validation-008',
        "@@||example.com^$extension='A''B'",
        ['MODG-06'],
        rules(ADG_OS, ValidationVerdict.Error),
    ),
    network(
        'doc-validation-009',
        '.mpd$xmlprune=//*[name()="Period"]',
        ['RES-07'],
        rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-010',
        '@@||example.org^$xmlprune',
        ['RES-02', 'RES-07'],
        rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-011',
        '||example.org^$xmlprune',
        ['RES-02', 'RES-07'],
        rules(ADG_OS, ValidationVerdict.Error),
    ),
    network(
        'doc-validation-012',
        '||example.com^$hls',
        ['RES-02'],
        rules(ADG_OS, ValidationVerdict.Error, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-013',
        '||example.com^$jsonprune',
        ['RES-02'],
        rules(ADG_OS, ValidationVerdict.Error, KnownIssue.LibraryDefect),
    ),
    network('doc-validation-014', '@@||example.com^$hls', ['RES-02'], rules(ADG_OS, ValidationVerdict.Ok)),
    network('doc-validation-015', '@@||example.com^$jsonprune', ['RES-02'], rules(ADG_OS, ValidationVerdict.Ok)),
    network(
        'doc-validation-016',
        '$permissions=storage-access=()|camera=()',
        ['MODG-05', 'RES-07'],
        rules(ADG_PERMISSIONS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-017',
        '$permissions=camera=()\\, geolocation=()',
        ['MODG-03', 'RES-07'],
        rules(ADG_PERMISSIONS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-018',
        '$permissions=camera=self',
        ['RES-07'],
        rules(ADG_PERMISSIONS, ValidationVerdict.Error),
    ),
    network(
        'doc-validation-019',
        '||example.com^$document,reason="Tracker"',
        ['MODG-06', 'RES-07'],
        rules(ADG_REASON, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-020',
        '||baddomain.com^$app=org.example.*',
        ['MODG-05'],
        rules(ADG_OS_LINUX, ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-021',
        '||baddomain.com^$app=com.*.music',
        ['MODG-05'],
        rules(ADG_OS_LINUX, ValidationVerdict.Error),
    ),
    network(
        'doc-validation-022',
        '/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=/$urltransform=/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=([^&]*).*/\\$1/|pct',
        ['MODG-04'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-023',
        '/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=/$urltransform=/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=([^&]*).*/\\$1/|b64|/[?&]ref=[^&]*//',
        ['MODG-04'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-024',
        '*$queryprune=utm_source',
        ['ALIAS-02'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Warning, KnownIssue.LibraryDefect, 'deprecated'),
    ),
    network(
        'doc-validation-025',
        '||example.com^$popunder',
        ['RES-07'],
        [
            ...rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
            ...rules(ADG_UNSUPPORTED, ValidationVerdict.Error),
        ],
    ),
    network(
        'doc-validation-026',
        '@@||example.com^$popunder,domain=example.org',
        ['RES-07'],
        [
            ...rules(ADG_OS, ValidationVerdict.Ok, KnownIssue.LibraryDefect),
            ...rules(ADG_UNSUPPORTED, ValidationVerdict.Error),
            ...rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
        ],
    ),
    network(
        'doc-validation-027',
        '$method=post|~get',
        ['MODG-05'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-028',
        '$method=GET',
        ['MODG-09'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-029',
        '||example.com^$~1p',
        ['ALIAS-01'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-030',
        '||example.com^$~first-party',
        ['ALIAS-01'],
        [
            ...rules([ValidationPlatform.AdgAny, ...ADG_OS], ValidationVerdict.Error),
            // The engine of the extension reads it as `$third-party`
            ...rules([ValidationPlatform.AdgExtChrome], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
        ],
    ),
    network(
        'doc-validation-031',
        '$denyallow=~x.com',
        ['RES-01'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-032',
        '$denyallow=x.*',
        ['RES-01'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-033',
        '$denyallow=/\\.(com|org)/',
        ['RES-01'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-034',
        '||example.com^$1p',
        ['ALIAS-01'],
        [
            // The apps and the Safari converter read `$1p`, and the extension
            // loads it as `$~third-party`
            ...rules([
                ValidationPlatform.AdgAny,
                ...ADG_OS,
                ValidationPlatform.AdgExtChrome,
                ValidationPlatform.AdgExtFirefox,
                ValidationPlatform.AdgExtChromeMv3,
                ValidationPlatform.AdgCbIos,
                ValidationPlatform.AdgCbSafari,
            ], ValidationVerdict.Ok),
            ...rules([ValidationPlatform.UboAny], ValidationVerdict.Ok),
        ],
    ),
    network(
        'doc-validation-035',
        '||example.com^$from=example.org',
        ['RES-07'],
        [
            ...rules(ADG_OS, ValidationVerdict.Ok),
            ...rules(ADG_UNSUPPORTED, ValidationVerdict.Error, KnownIssue.LibraryDefect, 'does not support'),
        ],
    ),
    ...['client', 'dnsrewrite', 'dnstype', 'ctag'].map((name, index) => network(
        `doc-validation-${String(36 + index).padStart(3, '0')}`,
        `||example.com^$${name}=example`,
        ['RES-07'],
        rules(ADG_UNSUPPORTED, ValidationVerdict.Error, KnownIssue.LibraryDefect, 'does not support'),
    )),
    network(
        'doc-validation-040',
        '||example.com^$redirect=noopjs:100',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-041',
        '||example.com^$redirect=%noopjs',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-042',
        '||example.com^$redirect=none',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-043',
        '*$script,redirect-rule=noopjs',
        ['MODG-07', 'ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-044',
        '@@||example.com/ads.js$xhr,redirect-rule',
        ['MODG-07'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-045',
        '||example.com/path/to/tracker$urlskip=?url',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-046',
        '||pixiv.net/jump.php?$urlskip=&1',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-047',
        '||rdr.btrck.com/aff_c?$urlskip=?aff_sub3 +https',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-048',
        '@@||example.com^$urlskip',
        ['MODG-07'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-049',
        '*$all,ipaddress=::,domain=~[::1]|~[::]',
        ['NET-16', 'RES-05'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-050',
        '||example.net/d/*/*?$removeparam',
        ['RES-02'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-051',
        '||example.com^$uritransform=/^\\/impf\\/+//',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-052',
        '||example.com^$top=example.org',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-053',
        '||example.com^$requestheader=Cookie:*example*',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-054',
        '||example.com^$reason=malicious',
        ['ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-055',
        '*$permissions=compute-pressure=()',
        ['RES-07'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-056',
        '||example.com^$rewrite=abp-resource:blank-mp4',
        ['DIA-03', 'ALIAS-03'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-057',
        '||example.com^$csp=script-src',
        ['MODG-07'],
        [
            ...rules([ValidationPlatform.UboAny, ValidationPlatform.AdgAny], ValidationVerdict.Ok),
            ...rules([ValidationPlatform.AbpAny], ValidationVerdict.Error),
        ],
    ),
    network(
        'doc-validation-098',
        '||example.com^$csp=upgrade-insecure-requests',
        ['MODG-07'],
        rules([ValidationPlatform.UboAny, ValidationPlatform.AdgAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-099',
        '||example.com^$app=Example App (x64).exe',
        ['MODG-05'],
        rules([ValidationPlatform.AdgOsWindows], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-100',
        '||example.com^$method=POST',
        ['MODG-05'],
        [
            ...rules([ValidationPlatform.AdgExtChrome], ValidationVerdict.Ok),
            ...rules([ValidationPlatform.AdgOsWindows, ValidationPlatform.UboAny], ValidationVerdict.Error),
        ],
    ),
    network(
        'doc-validation-101',
        '||example.com^$third-party,domain=~[::1]',
        ['MODG-05'],
        rules([ValidationPlatform.UboAny, ValidationPlatform.AdgAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-059',
        '||example.com^$replace=/a/b/gs',
        ['MODG-04'],
        [
            ...rules([ValidationPlatform.UboExtFirefox], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
            ...rules([ValidationPlatform.UboExtChrome], ValidationVerdict.Error),
        ],
    ),
    network(
        'doc-validation-060',
        "||example.com^$replace='/^/x/i'",
        ['MODG-04'],
        [
            ...rules([ValidationPlatform.UboExtFirefox], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
            ...rules([ValidationPlatform.UboExtChrome], ValidationVerdict.Error),
        ],
    ),
    network(
        'doc-validation-061',
        '||example.com^$replace=/a/b/g',
        ['MODG-04'],
        rules(ADG_OS, ValidationVerdict.Error, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-062',
        '@@*$script,header',
        ['MODG-07'],
        rules([ValidationPlatform.UboAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-063',
        '@@$document,sitekey=abcdsitekeydcba',
        ['DIA-02'],
        rules([ValidationPlatform.AbpAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-064',
        '||example.com^$webbundle',
        ['MOD-abp-webbundle'],
        rules([ValidationPlatform.AbpAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-065',
        '||example.com^$addheader=response:x-some-header:some text',
        ['RES-09'],
        rules([ValidationPlatform.AbpAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-066',
        '$header=x-http-header=some text',
        ['DIA-01'],
        rules([ValidationPlatform.AbpAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    network(
        'doc-validation-067',
        '||example.com^$header=x-http-header=some text\\x2c and more',
        ['DIA-01'],
        rules([ValidationPlatform.AbpAny], ValidationVerdict.Ok, KnownIssue.LibraryDefect),
    ),
    ...[
        ['doc-validation-068', '$cookie=/a,b/', 'RES-02'],
        ['doc-validation-069', '$removeparam=/a,b/', 'RES-02'],
    ].map(([id, input, ...spec]) => network(id, input, spec, [
        ...rules(ADG_OS, ValidationVerdict.Error, undefined, 'escape'),
        ...rules([ValidationPlatform.AdgExtChrome], ValidationVerdict.Warning, undefined, 'escape'),
    ])),
    ...[
        ['doc-validation-071', '||1.2.3.4^$network'],
        ['doc-validation-072', '||example.com^$network'],
        ['doc-validation-073', 'example.com$network'],
        ['doc-validation-074', '1.2.3.4$network,third-party'],
    ].map(([id, input]) => network(
        id,
        input,
        ['RES-02'],
        rules(ADG_OS, ValidationVerdict.Error),
    )),
    ...[
        ['doc-validation-075', '1.2.3.4$network'],
        ['doc-validation-076', '|1.2.3.4:80^$network'],
        ['doc-validation-077', '[2001:db8::1]:443^$network'],
        ['doc-validation-078', '/1\\.2\\.3\\.[0-9]/$network'],
        ['doc-validation-079', '@@1.2.3.4$network'],
        ['doc-validation-080', '1.2.3.4$network,important'],
        ['doc-validation-081', '1.2.3.4$network,app=example'],
    ].map(([id, input]) => network(id, input, ['RES-02', 'NET-16'], rules(ADG_OS, ValidationVerdict.Ok))),
    network(
        'doc-validation-082',
        '$Third-Party',
        ['MODG-09'],
        [
            ...rules(ADG_OS, ValidationVerdict.Warning, undefined, 'lower case'),
            ...rules(
                [ValidationPlatform.AdgExtChrome],
                ValidationVerdict.Error,
                undefined,
                'case-sensitive',
            ),
        ],
    ),
    network(
        'doc-validation-083',
        '||example.com/ad$script.js',
        ['NET-13'],
        rules(
            [ValidationPlatform.AdgAny, ValidationPlatform.UboAny, ValidationPlatform.AbpAny],
            ValidationVerdict.Warning,
        ),
    ),
    {
        id: 'doc-validation-085',
        input: '$$div:contains(ad) > p',
        spec: ['HTML-05'],
        facts: {
            kind: 'Cosmetic',
            type: 'HtmlFilteringRule',
            syntax: 'AdGuard',
            domains: [],
        },
    },
    network(
        'doc-validation-086',
        '||example.com^$domain=a.com,domain=b.com',
        ['MODG-05'],
        rules(ADG_OS, ValidationVerdict.Error),
    ),
    network(
        'doc-validation-087',
        '||example.com^$from=a.com,from=b.com',
        ['RES-07'],
        rules(ADG_OS, ValidationVerdict.Error),
    ),
    {
        id: 'doc-validation-070',
        input: '$csp=frame-src a, b',
        spec: ['RES-03'],
        error: { code: 'AdblockSyntaxError', at: ' ', occurrence: 2 },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-validation-088',
        input: '||example.com^$csp=report-uri /csp,report-to /csp',
        spec: ['RES-03'],
        error: { code: 'UnexpectedText', at: '/csp', occurrence: 2 },
        known: KnownIssue.V6Architecture,
    },
    network(
        'doc-validation-096',
        '$csp=frame-src a,b',
        ['RES-03'],
        rules([...ADG_OS, ValidationPlatform.AdgExtChrome], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-097',
        '||example.com^$csp=report-uri /csp,report-to',
        ['RES-03'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-089',
        '||example.com^$removeparam=/x/g',
        ['MODG-04'],
        rules(ADG_OS, ValidationVerdict.Error),
    ),
    network(
        'doc-validation-090',
        '/example\\.com/$denyallow=example.com',
        ['RES-01'],
        rules(ADG_OS, ValidationVerdict.Error),
    ),
    network(
        'doc-validation-091',
        '@@||example.org^$genericblock,generichide',
        ['RES-02'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Ok),
    ),
    network(
        'doc-validation-092',
        "||example.com^$csp=frame-src 'none',script",
        ['RES-03'],
        rules([ValidationPlatform.AdgAny], ValidationVerdict.Error),
    ),
    network(
        'doc-validation-093',
        '||example.com^$~domain=example.org',
        ['MODG-02'],
        rules(
            [ValidationPlatform.AdgAny, ValidationPlatform.UboAny, ValidationPlatform.AbpAny],
            ValidationVerdict.Error,
            undefined,
            'Non-negatable',
        ),
    ),
    network(
        'doc-validation-094',
        '||example.com^$_x',
        ['MODG-10'],
        rules(
            [ValidationPlatform.AdgAny, ValidationPlatform.UboAny],
            ValidationVerdict.Error,
            undefined,
            'Invalid noop modifier',
        ),
    ),
    network(
        'doc-validation-095',
        '||example.com^$___,image',
        ['MODG-10'],
        rules([ValidationPlatform.AdgAny, ValidationPlatform.UboAny], ValidationVerdict.Ok),
    ),
];
