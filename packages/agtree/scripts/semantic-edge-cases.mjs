/**
 * Reviewed validator and compatibility-data edge cases from AG-63802.
 */

const ADG_OS = ['AdgOsWindows', 'AdgOsMac', 'AdgOsAndroid'];
const ADG_OS_LINUX = [...ADG_OS, 'AdgOsLinux'];
const ADG_PERMISSIONS = ['AdgExtChrome', 'AdgExtChromeMv3', 'AdgExtFirefox'];
const ADG_REASON = [...ADG_OS, 'AdgExtChrome', 'AdgExtChromeMv3', 'AdgExtFirefox'];
const ADG_UNSUPPORTED = ['AdgExtChrome', 'AdgCbAndroid'];

/**
 * Creates rule-level validation expectations.
 *
 * @param {string[]} platforms Product codes.
 * @param {string} verdict Expected verdict.
 * @param {string} known Optional fixing issue.
 * @param {string} message Optional diagnostic substring.
 * @returns {object[]} Validation expectations.
 */
function rules(platforms, verdict, known, message) {
    return platforms.map((platform) => ({
        kind: 'rule', platform, verdict, ...(known ? { known } : {}), ...(message ? { message } : {}),
    }));
}

/**
 * Creates a network-rule case with semantic expectations.
 *
 * @param {string} id Case ID.
 * @param {string} input Rule input.
 * @param {string[]} spec Matrix row IDs.
 * @param {object[]} validation Validation expectations.
 * @param {object} extra Additional case fields.
 * @returns {object} Case definition.
 */
function network(id, input, spec, validation, extra = {}) {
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
 * Creates an HTML-filtering case with semantic expectations.
 *
 * @param {string} id Case ID.
 * @param {string} input Rule input.
 * @param {string[]} spec Matrix row IDs.
 * @param {object[]} validation Validation expectations.
 * @returns {object} Case definition.
 */
function html(id, input, spec, validation) {
    return {
        id,
        input,
        spec,
        facts: { kind: 'Cosmetic', type: 'HtmlFilteringRule', syntax: 'AdGuard', domains: [] },
        validation,
    };
}

export const SEMANTIC_CASE_OVERRIDES = {
    'doc-validation-070': {
        roundTrip: 'whitespace',
        roundTripOutput: '$csp=frame-src a,b',
    },
    'doc-network-019': {
        validation: [
            ...rules(ADG_OS, 'warning', 'AG-63802', 'lower case'),
            ...rules(['AdgExtChrome'], 'error', 'AG-63802', 'case-sensitive'),
        ],
    },
    'doc-network-025': {
        validation: rules(['AdgAny', 'UboAny', 'AbpAny'], 'warning', 'AG-63802', 'whitespace'),
    },
    'doc-cosmetic-008': {
        validation: rules(['AbpAny'], 'error'),
    },
    'doc-cosmetic-010': {
        validation: rules(['UboAny'], 'warning', 'AG-63802'),
    },
};

export const SEMANTIC_CASES = [
    network('doc-validation-001', "@@||example.com^$extension='Example Script'|'Example Script (Beta)'", ['MODG-06'], rules(ADG_OS, 'ok', 'AG-63802')),
    network('doc-validation-002', '@@||example.com^$extension="AdGuard Assistant"', ['MODG-06'], rules(ADG_OS, 'ok', 'AG-63802')),
    network('doc-validation-003', '@@||example.com^$extension=MyUserscript', ['MODG-06'], rules(ADG_OS, 'ok', 'AG-63802')),
    network('doc-validation-004', '@@||example.com^$extension=~"A"', ['MODG-06'], rules(ADG_OS, 'ok', 'AG-63802')),
    network('doc-validation-005', '@@||example.com^$extension', ['MODG-06'], rules(ADG_OS, 'ok')),
    network('doc-validation-006', '@@||example.com^$extension="A\\"B\\,C\\|D"', ['MODG-06'], rules(ADG_OS, 'ok', 'AG-63802')),
    network('doc-validation-007', '@@||example.com^$extension=~A|B', ['MODG-06'], rules(ADG_OS, 'error')),
    network('doc-validation-008', "@@||example.com^$extension='A''B'", ['MODG-06'], rules(ADG_OS, 'error')),
    network('doc-validation-009', '.mpd$xmlprune=//*[name()="Period"]', ['RES-07'], rules(ADG_OS, 'ok', 'AG-63802')),
    network('doc-validation-010', '@@||example.org^$xmlprune', ['RES-02', 'RES-07'], rules(ADG_OS, 'ok', 'AG-63802')),
    network('doc-validation-011', '||example.org^$xmlprune', ['RES-02', 'RES-07'], rules(ADG_OS, 'error')),
    network('doc-validation-012', '||example.com^$hls', ['RES-02'], rules(ADG_OS, 'error', 'AG-63802')),
    network('doc-validation-013', '||example.com^$jsonprune', ['RES-02'], rules(ADG_OS, 'error', 'AG-63802')),
    network('doc-validation-014', '@@||example.com^$hls', ['RES-02'], rules(ADG_OS, 'ok')),
    network('doc-validation-015', '@@||example.com^$jsonprune', ['RES-02'], rules(ADG_OS, 'ok')),
    network('doc-validation-016', '$permissions=storage-access=()|camera=()', ['MODG-05', 'RES-07'], rules(ADG_PERMISSIONS, 'ok', 'AG-63802')),
    network('doc-validation-017', '$permissions=camera=()\\, geolocation=()', ['MODG-03', 'RES-07'], rules(ADG_PERMISSIONS, 'ok', 'AG-63802')),
    network('doc-validation-018', '$permissions=camera=self', ['RES-07'], rules(ADG_PERMISSIONS, 'error')),
    network('doc-validation-019', '||example.com^$document,reason="Tracker"', ['MODG-06', 'RES-07'], rules(ADG_REASON, 'ok', 'AG-63802')),
    network('doc-validation-020', '||baddomain.com^$app=org.example.*', ['MODG-05'], rules(ADG_OS_LINUX, 'ok', 'AG-63802')),
    network('doc-validation-021', '||baddomain.com^$app=com.*.music', ['MODG-05'], rules(ADG_OS_LINUX, 'error')),
    network(
        'doc-validation-022',
        '/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=/$urltransform=/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=([^&]*).*/\\$1/|pct',
        ['MODG-04'],
        rules(['AdgAny'], 'ok', 'AG-63802'),
    ),
    network(
        'doc-validation-023',
        '/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=/$urltransform=/^https?:\\/\\/(?:[a-z0-9-]+\\.)*?aff\\.example\\.com\\/visit\\?url=([^&]*).*/\\$1/|b64|/[?&]ref=[^&]*//',
        ['MODG-04'],
        rules(['AdgAny'], 'ok'),
    ),
    network('doc-validation-024', '*$queryprune=utm_source', ['ALIAS-02'], rules(['AdgAny'], 'warning', 'AG-63802', 'deprecated')),
    network(
        'doc-validation-025',
        '||example.com^$popunder',
        ['RES-07'],
        [
            ...rules(ADG_OS, 'ok', 'AG-63802'),
            ...rules(ADG_UNSUPPORTED, 'error'),
        ],
    ),
    network(
        'doc-validation-026',
        '@@||example.com^$popunder,domain=example.org',
        ['RES-07'],
        [
            ...rules(ADG_OS, 'ok', 'AG-63802'),
            ...rules(ADG_UNSUPPORTED, 'error'),
            ...rules(['UboAny'], 'ok', 'AG-63802'),
        ],
    ),
    network('doc-validation-027', '$method=post|~get', ['MODG-05'], rules(['AdgAny'], 'error')),
    network('doc-validation-028', '$method=GET', ['MODG-09'], rules(['AdgAny'], 'error')),
    network('doc-validation-029', '||example.com^$~1p', ['ALIAS-01'], rules(['AdgAny'], 'error')),
    network('doc-validation-030', '||example.com^$~first-party', ['ALIAS-01'], rules(['AdgAny'], 'error')),
    network('doc-validation-031', '$denyallow=~x.com', ['RES-01'], rules(['AdgAny'], 'error')),
    network('doc-validation-032', '$denyallow=x.*', ['RES-01'], rules(['AdgAny'], 'error')),
    network('doc-validation-033', '$denyallow=/\\.(com|org)/', ['RES-01'], rules(['AdgAny'], 'error')),
    network(
        'doc-validation-034',
        '||example.com^$1p',
        ['ALIAS-01'],
        [...rules(['AdgAny'], 'error', 'AG-63802'), ...rules(['UboAny'], 'ok')],
    ),
    network(
        'doc-validation-035',
        '||example.com^$from=example.org',
        ['RES-07'],
        [
            ...rules(ADG_OS, 'ok'),
            ...rules(ADG_UNSUPPORTED, 'error', 'AG-63802', 'does not support'),
        ],
    ),
    ...['client', 'dnsrewrite', 'dnstype', 'ctag'].map((name, index) => network(
        `doc-validation-${String(36 + index).padStart(3, '0')}`,
        `||example.com^$${name}=example`,
        ['RES-07'],
        rules(ADG_UNSUPPORTED, 'error', 'AG-63802', 'does not support'),
    )),
    network('doc-validation-040', '||example.com^$redirect=noopjs:100', ['ALIAS-03'], rules(['UboAny'], 'ok')),
    network('doc-validation-041', '||example.com^$redirect=%noopjs', ['ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-042', '||example.com^$redirect=none', ['ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-043', '*$script,redirect-rule=noopjs', ['MODG-07', 'ALIAS-03'], rules(['UboAny'], 'ok')),
    network('doc-validation-044', '@@||example.com/ads.js$xhr,redirect-rule', ['MODG-07'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-045', '||example.com/path/to/tracker$urlskip=?url', ['ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-046', '||pixiv.net/jump.php?$urlskip=&1', ['ALIAS-03'], rules(['UboAny'], 'ok')),
    network('doc-validation-047', '||rdr.btrck.com/aff_c?$urlskip=?aff_sub3 +https', ['ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-048', '@@||example.com^$urlskip', ['MODG-07'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-049', '*$all,ipaddress=::,domain=~[::1]|~[::]', ['NET-16', 'RES-05'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-050', '||example.net/d/*/*?$removeparam', ['RES-02'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-051', '||example.com^$uritransform=/^\\/impf\\/+//', ['ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-052', '||example.com^$top=example.org', ['ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-053', '||example.com^$requestheader=Cookie:*example*', ['ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-054', '||example.com^$reason=malicious', ['ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-055', '*$permissions=compute-pressure=()', ['RES-07'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-056', '||example.com^$rewrite=abp-resource:blank-mp4', ['DIA-03', 'ALIAS-03'], rules(['UboAny'], 'ok', 'AG-63802')),
    network('doc-validation-057', '||example.com^$csp=script-src', ['MODG-07'], rules(['UboAny'], 'ok', 'AG-63802')),
    network(
        'doc-validation-059',
        '||example.com^$replace=/a/b/gs',
        ['MODG-04'],
        [...rules(['UboExtFirefox'], 'ok', 'AG-63802'), ...rules(['UboExtChrome'], 'error')],
    ),
    network(
        'doc-validation-060',
        "||example.com^$replace='/^/x/i'",
        ['MODG-04'],
        [...rules(['UboExtFirefox'], 'ok', 'AG-63802'), ...rules(['UboExtChrome'], 'error')],
    ),
    network('doc-validation-061', '||example.com^$replace=/a/b/g', ['MODG-04'], rules(ADG_OS, 'error', 'AG-63802')),
    network('doc-validation-062', '@@*$script,header', ['MODG-07'], rules(['UboAny'], 'error')),
    network('doc-validation-063', '@@$document,sitekey=abcdsitekeydcba', ['DIA-02'], rules(['AbpAny'], 'ok', 'AG-63802')),
    network('doc-validation-064', '||example.com^$webbundle', ['MOD-abp-webbundle'], rules(['AbpAny'], 'ok', 'AG-63802')),
    network('doc-validation-065', '||example.com^$addheader=response:x-some-header:some text', ['RES-09'], rules(['AbpAny'], 'ok', 'AG-63802')),
    network('doc-validation-066', '$header=x-http-header=some text', ['DIA-01'], rules(['AbpAny'], 'ok', 'AG-63802')),
    network('doc-validation-067', '||example.com^$header=x-http-header=some text\\x2c and more', ['DIA-01'], rules(['AbpAny'], 'ok', 'AG-63802')),
    ...[
        ['doc-validation-068', '$cookie=/a,b/', ['RES-02']],
        ['doc-validation-069', '$removeparam=/a,b/', ['RES-02']],
        ['doc-validation-070', '$csp=frame-src a, b', ['RES-03']],
    ].map(([id, input, spec]) => network(
        id,
        input,
        spec,
        [
            ...rules(ADG_OS, 'error', 'AG-63802', 'escape'),
            ...rules(['AdgExtChrome'], 'warning', 'AG-63802', 'escape'),
        ],
    )),
    ...[
        ['doc-validation-071', '||1.2.3.4^$network'],
        ['doc-validation-072', '||example.com^$network'],
        ['doc-validation-073', 'example.com$network'],
        ['doc-validation-074', '1.2.3.4$network,third-party'],
    ].map(([id, input]) => network(id, input, ['RES-02'], rules(ADG_OS, 'error', 'AG-63802'))),
    ...[
        ['doc-validation-075', '1.2.3.4$network'],
        ['doc-validation-076', '|1.2.3.4:80^$network'],
        ['doc-validation-077', '[2001:db8::1]:443^$network'],
        ['doc-validation-078', '/1\\.2\\.3\\.[0-9]/$network'],
        ['doc-validation-079', '@@1.2.3.4$network'],
        ['doc-validation-080', '1.2.3.4$network,important'],
        ['doc-validation-081', '1.2.3.4$network,app=example'],
    ].map(([id, input]) => network(id, input, ['RES-02', 'NET-16'], rules(ADG_OS, 'ok'))),
    network(
        'doc-validation-082',
        '$Third-Party',
        ['MODG-09'],
        [
            ...rules(ADG_OS, 'warning', 'AG-63802', 'lower case'),
            ...rules(['AdgExtChrome'], 'error', 'AG-63802', 'case-sensitive'),
        ],
    ),
    network('doc-validation-083', '||example.com/ad$script.js', ['NET-13'], rules(['AdgAny', 'UboAny', 'AbpAny'], 'warning', 'AG-63802')),
    network('doc-validation-084', '||example.com##.advert', ['NET-11'], rules(['AdgAny', 'UboAny', 'AbpAny'], 'error', 'AG-63802')),
    html(
        'doc-validation-085',
        '$$div:contains(ad) > p',
        ['HTML-05'],
        [...rules(ADG_OS, 'error', 'AG-63802'), ...rules(['AdgExtChrome'], 'ok')],
    ),
    network('doc-validation-086', '||example.com^$domain=a.com,domain=b.com', ['MODG-05'], rules(['AdgAny'], 'error', 'AG-63802')),
    network('doc-validation-087', '||example.com^$from=a.com,from=b.com', ['RES-07'], rules(['AdgAny'], 'error', 'AG-63802')),
    network('doc-validation-088', "||example.com^$csp=report-uri /csp,report-to /csp", ['RES-03'], rules(['AdgAny'], 'error', 'AG-63802')),
    network('doc-validation-089', '||example.com^$removeparam=/x/g', ['MODG-04'], rules(['AdgAny'], 'error', 'AG-63802')),
    network('doc-validation-090', '/example\\.com/$denyallow=example.com', ['RES-01'], rules(['AdgAny'], 'error', 'AG-63802')),
    network('doc-validation-091', '@@||example.org^$genericblock,generichide', ['RES-02'], rules(['AdgAny'], 'ok')),
    network('doc-validation-092', "||example.com^$csp=frame-src 'none',script", ['RES-03'], rules(['AdgAny'], 'error', 'AG-63802')),
];
