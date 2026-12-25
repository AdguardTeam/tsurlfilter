/* eslint-disable max-len */
import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-ubo-modifier-001',
    input: '##:matches-path(/page) .ad',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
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
    id: 'cos-ubo-modifier-002',
    input: 'example.com##:matches-path(/page) .ad',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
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
    id: 'cos-ubo-modifier-003',
    input: '##.ad:matches-path(/page)',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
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
    id: 'cos-ubo-modifier-004',
    input: '##:matches-path(/\\/(sub1|sub2)\\/page/) .ad',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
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
    id: 'cos-ubo-modifier-005',
    input: '##:matches-media((min-width: 1024px)) .ad',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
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
    id: 'cos-ubo-modifier-006',
    input: '##:not(:matches-path(/exclude)) .foo',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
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
    id: 'cos-ubo-modifier-007',
    input: '##:not(:not(:matches-path(/path))) .foo',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTrip: 'normalized',
    roundTripOutput: '##:matches-path(/path) .foo',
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
    id: 'cos-ubo-modifier-008',
    input: '##:not(:not(:not(:matches-path(/path)))) .foo',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTrip: 'normalized',
    roundTripOutput: '##:not(:matches-path(/path)) .foo',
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
    id: 'cos-ubo-modifier-009',
    input: '##:not(:matches-media((min-width: 1024px))) .ad',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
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
    id: 'cos-ubo-modifier-010',
    input: '##:not(:not(:matches-media((min-width: 1024px)))) .ad',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTrip: 'normalized',
    roundTripOutput: '##:matches-media((min-width: 1024px)) .ad',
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
    id: 'cos-ubo-modifier-011',
    input: '##:not(:not(:not(:matches-media((min-width: 1024px))))) .ad',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTrip: 'normalized',
    roundTripOutput: '##:not(:matches-media((min-width: 1024px))) .ad',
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
    id: 'cos-ubo-modifier-012',
    input: 'dawn.fi##:not(:matches-path(/^/$/)) .header:not(:matches-media((min-width: 750px))) + div[class] + div[class] .mobile-top-ad:style(margin: -10px auto !important)',
    spec: ['UACT-01', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['dawn.fi'],
    },
    roundTripKnown: KnownIssue.V6Architecture,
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
    id: 'cos-ubo-modifier-013',
    input: '##:matches-path(/page):matches-media((min-width: 1024px)) .ad',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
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
    id: 'cos-ubo-modifier-014',
    input: 'example.com##div:has-text(advertisement)',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}, {
    id: 'cos-ubo-modifier-015',
    input: 'example.com##div:matches-css(display: block)',
    spec: ['COS-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: ['example.com'],
    },
}] satisfies Case[];

export default defineCases('cosmetic/ubo-modifiers', cases);
