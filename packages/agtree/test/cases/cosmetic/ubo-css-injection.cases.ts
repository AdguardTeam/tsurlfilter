/* eslint-disable max-len */
import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-ubo-style-001',
    input: '##body:style(padding: 0;)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-002',
    input: '##body[style="opacity: 0;"]:style(opacity: 1 !important;)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-003',
    input: '##body:matches-media((min-width: 1024px) and (max-width: 1920px)):style(padding: 0 !important;)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-004',
    input: '#@#body:style(padding: 0;)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: true,
        domains: [],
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
    id: 'cos-ubo-style-005',
    input: 'example.com,~example.net#@#:matches-path(/something) body > .container:has-text(/ad/):matches-media((min-width: 1024px) and (max-width: 1920px)):style(padding: 0 !important;)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: true,
        domains: ['example.com', '~example.net'],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-006',
    input: '##body:style()',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-007',
    input: '##body:style(   )',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '##body:style()',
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
    id: 'cos-ubo-style-008',
    input: '##:style(padding: 0)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-009',
    input: '##:matches-media((min-width:1024px)):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '##:matches-media((min-width:1024px)) :style(color:red)',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-010',
    input: '##body:style(padding: 0 !important;)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-011',
    input: '##h1::before:style(padding: 0;)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-012',
    input: '##body:style(color red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-013',
    input: '##body:style(a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-014',
    input: "example.com##div[title='ab']:style(color:red)",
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
    id: 'cos-ubo-style-015',
    input: "example.com##:matches-path(/x) div[title='ab']:style(color:red)",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-016',
    input: '##div:matches-media((min-width: 100px)) .foo:style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-017',
    input: '##div:not(.ad):style(color:red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-018',
    input: '##div:matches-path(/x)[title="ab" i]:style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-019',
    input: '##div[title=":matches-path(/x)"]:style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-020',
    input: '##div[title=":matches-path(/x)"]:style(color:blue)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-021',
    input: '##div[title=":matches-media((min-width: 100px))"]:style(color:blue)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-022',
    input: '##div[title=":style(color:red)"]:style(color:blue)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-023',
    input: '##div[title=":remove()"]:style(color:blue)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-024',
    input: "##div[title=':matches-path(/x)']:style(color:blue)",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-025',
    input: "##div[title=':matches-media((min-width: 100px))']:style(color:blue)",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-026',
    input: "##div[title=':style(color:red)']:style(color:blue)",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-027',
    input: "##div[title=':remove()']:style(color:blue)",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-028',
    input: '##div[title=":matches-path(/x)"]:matches-media((min-width: 100px)):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-029',
    input: '##div[title="a\\":matches-path(/x)\\"b"]:style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-030',
    input: '##div:style(content: ":remove()")',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-031',
    input: "##div:style(content: ':matches-path(/x)')",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-032',
    input: "##div:matches-path(/'/):style(color:red)",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-033',
    input: '##div:matches-path(/[(]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-034',
    input: '##div:matches-path(/[)]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-035',
    input: '##div:matches-path(/[)]/i):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-036',
    input: '##div:matches-path(/[)]/im):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-037',
    input: '##div:matches-path(/[)]/imu):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-038',
    input: '##div:not(:matches-path(/[(]/i)):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-039',
    input: '##div:matches-path(/[a)b]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-040',
    input: '##div:matches-path(/[))]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-041',
    input: '##div:matches-path(/[)(]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-042',
    input: '##div:matches-path(/[a-z)(]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-043',
    input: '##div:not(:matches-path(/[)(]/)):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-044',
    input: '##div:matches-path(/[a-z)]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-045',
    input: '##div:matches-path(/[\\])]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-046',
    input: '##div:matches-path(/^/[(]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-047',
    input: '##div:not(:matches-path(/[)]/)):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-048',
    input: '##div:matches-path(/foo):style(background:url(/))',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-049',
    input: '##div:matches-path(/foo[):has-text(/]/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-050',
    input: 'example.com##div:matches-path(/[/):style(background:url(/x[abc]/))',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-051',
    input: "##div:has-text(It's):style(color:red)",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-052',
    input: "##div:has-text(It's):matches-media((min-width: 100px)):style(color:red)",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-053',
    input: "##div:unknown(It's):style(content:'x')",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-054',
    input: "##div:has-text(It's):style(content:'x')",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-055',
    input: "##.banner:has-text(Don't):style(background-image: url('a.png'))",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-056',
    input: "##div:matches-path(/can't/):style(content:'x')",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-057',
    input: "##div:matches-path(/can't/):style(background:url('a.png'))",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-058',
    input: "##div:has-text(Don't)[title='x']:style(color:red)",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-059',
    input: "##.ad:has-text(/it's/)[title='x']:style(color:red)",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-060',
    input: "##div:has-text(It's)[title='x']:matches-media((min-width: 1px)):style(color:red)",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-061',
    input: "##div:has-text(It's):matches-media((max-width: 600px)):has-text(Don't):style(color:red)",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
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
    id: 'cos-ubo-style-062',
    input: "##div:has-text([It's])[title='x']:style(content:'y')",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-063',
    input: "##div:has-text([)[title='x']:has-text(It's):style(content:'y')",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-064',
    input: "##div:matches-path(/[/)[title='x']:style(content:'y')",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-065',
    input: "##div:has-text([It's]):matches-media((min-width: 1px)):style(color:red)",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-066',
    input: '##div:has-text(:remove()):style(color:red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-067',
    input: "##div:matches-path(/[']/):style(content:'x')",
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-068',
    input: '##div:matches-path(/:remove()/):style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-069',
    input: '##div:has-text("Great :("):style(color:red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-070',
    input: '##div:has-text(") Great"):style(color:red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-071',
    input: "##div:has-text('Great :('):style(color:red)",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-072',
    input: '##div:has-text("It\'s (fine)"):style(color:red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-073',
    input: '##div:xpath(//div[@title="("]):style(color:red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-074',
    input: "##a[title='Don't']:style(background:url('x.png'))",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-075',
    input: "##a[title='x]:style(content:'y')",
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-076',
    input: '##div[data-v="]"]:style(color:red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-077',
    input: '##div:not([title=":matches-path(/x)"])',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-ubo-style-078',
    input: '##div :matches-path(/x) .foo:style(color:red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-079',
    input: '##div\t.foo:style(color:red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-080',
    input: '##div:style(color:red;background:blue)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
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
    id: 'cos-ubo-style-081',
    input: '##body:not(:matches-media((min-width: 750px))):style(color: red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-082',
    input: '##body:matches-media((min-width: 750px)):style(color: red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-083',
    input: '##body:not(:not(:matches-media((min-width: 750px)))):style(color: red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-style-084',
    input: '##body:not(:not(:not(:matches-media((min-width: 750px))))):style(color: red)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-remove-001',
    input: '##.ads:remove()',
    spec: ['UACT-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-remove-002',
    input: '##body:remove(something)',
    spec: ['UACT-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTrip: 'normalized',
    roundTripOutput: '##body:remove()',
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-remove-003',
    input: '##.ad:matches-media((max-width: 600px)):remove()',
    spec: ['UACT-02', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-media' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-remove-004',
    input: 'example.com#@#.ads:remove()',
    spec: ['UACT-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: true,
        domains: ['example.com'],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-remove-005',
    input: '##body:remove()',
    spec: ['UACT-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':remove' },
            known: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-ubo-remove-006',
    input: '##div:matches-path(/x).foo:remove()',
    spec: ['UACT-02', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.LibraryDefect,
    dialects: {
        adguard: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        abp: {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+abp': {
            error: { code: 'DialectNotAccepted', at: ':matches-path' },
            known: KnownIssue.V6Architecture,
        },
    },
}] satisfies Case[];

export default defineCases('cosmetic/ubo-css-injection', cases);
