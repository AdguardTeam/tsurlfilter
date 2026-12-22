/* eslint-disable max-len */
import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-css-001',
    input: '#$#body { padding: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-002',
    input: '#@$#body { padding: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: true,
        domains: [],
    },
}, {
    id: 'cos-css-003',
    input: 'example.com,~example.net#$#body { padding: 0; }',
    spec: ['COS-03', 'COS-07'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com', '~example.net'],
    },
}, {
    id: 'cos-css-004',
    input: 'example.com,~example.net#@$#body { padding: 0; }',
    spec: ['COS-03', 'COS-07'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.com', '~example.net'],
    },
}, {
    id: 'cos-css-005',
    input: 'example.com#$#body { padding: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-css-006',
    input: 'example.com#@$#body { padding: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.com'],
    },
}, {
    id: 'cos-css-007',
    input: '#$?#body:-abp-has(.ad) { padding: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-008',
    input: '#@$?#body:-abp-has(.ad) { padding: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: true,
        domains: [],
    },
}, {
    id: 'cos-css-009',
    input: 'example.com,~example.net#$?#body:-abp-has(.ad) { padding: 0; }',
    spec: ['COS-03', 'COS-07'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com', '~example.net'],
    },
}, {
    id: 'cos-css-010',
    input: '#$#div.class { color: red; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-011',
    input: '#$#div.class > span { color: red; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-012',
    input: '#$#h1::before { color: red }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-013',
    input: '#$#body { padding: 0 !important; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-014',
    input: '#$#body { color red }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-015',
    input: 'example.com#$#div { color: red }',
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-css-media-001',
    input: '#$#@media (min-height: 1024px) and (max-height: 1920px) { body { padding: 0; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-media-002',
    input: 'example.com,~example.net#$#@media (min-height: 1024px) and (max-height: 1920px) { body { padding: 0; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com', '~example.net'],
    },
}, {
    id: 'cos-css-media-003',
    input: '#$?#@media (min-height: 1024px) and (max-height: 1920px) { body:-abp-has(.ad) { padding: 0; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-media-004',
    input: 'example.com,~example.net#$?#@media (min-height: 1024px) and (max-height: 1920px) { body:-abp-has(.ad) { padding: 0; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com', '~example.net'],
    },
}, {
    id: 'cos-css-media-005',
    input: 'example.com,~example.net#@$?#@media (min-height: 1024px) and (max-height: 1920px) { body:-abp-has(.ad) { padding: 0; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: true,
        domains: ['example.com', '~example.net'],
    },
}, {
    id: 'cos-css-media-006',
    input: '#$#@media (min-height: 1024px) { body { padding: 0; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-media-007',
    input: '#$#@media (max-width: 768px) { body { padding: 0; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-media-008',
    input: 'example.com#$#@media screen { .a.b.c.d.e.f { color: red; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-css-media-009',
    input: '#$#@media screen { body { padding: 0; } }',
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-media-010',
    input: "#$?#@media screen { main:contains(blockId: 'R-A)) { color: red; } }",
    spec: ['COS-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-remove-001',
    input: 'example.com#$#.ads { remove: true; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-css-remove-002',
    input: '#$?#.ads:-abp-has(.inner) { remove: true; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-remove-003',
    input: '#$#body { remove: true; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-remove-004',
    input: '#$#.textad { remove: true; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-remove-005',
    input: '#$?#div:contains(cookies) { remove: true; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-remove-006',
    input: '#$?#.ad { remove:   true ; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '#$?#.ad { remove: true; }',
}, {
    id: 'cos-css-remove-007',
    input: '#$?#.ad { remove: true; display: none; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
}, {
    id: 'cos-css-remove-008',
    input: "#$?#.banner { remove: true; content: '}' }",
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
}, {
    id: 'cos-css-remove-009',
    input: "#$?#.x { content: 'remove: true' }",
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-remove-010',
    input: '#$?#.x { content: "remove: true" }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-remove-011',
    input: '#$?#.ad { no-remove: true; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-remove-012',
    input: '#$?#body { display: none !important; }',
    spec: ['COS-05'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-body-001',
    input: '#$?#body { padding: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-body-002',
    input: '#$?#body { padding: 0; margin: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-body-003',
    input: '#$?#body { background-color: #333!important; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-body-004',
    input: '#$?#  body  {  padding: 0;  }',
    spec: ['COS-03'],
    facts: {
        kind: 'Comment',
        type: 'CommentRule',
        syntax: 'Common',
        marker: '#',
    },
    loc: {
        marker: ['#', 1],
    },
}, {
    id: 'cos-css-body-005',
    input: '#$?#.single-cta-wrapper { display: none !important: }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-body-006',
    input: "#$?#main > div:has(> div > div > script:contains(blockId: 'R-A)) { position: absolute !important; top: -9999px !important; }",
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-body-007',
    input: '#$?#div[data-x="{"] { padding: 0; }',
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-body-008',
    input: "#$?#div[data-x='{'] { padding: 0; }",
    spec: ['COS-03'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdGuard',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-css-snippet-001',
    input: '#$#abort-on-property-read foo',
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['abort-on-property-read', 'foo'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-css-snippet-002',
    input: '#$#abp-snippet',
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['abp-snippet'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-css-snippet-003',
    input: '#$#snippet0 \'{"a":1}\'',
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['snippet0', '{"a":1}'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-css-snippet-004',
    input: "#$#log 'a{b'",
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['log', 'a{b'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-css-snippet-005',
    input: "#$#.banner { remove: true; content: '}'",
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['.banner', '{', 'remove:', 'true', 'content:', '}'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-css-snippet-006',
    input: "#$#log 'hello {world}",
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['log', "'hello {world}"],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-css-snippet-007',
    input: "#$#log 'a{b",
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['log', "'a{b"],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-css-snippet-008',
    input: '#$#.ad " { display: none !important; }',
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ['.ad', '" { display: none !important; }'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-css-snippet-009',
    input: "#$#div[x='a { remove: true; }",
    spec: ['SCRG-17'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
        args: ["div[x='a { remove: true; }"],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            error: { code: 'DialectNotAccepted', at: '#$#' },
            known: KnownIssue.V6Architecture,
        },
    },
}] satisfies Case[];

export default defineCases('cosmetic/css-injection', cases);
