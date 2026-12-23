import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-modlist-001',
    input: '[$path=/page]example.com##.ads',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-modlist-002',
    input: '  [$path=/page]example.com##.ads',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '[$path=/page]example.com##.ads',
}, {
    id: 'cos-modlist-003',
    input: '[$domain=example.com]##.ads',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-modlist-004',
    input: '[$path=/page,domain=example.com]##.ads',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-modlist-005',
    input: '[$domain=example.com,path=/[abc]/]##.selector',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-modlist-006',
    input: '[$path=/[/]/]##.ad',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-modlist-007',
    input: '[$path=/page]example.com,test.org##.ads',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com', 'test.org'],
    },
}, {
    id: 'cos-modlist-008',
    input: '[$path=/page]example.com#@#.ads',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.com'],
    },
}, {
    id: 'cos-modlist-009',
    input: '[$path=/page]example.com#?#.ads',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-modlist-010',
    input: '[$domain=/example[0-9]\\.(com|org)/]##.ad',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-modlist-011',
    input: '[$domain=/example\\d{1,}\\.(com|org)/]##.ad',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-modlist-012',
    input: '[$domain=/example\\.(com|org)/,path=/page]##.ad',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-modlist-013',
    input: '[$path=/^[a-z0-9]{5,}\\.(?=.*[a-z])(?=.*[0-9])[a-z0-9]{17,}\\.(cfd|sbs|shop)$/]##.ad',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-modlist-014',
    input: '[$path=/page]example.com#@$#abort-on-property-read foo',
    spec: ['COS-12', 'SCRG-15'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: true,
        domains: ['example.com'],
        args: ['abort-on-property-read', 'foo'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#@$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#@$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#@$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-modlist-015',
    input: '[$path=/x]example.com##+js(aopr, a)',
    spec: ['SCRG-06', 'COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['aopr', 'a'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '+js' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-modlist-016',
    input: '[$path=/x]example.com##^div',
    spec: ['COS-12', 'HTML-06'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '^' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '^' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '^' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-modlist-017',
    input: '[$path=/x,domain=a.com]example.com##^responseheader(foo)',
    spec: ['COS-12', 'HTML-07'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '^' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: '^' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: '^' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-modlist-018',
    input: 'example.com##div:style(color: red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':style' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':style' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':style' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-modlist-019',
    input: '[$path=/a]b/]example.com##.x',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-modlist-020',
    input: '[$path=/ads|/b[/]x/]example.com##.x',
    spec: ['COS-12'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}] satisfies Case[];

export default defineCases('cosmetic/adguard-modifiers', cases);
