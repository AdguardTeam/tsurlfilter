/**
 * @file Reviewed syntax edge cases. The matrix builder emits cases whose inputs are
 * not already covered and links every case to its construct rows.
 */

import type { Facts } from '../test/cases/_schema';
import { KnownIssue } from '../test/known-issues';

import type { EdgeCase } from './syntax-matrix-types';

const NETWORK = 'Network';
const NETWORK_RULE = 'NetworkRule';
const COMMON = 'Common';

/**
 * Creates a network-rule expectation.
 *
 * @param pattern Expected pattern text.
 * @param modifiers Expected modifier texts.
 * @param exception Whether this is an exception rule.
 *
 * @returns Behavior facts.
 */
function networkFacts(pattern: string, modifiers: string[] = [], exception = false): Facts {
    return {
        kind: NETWORK,
        type: NETWORK_RULE,
        syntax: COMMON,
        pattern,
        ...(modifiers.length > 0 ? { modifiers } : {}),
        ...(exception ? { exception: true } : {}),
    };
}

/**
 * Creates a cosmetic-rule expectation.
 *
 * @param type Expected rule node type.
 * @param syntax Expected syntax flag.
 * @param extra Additional behavior facts.
 *
 * @returns Behavior facts.
 */
function cosmeticFacts(type: string, syntax: Facts['syntax'] = COMMON, extra: Partial<Facts> = {}): Facts {
    return {
        kind: 'Cosmetic', type, syntax, ...extra,
    };
}

/**
 * Creates a comment-rule expectation.
 *
 * @param type Expected comment node type.
 *
 * @returns Behavior facts.
 */
function commentFacts(type: string): Facts {
    return { kind: 'Comment', type, syntax: COMMON };
}

/**
 * Reviewed edge cases.
 */
export const EDGE_CASES: readonly EdgeCase[] = [
    {
        id: 'doc-network-001',
        input: '/affiliates/banner$image',
        spec: ['NET-05', 'MODG-01'],
        facts: networkFacts('/affiliates/banner', ['image']),
    },
    {
        id: 'doc-network-002',
        input: '/cdn-cgi/trace$xhr',
        spec: ['NET-05', 'MODG-01'],
        facts: networkFacts('/cdn-cgi/trace', ['xhr']),
    },
    {
        id: 'doc-network-003',
        input: '/\\/static\\/[0-9a-z]+\\/[0-9a-z]+\\.js$/$script',
        spec: ['NET-05'],
        facts: networkFacts('/\\/static\\/[0-9a-z]+\\/[0-9a-z]+\\.js$/', ['script']),
    },
    {
        id: 'doc-network-004',
        input: '/^https://[a-z]{40,}\\.pages\\.dev\\//$doc',
        spec: ['NET-05', 'ALIAS-01'],
        facts: networkFacts('/^https://[a-z]{40,}\\.pages\\.dev\\//', ['doc']),
    },
    {
        id: 'doc-network-005',
        input: '/^.+$/$~third-party,domain=example.org',
        spec: ['NET-05', 'MODG-02'],
        facts: networkFacts('/^.+$/', ['~third-party', 'domain=example.org']),
    },
    {
        id: 'doc-network-006',
        input: '||example.com^$script,replace=/\\[/[/,domain=example.org|example.net',
        spec: ['MODG-01', 'MODG-04'],
        facts: networkFacts('||example.com^', [
            'script',
            'replace=/\\[/[/',
            'domain=example.org|example.net',
        ]),
    },
    {
        id: 'doc-network-007',
        input: '$removeparam=/^(a|b),c,d$/',
        spec: ['NET-09', 'MODG-04'],
        facts: networkFacts('', ['removeparam=/^(a|b),c,d$/']),
    },
    {
        id: 'doc-network-008',
        input: '$removeparam=/x$script/',
        spec: ['NET-09', 'MODG-04'],
        facts: networkFacts('', ['removeparam=/x$script/']),
    },
    {
        id: 'doc-network-009',
        input: '@@/stream/*.m3u8$stealth=referrer,domain=/x\\d+\\.site$/',
        spec: ['NET-06', 'MODG-04'],
        facts: networkFacts('/stream/*.m3u8', ['stealth=referrer', 'domain=/x\\d+\\.site$/'], true),
    },
    {
        id: 'doc-network-010',
        input: '||example.org^$replace=/price/$$5/',
        spec: ['NET-12'],
        facts: networkFacts('||example.org^', ['replace=/price/$$5/']),
    },
    {
        id: 'doc-network-011',
        input: '||example.org^$removeparam=/^a$$/',
        spec: ['NET-12', 'MODG-04'],
        facts: networkFacts('||example.org^', ['removeparam=/^a$$/']),
    },
    {
        id: 'doc-network-012',
        input: '||example.com/$WS/ws-logo.gif',
        spec: ['NET-13'],
        facts: networkFacts('||example.com/$WS/ws-logo.gif'),
    },
    {
        id: 'doc-network-013',
        input: '||example.com/some$/ttt',
        spec: ['NET-13'],
        facts: networkFacts('||example.com/some$/ttt'),
    },
    {
        id: 'doc-network-014',
        input: '/.jpg$/',
        spec: ['NET-05', 'NET-13'],
        facts: networkFacts('/.jpg$/'),
    },
    {
        id: 'doc-network-015',
        input: '||example.com/path$file.js',
        spec: ['NET-13'],
        facts: networkFacts('||example.com/path$file.js'),
    },
    {
        id: 'doc-network-016',
        input: 'example.com$replace=/$replace=/page$/',
        spec: ['MODG-04'],
        facts: networkFacts('example.com', ['replace=/$replace=/page$/']),
    },
    {
        id: 'doc-network-017',
        input: '/example\\.com/$unknown',
        spec: ['NET-05', 'MODG-01'],
        facts: networkFacts('/example\\.com/', ['unknown']),
    },
    {
        id: 'doc-network-018',
        input: 'example.com|$unknown',
        spec: ['NET-02', 'MODG-01'],
        facts: networkFacts('example.com|', ['unknown']),
    },
    {
        id: 'doc-network-019',
        input: '||example.com^$SCRIPT',
        spec: ['MODG-09'],
        facts: networkFacts('||example.com^', ['SCRIPT']),
    },
    {
        id: 'doc-network-020',
        input: '$script, third-party',
        spec: ['NET-14'],
        error: { code: 'AdblockSyntaxError', at: ' ' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-021',
        input: '$script ,third-party',
        spec: ['NET-14'],
        error: { code: 'AdblockSyntaxError', at: ' ' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-022',
        input: '$ script',
        spec: ['NET-14'],
        error: { code: 'AdblockSyntaxError', at: ' ' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-023',
        input: '$redirect= noopjs',
        spec: ['NET-14'],
        error: { code: 'AdblockSyntaxError', at: ' ' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-024',
        input: '||example.com^ $script',
        spec: ['NET-14'],
        error: { code: 'AdblockSyntaxError', at: ' ' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-025',
        input: '||ex ample.com^',
        spec: ['NET-01'],
        facts: networkFacts('||ex ample.com^'),
    },
    {
        id: 'doc-network-026',
        input: '||example.com\u200b^',
        spec: ['NET-01'],
        facts: networkFacts('||example.com\u200b^'),
    },
    {
        id: 'doc-network-027',
        input: '$domain=a.com|b.com,,script',
        spec: ['MODG-08'],
        error: { code: 'AdblockSyntaxError', at: ',', occurrence: 2 },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-028',
        input: '$script,,image',
        spec: ['MODG-08'],
        error: { code: 'AdblockSyntaxError', at: ',', occurrence: 2 },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-029',
        input: '$,script',
        spec: ['MODG-08'],
        error: { code: 'AdblockSyntaxError', at: ',' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-030',
        input: '||example.com^$',
        spec: ['MODG-08'],
        error: { code: 'MissingDelimiter', at: '$' },
    },
    {
        id: 'doc-network-031',
        input: '@@||example.com^$',
        spec: ['MODG-08'],
        error: { code: 'AdblockSyntaxError', at: '$' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-032',
        input: '||example.com^$script,',
        spec: ['MODG-08'],
        error: { code: 'AdblockSyntaxError', at: ',' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-033',
        input: '||example.com/a\\\\$script',
        spec: ['NET-13'],
        facts: networkFacts('||example.com/a\\\\$script'),
    },
    {
        id: 'doc-network-034',
        input: '||example.com/a\\$script',
        spec: ['NET-13'],
        facts: networkFacts('||example.com/a\\$script'),
    },
    {
        id: 'doc-network-035',
        input: '||example.com/a\\\\\\$script',
        spec: ['NET-13'],
        facts: networkFacts('||example.com/a\\\\\\$script'),
    },
    {
        id: 'doc-network-036',
        input: 'ads.example.com',
        spec: ['NET-07', 'NET-08'],
        facts: { kind: NETWORK, type: 'HostRule', syntax: COMMON },
        options: { hostRules: true },
        roundTrip: 'normalized',
        roundTripOutput: '0.0.0.0 ads.example.com',
    },
    {
        id: 'doc-network-037',
        input: 'localhost',
        spec: ['NET-07', 'NET-08'],
        facts: { kind: NETWORK, type: 'HostRule', syntax: COMMON },
        options: { hostRules: true },
        roundTrip: 'normalized',
        roundTripOutput: '0.0.0.0 localhost',
    },
    {
        id: 'doc-network-038',
        input: 'fe80::1%lo0 localhost',
        spec: ['NET-08'],
        facts: { kind: NETWORK, type: 'HostRule', syntax: COMMON },
        options: { hostRules: true },
    },
    {
        id: 'doc-network-039',
        input: '_200x250.png',
        spec: ['NET-07', 'NET-08'],
        facts: networkFacts('_200x250.png'),
        options: { hostRules: true },
    },
    {
        id: 'doc-network-040',
        input: '   $unknown',
        spec: ['NET-09', 'LIST-01'],
        facts: networkFacts('', ['unknown']),
        roundTrip: 'whitespace',
        roundTripOutput: '$unknown',
    },
    {
        id: 'doc-network-041',
        input: '@@',
        spec: ['NET-06'],
        error: { code: 'AdblockSyntaxError', at: '@@' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-network-042',
        // eslint-disable-next-line max-len
        input: String.raw`||example.com/*/$doc,to=click.example.com|track.example.com,urlskip=/\.example\.com\/[23][a-z]{0,2}\/([^\/?#]+)/ -uricomponent +https`,
        spec: ['DIA-07'],
        facts: networkFacts('||example.com/*/', [
            'doc',
            'to=click.example.com|track.example.com',
            String.raw`urlskip=/\.example\.com\/[23][a-z]{0,2}\/([^\/?#]+)/ -uricomponent +https`,
        ]),
    },
    {
        id: 'doc-network-043',
        input: '0.0.0.0 example.com#comment',
        spec: ['NET-08'],
        facts: { kind: NETWORK, type: 'HostRule', syntax: COMMON },
        options: { hostRules: true },
        roundTrip: 'whitespace',
        roundTripOutput: '0.0.0.0 example.com # comment',
    },
    {
        id: 'doc-cosmetic-001',
        input: '#$#body{',
        spec: ['SCRG-17'],
        error: { code: 'AdblockSyntaxError', at: 'body' },
    },
    {
        id: 'doc-cosmetic-002',
        input: '#$#body { color: red;',
        spec: ['SCRG-17'],
        error: { code: 'AdblockSyntaxError', at: 'body' },
    },
    {
        id: 'doc-cosmetic-003',
        input: "#$#@import 'https://example.com/x.css'; {}",
        spec: ['COS-03', 'SCRG-17'],
        error: { code: 'AdblockSyntaxError', at: '@import' },
    },
    {
        id: 'doc-cosmetic-004',
        input: '#$#@font-face { … }',
        spec: ['COS-03', 'SCRG-17'],
        error: { code: 'AdblockSyntaxError', at: '@font-face' },
    },
    {
        id: 'doc-cosmetic-005',
        input: '#$#@supports (x) { .ad { … } }',
        spec: ['COS-03', 'SCRG-17'],
        error: { code: 'AdblockSyntaxError', at: '@supports' },
    },
    {
        id: 'doc-cosmetic-006',
        input: 'example.com#$#;',
        spec: ['SCRG-17'],
        error: { code: 'AdblockSyntaxError', at: ';' },
    },
    {
        id: 'doc-cosmetic-007',
        input: '#$#abort-on-property-read 1',
        spec: ['SCRG-12', 'SCRG-17'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: [], args: ['abort-on-property-read', '1'],
        }),
    },
    {
        id: 'doc-cosmetic-008',
        input: 'example.org#$#ul:has(li)',
        spec: ['SCRG-12'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.org'], args: ['ul:has(li)'],
        }),
    },
    {
        id: 'doc-cosmetic-009',
        input: '#@$#abort-on-property-read a',
        spec: ['SCRG-15'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: [], args: ['abort-on-property-read', 'a'], exception: true,
        }),
    },
    {
        id: 'doc-cosmetic-010',
        input: 'example.org##+js(aopr, a):matches-path(/page)',
        spec: ['SCRG-06', 'UACT-04'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin', {
            domains: ['example.org'], args: ['aopr', 'a'],
        }),
    },
    {
        id: 'doc-cosmetic-011',
        input: '## .ad',
        spec: ['COS-13'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, { domains: [] }),
        roundTrip: 'whitespace',
        roundTripOutput: '##.ad',
    },
    {
        id: 'doc-cosmetic-012',
        input: '#@# .ad',
        spec: ['COS-01', 'COS-13'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, { domains: [], exception: true }),
        roundTrip: 'whitespace',
        roundTripOutput: '#@#.ad',
    },
    {
        id: 'doc-cosmetic-013',
        input: 'example.org ##.ad',
        spec: ['COS-07'],
        error: { code: 'AdblockSyntaxError', at: ' ' },
    },
    {
        id: 'doc-cosmetic-014',
        input: 'example.com, example.org##.ad',
        spec: ['COS-07'],
        error: { code: 'AdblockSyntaxError', at: ' ' },
    },
    {
        id: 'doc-cosmetic-015',
        input: '~~example.com##.ad',
        spec: ['COS-07'],
        error: { code: 'AdblockSyntaxError', at: '~~' },
    },
    {
        id: 'doc-cosmetic-016',
        input: '~ example.com##.ad',
        spec: ['COS-07'],
        error: { code: 'AdblockSyntaxError', at: '~ ' },
    },
    {
        id: 'doc-cosmetic-017',
        input: '#%#//scriptlet()',
        spec: ['JS-02'],
        error: { code: 'AdblockSyntaxError', at: '()' },
    },
    {
        id: 'doc-cosmetic-018',
        input: '#%#//scriptletX',
        spec: ['JS-02'],
        error: { code: 'AdblockSyntaxError', at: 'scriptletX' },
    },
    {
        id: 'doc-cosmetic-019',
        input: '#%#//scriptlet',
        spec: ['JS-02'],
        error: { code: 'AdblockSyntaxError', at: 'scriptlet' },
    },
    {
        id: 'doc-cosmetic-020',
        input: '#%#//scriptlet(\'a\', "b", \'c\')',
        spec: ['SCRG-01'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdGuard', {
            domains: [], args: ['a', 'b', 'c'],
        }),
    },
    {
        id: 'doc-cosmetic-021',
        input: '#@%#//scriptlet()',
        spec: ['SCRG-02'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdGuard', {
            domains: [], args: [], exception: true,
        }),
    },
    {
        id: 'doc-cosmetic-022',
        input: '##+js',
        spec: ['SCRG-10'],
        error: { code: 'AdblockSyntaxError', at: '+js' },
    },
    {
        id: 'doc-cosmetic-023',
        input: '##+js (a)',
        spec: ['SCRG-10'],
        error: { code: 'AdblockSyntaxError', at: '+js' },
    },
    {
        id: 'doc-cosmetic-024',
        input: 'example.com##.ad:remove(1)',
        spec: ['UACT-02', 'SCRG-10'],
        error: { code: 'AdblockSyntaxError', at: ':remove' },
    },
    {
        id: 'doc-cosmetic-025',
        input: '/a##b/##.ad',
        spec: ['COS-09'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, { domains: ['/a##b/'] }),
    },
    {
        id: 'doc-cosmetic-026',
        input: '||example.com/path##anchor',
        spec: ['NET-11'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, { domains: ['||example.com/path'] }),
    },
    {
        id: 'doc-cosmetic-027',
        input: '#@#^responseheader()',
        spec: ['HTML-07'],
        facts: cosmeticFacts('HtmlFilteringRule', 'UblockOrigin', { domains: [], exception: true }),
    },
    {
        id: 'doc-cosmetic-028',
        input: 'example.com##^responseheader()',
        spec: ['HTML-07'],
        error: { code: 'AdblockSyntaxError', at: ')' },
    },
    {
        id: 'doc-cosmetic-029',
        input: '##+js(x, b\\)',
        spec: ['SCRG-08'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin', {
            domains: [], args: ['x', 'b\\'],
        }),
    },
    {
        id: 'doc-cosmetic-030',
        input: '##+js(set-constant, a, it\\,s)',
        spec: ['SCRG-08'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin', {
            domains: [], args: ['set-constant', 'a', 'it,s'],
        }),
    },
    {
        id: 'doc-cosmetic-031',
        input: "##+js(a, 'a\\\\'b')",
        spec: ['SCRG-08'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin', {
            // The second quote does not end the argument, so uBlock Origin reads
            // all quotes as characters
            domains: [], args: ['a', "'a\\\\'b'"],
        }),
    },
    {
        id: 'doc-cosmetic-035',
        input: "#%#//scriptlet('set-constant', 'a', '')",
        spec: ['SCRG-01'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdGuard', {
            domains: [], args: ['set-constant', 'a', ''],
        }),
        loc: { 'args[2]': ["''", 1] },
    },
    {
        id: 'doc-cosmetic-036',
        input: 'example.com>>##+js(a)',
        spec: ['COS-11', 'SCRG-06'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'UblockOrigin', {
            domains: ['example.com>>'], args: ['a'],
        }),
    },
    {
        id: 'doc-cosmetic-037',
        input: 'example.com/path##.x',
        spec: ['COS-11'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, { domains: ['example.com/path'] }),
    },
    {
        id: 'doc-cosmetic-038',
        input: '##:matches-path(/x) .ad',
        spec: ['UACT-04'],
        facts: cosmeticFacts('ElementHidingRule', 'UblockOrigin', { domains: [] }),
    },
    {
        id: 'doc-cosmetic-039',
        input: '##.ad:matches-media((min-width: 800px))',
        spec: ['UACT-04'],
        facts: cosmeticFacts('ElementHidingRule', 'UblockOrigin', { domains: [] }),
    },
    {
        id: 'doc-cosmetic-042',
        input: '$$div[tag-content="""ad"""]',
        spec: ['HTML-02'],
        facts: cosmeticFacts('HtmlFilteringRule', 'AdGuard', { domains: [] }),
    },
    {
        id: 'doc-cosmetic-043',
        input: '$$script[max-length="-1"]',
        spec: ['HTML-02'],
        facts: cosmeticFacts('HtmlFilteringRule', 'AdGuard', { domains: [] }),
        options: { bodies: { html: true } },
    },
    {
        id: 'doc-cosmetic-044',
        input: '$$script[max-length="x"]',
        spec: ['HTML-02'],
        facts: cosmeticFacts('HtmlFilteringRule', 'AdGuard', { domains: [] }),
        options: { bodies: { html: true } },
    },
    {
        id: 'doc-cosmetic-045',
        input: '$$div:contains()',
        spec: ['HTML-03'],
        facts: cosmeticFacts('HtmlFilteringRule', 'AdGuard', { domains: [] }),
        options: { bodies: { html: true } },
    },
    {
        id: 'doc-cosmetic-046',
        input: 'example.org,/\\w{2\\,}\\.com/##.ad',
        spec: ['COS-09'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, {
            domains: ['example.org', '/\\w{2\\,}\\.com/'],
        }),
    },
    {
        id: 'doc-cosmetic-047',
        input: '*##.ad',
        spec: ['COS-10'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, { domains: ['*'] }),
    },
    {
        id: 'doc-cosmetic-048',
        input: 'example.org.##.ad',
        spec: ['COS-07'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, { domains: ['example.org.'] }),
    },
    {
        id: 'doc-cosmetic-049',
        input: 'com##.ad',
        spec: ['COS-07'],
        facts: cosmeticFacts('ElementHidingRule', COMMON, { domains: ['com'] }),
    },
    {
        id: 'doc-cosmetic-050',
        input: '[$path]example.com##.ad',
        spec: ['COS-12'],
        facts: cosmeticFacts('ElementHidingRule', 'AdGuard', { domains: ['example.com'] }),
    },
    {
        id: 'doc-cosmetic-051',
        input: '[$app=\\]app]example.com##.ad',
        spec: ['COS-12'],
        facts: cosmeticFacts('ElementHidingRule', 'AdGuard', { domains: ['example.com'] }),
    },
    {
        id: 'doc-cosmetic-052',
        input: '[$domain=example.com, app=a]##.ad',
        spec: ['COS-12', 'NET-14'],
        error: { code: 'AdblockSyntaxError', at: ' app' },
    },
    {
        id: 'doc-cosmetic-053',
        input: '#$#race start; snippet 1 2 3; race stop;',
        spec: ['SCRG-13'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', { domains: [] }),
    },
    {
        id: 'doc-cosmetic-054',
        input: 'example.com#$#log a\\ b',
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', 'a b'],
        }),
        loc: { 'args[1]': ['a\\ b', 1] },
    },
    {
        id: 'doc-cosmetic-055',
        input: 'example.com#$#log \\u0041',
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', 'A'],
        }),
        loc: { 'args[1]': ['\\u0041', 1] },
    },
    {
        id: 'doc-cosmetic-056',
        input: 'example.com#$#log a\\rb',
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', 'a\rb'],
        }),
        loc: { 'args[1]': ['a\\rb', 1] },
    },
    {
        id: 'doc-cosmetic-057',
        input: 'example.com#$#log a\\nb',
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', 'a\nb'],
        }),
        loc: { 'args[1]': ['a\\nb', 1] },
    },
    {
        id: 'doc-cosmetic-058',
        input: 'example.com#$#log a\\tb',
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', 'a\tb'],
        }),
        loc: { 'args[1]': ['a\\tb', 1] },
    },
    {
        id: 'doc-cosmetic-059',
        input: 'example.com#$#log a\\\\b',
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', 'a\\b'],
        }),
        loc: { 'args[1]': ['a\\\\b', 1] },
    },
    {
        id: 'doc-cosmetic-060',
        input: "example.com#$#log it\\'s",
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', "it's"],
        }),
        loc: { 'args[1]': ["it\\'s", 1] },
    },
    {
        id: 'doc-cosmetic-061',
        input: "example.com#$#log 'a'b'c'",
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', 'abc'],
        }),
    },
    {
        id: 'doc-cosmetic-062',
        input: "example.com#$#log ''",
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['log', ''],
        }),
        loc: { 'args[1]': ["''", 1] },
    },
    {
        id: 'doc-cosmetic-063',
        input: 'example.org$$div::before',
        spec: ['HTML-04'],
        error: { code: 'AdblockSyntaxError', at: '::' },
        known: KnownIssue.V6Architecture,
        options: { bodies: { html: true } },
    },
    {
        id: 'doc-cosmetic-064',
        input: 'example.com#$?##ad { remove: true !important; }',
        spec: ['COS-05'],
        facts: cosmeticFacts('CssInjectionRule', 'AdGuard', { domains: ['example.com'] }),
        roundTrip: 'normalized',
        roundTripOutput: 'example.com#$?##ad { remove: true; }',
    },
    {
        id: 'doc-cosmetic-065',
        input: 'example.com#$?#.ad { /* note */ remove: true; padding: 0; }',
        spec: ['COS-05'],
        facts: cosmeticFacts('CssInjectionRule', 'AdGuard', { domains: ['example.com'] }),
        roundTrip: 'normalized',
        roundTripOutput: 'example.com#$?#.ad { remove: true; padding: 0; }',
    },
    {
        id: 'doc-cosmetic-066',
        input: 'example.com#$#hide-if-contains /[/{]/ .ad',
        spec: ['SCRG-14'],
        facts: cosmeticFacts('ScriptletInjectionRule', 'AdblockPlus', {
            domains: ['example.com'], args: ['hide-if-contains', '/[/{]/', '.ad'],
        }),
        // The `/` in the character class ends the argument too late
        factsKnown: KnownIssue.LibraryDefect,
    },
    {
        id: 'doc-comment-001',
        input: '! aglint-disable some-rule',
        spec: ['CMT-05'],
        facts: commentFacts('CommentRule'),
    },
    {
        id: 'doc-comment-002',
        input: '! Diff-Path: …',
        spec: ['CMT-03'],
        facts: commentFacts('MetadataCommentRule'),
    },
    {
        id: 'doc-comment-003',
        input: '! Diff-Expires: …',
        spec: ['CMT-03'],
        facts: commentFacts('MetadataCommentRule'),
    },
    {
        id: 'doc-comment-004',
        input: '! Redirect: http://example.com/list.txt',
        spec: ['CMT-03'],
        facts: commentFacts('MetadataCommentRule'),
    },
    {
        id: 'doc-comment-005',
        input: '[uBlock Origin]',
        spec: ['CMT-04'],
        facts: commentFacts('AgentCommentRule'),
    },
    {
        id: 'doc-comment-006',
        input: '!#17ce.com',
        spec: ['PRE-07'],
        facts: commentFacts('CommentRule'),
    },
    {
        id: 'doc-comment-007',
        input: '!# if (adguard)',
        spec: ['PRE-04', 'PRE-07'],
        facts: commentFacts('CommentRule'),
    },
    {
        id: 'doc-comment-008',
        input: '!#-----------',
        spec: ['PRE-07'],
        facts: commentFacts('CommentRule'),
    },
    {
        // AdGuard takes the line for a part of a condition, uBlock Origin does not
        id: 'doc-comment-009',
        input: '!#ifabc',
        spec: ['PRE-07'],
        error: { code: 'AdblockSyntaxError', at: 'abc' },
        known: KnownIssue.V6Architecture,
    },
    {
        // AdGuard takes the line for a part of a condition, uBlock Origin does not
        id: 'doc-comment-010',
        input: '!#ifx',
        spec: ['PRE-07'],
        error: { code: 'AdblockSyntaxError', at: 'x' },
        known: KnownIssue.V6Architecture,
    },
    {
        // AdGuard takes the line for a part of a condition, uBlock Origin does not
        id: 'doc-comment-011',
        input: '!#endifabc',
        spec: ['PRE-07'],
        error: { code: 'AdblockSyntaxError', at: 'abc' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-012',
        input: '!#if(x)',
        spec: ['PRE-03'],
        facts: commentFacts('PreProcessorCommentRule'),
        roundTrip: 'whitespace',
        roundTripOutput: '!#if (x)',
    },
    {
        id: 'doc-comment-013',
        input: '  !#if x',
        spec: ['PRE-03', 'LIST-01'],
        facts: commentFacts('PreProcessorCommentRule'),
        roundTrip: 'whitespace',
        roundTripOutput: '!#if x',
    },
    {
        id: 'doc-comment-014',
        input: '!#if 1',
        spec: ['PRE-03'],
        error: { code: 'AdblockSyntaxError', at: '1' },
    },
    {
        id: 'doc-comment-015',
        input: '!#safari_cb_affinity general',
        spec: ['PRE-06'],
        error: { code: 'AdblockSyntaxError', at: 'general' },
    },
    {
        id: 'doc-comment-017',
        input: '#',
        spec: ['CMT-02'],
        facts: commentFacts('CommentRule'),
    },
    {
        id: 'doc-comment-018',
        input: '# text',
        spec: ['CMT-02'],
        facts: commentFacts('CommentRule'),
    },
    {
        id: 'doc-comment-019',
        input: '##',
        spec: ['CMT-02'],
        facts: commentFacts('CommentRule'),
    },
    {
        id: 'doc-comment-020',
        input: '####…',
        spec: ['CMT-02'],
        facts: commentFacts('CommentRule'),
    },
    {
        id: 'doc-comment-021',
        input: '#comment',
        spec: ['CMT-02'],
        facts: commentFacts('CommentRule'),
    },
    {
        id: 'doc-comment-022',
        input: 'abc',
        spec: ['NET-07'],
        facts: networkFacts('abc'),
    },
    {
        id: 'doc-comment-023',
        input: '!#include',
        spec: ['PRE-01'],
        error: { code: 'AdblockSyntaxError', at: 'include' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-024',
        input: '!#if',
        spec: ['PRE-03'],
        error: { code: 'AdblockSyntaxError', at: 'if' },
        known: KnownIssue.V6Architecture,
    },
    {
        id: 'doc-comment-025',
        input: '!#if false',
        spec: ['PRE-05'],
        facts: commentFacts('PreProcessorCommentRule'),
    },
    {
        id: 'doc-comment-026',
        input: '!#if cap_html_filtering',
        spec: ['PRE-05'],
        facts: commentFacts('PreProcessorCommentRule'),
    },
    {
        // Both AdGuard and uBlock Origin end the condition here
        id: 'doc-comment-027',
        input: '!#endif//x',
        spec: ['PRE-03'],
        facts: commentFacts('PreProcessorCommentRule'),
        roundTrip: 'whitespace',
        roundTripOutput: '!#endif //x',
    },
    {
        id: 'doc-comment-028',
        input: "!+ PLATFORM('a)",
        spec: ['HINT-02'],
        facts: { ...commentFacts('HintCommentRule'), syntax: 'AdGuard' },
    },
    {
        id: 'doc-list-001',
        input: '\uFEFF||example.com^',
        spec: ['LIST-01'],
        facts: networkFacts('||example.com^'),
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^',
    },
    {
        id: 'doc-list-002',
        input: '\u00A0||example.com^\u00A0',
        spec: ['LIST-01'],
        facts: networkFacts('||example.com^'),
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^',
    },
    {
        id: 'doc-list-004',
        input: '\f||example.com^\f',
        spec: ['LIST-01'],
        facts: networkFacts('||example.com^'),
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^',
    },
    {
        id: 'doc-list-005',
        input: '\v||example.com^\v',
        spec: ['LIST-01'],
        facts: networkFacts('||example.com^'),
        roundTrip: 'whitespace',
        roundTripOutput: '||example.com^',
    },
];
