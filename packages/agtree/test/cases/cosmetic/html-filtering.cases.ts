/* eslint-disable max-len */
import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-html-adg-001',
    input: '[$domain=example.com]example.org$$script[data-src="banner"]',
    spec: ['HTML-01', 'COS-12'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-002',
    input: 'example.org$@$script[data-src="banner"]',
    spec: ['HTML-01'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-003',
    input: 'example.org$$[attr="value with "" quotes"]',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'html-attr-escaped-backslash-001',
    input: String.raw`example.org$$[attr="a\\"]`,
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-004',
    input: 'example.org$$[attr=""" value with quotes"]',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-005',
    input: 'example.org$$[attr="value with quotes """]',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-006',
    input: 'example.org$$[attr="[attr=""test""]"]',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-007',
    input: 'example.org$$[attr=\'value with "" quotes\']',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-008',
    input: 'example.org$$div',
    spec: ['HTML-04'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-009',
    input: 'example.org$$div > span + a ~ h1',
    spec: ['HTML-04'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-010',
    input: 'example.org$$div > span, .class + #id',
    spec: ['HTML-04'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-011',
    input: 'example.org$$div[some_attr]',
    spec: ['HTML-04'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-012',
    input: 'example.org$$:contains((function(g,b,a,c,e,d))',
    spec: ['HTML-03'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-013',
    input: 'example.org$$div > :contains((function(g,b,a,c,e,d))',
    spec: ['HTML-03'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-014',
    input: 'example.org$$div :contains((function(g,b,a,c,e,d))',
    spec: ['HTML-03'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.org'],
    },
}, {
    id: 'cos-html-adg-015',
    input: '$$script[tag-content="adblock"]',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-html-adg-016',
    input: '$$div[custom_attr]',
    spec: ['HTML-01'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-html-adg-017',
    input: '$@$script[tag-content="adblock"]',
    spec: ['HTML-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: true,
        domains: [],
    },
}, {
    id: 'cos-html-adg-018',
    input: 'example.com,~example.net$$script[tag-content="adblock"]',
    spec: ['HTML-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com', '~example.net'],
    },
}, {
    id: 'cos-html-adg-019',
    input: 'example.com,~example.net$@$script[tag-content="adblock"]',
    spec: ['HTML-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.com', '~example.net'],
    },
}, {
    id: 'cos-html-adg-020',
    input: 'example.com$$script[tag-content="adblock"]',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-html-adg-021',
    input: '$$[attr="value with "" quotes"]',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-html-adg-022',
    input: '$$[attr=\'value with "" quotes\']',
    spec: ['HTML-02'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-html-adg-023',
    input: '$$script:contains((function(g,b,a,c,e,d))',
    spec: ['HTML-03'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-html-adg-024',
    input: '$$div[style="display: none !important;"]:contains(\'ed2k://)',
    spec: ['HTML-03'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-html-adg-025',
    input: '$$script:contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)',
    spec: ['HTML-03'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-html-adg-026',
    input: '$$div :has-text(/foo[)]/)',
    spec: ['HTML-03'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-html-ubo-001',
    input: 'example.com##^script:has-text(detect)',
    spec: ['HTML-06'],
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
    id: 'cos-html-ubo-002',
    input: 'example.com#@#^script:has-text(detect)',
    spec: ['HTML-06'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: true,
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
    id: 'cos-html-ubo-003',
    input: 'example.com##^ script',
    spec: ['HTML-06'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##^script',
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
    id: 'cos-html-ubo-004',
    input: 'example.com##^div',
    spec: ['HTML-06'],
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
    id: 'cos-html-ubo-005',
    input: '##^script:has-text(adblock)',
    spec: ['HTML-06'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-html-ubo-006',
    input: '#@#^script:has-text(adblock)',
    spec: ['HTML-06'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: true,
        domains: [],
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
    id: 'cos-html-ubo-007',
    input: 'example.com,~example.net##^script:has-text(adblock)',
    spec: ['HTML-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com', '~example.net'],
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
    id: 'cos-html-ubo-008',
    input: 'example.com,~example.net#@#^script:has-text(adblock)',
    spec: ['HTML-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: true,
        domains: ['example.com', '~example.net'],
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
    id: 'cos-html-ubo-009',
    input: 'example.com##^script:has-text(adblock)',
    spec: ['HTML-06'],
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
    id: 'cos-html-ubo-010',
    input: 'example.com,example.org##^div.c0 div.c1 div.c2 div.c3 div.c4 div.c5 div.c6 div.c7 div.c8 div.c9 div.c10 div.c11 div.c12 div.c13 div.c14 div.c15 div.c16 div.c17 div.c18 div.c19',
    spec: ['HTML-06'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com', 'example.org'],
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
    id: 'cos-html-header-001',
    input: 'example.com##^responseheader(Test)',
    spec: ['HTML-07'],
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
    id: 'cos-html-header-002',
    input: 'example.com##^  responseheader(  Test  )  ',
    spec: ['HTML-07'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##^responseheader(Test)',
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
    id: 'cos-html-header-003',
    input: '##^responseheader(Test)',
    spec: ['HTML-07'],
    options: { bodies: { html: true } },
    facts: {
        kind: 'Cosmetic',
        type: 'HtmlFilteringRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-html-header-004',
    input: '[$path=/x]example.com##^responseheader(foo)',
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
}] satisfies Case[];

export default defineCases('cosmetic/html-filtering', cases);
