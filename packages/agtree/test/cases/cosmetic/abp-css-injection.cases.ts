import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'cos-abp-css-001',
    input: '##div[data-v="["] {color:red}',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '##div[data-v="["] { color:red }',
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-002',
    input: '##div[data-v="]"] {color:red}',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '##div[data-v="]"] { color:red }',
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-003',
    input: "##div[data-v='['] {color:red}",
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: "##div[data-v='['] { color:red }",
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-004',
    input: "##div[data-v=']'] {color:red}",
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: "##div[data-v=']'] { color:red }",
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-005',
    input: '##div[data-v="a\\"[b"] {color:red}',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '##div[data-v="a\\"[b"] { color:red }',
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-006',
    input: '##div[data-v="{"] {color:red}',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '##div[data-v="{"] { color:red }',
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-007',
    input: '##div[data-v="{"]',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-abp-css-008',
    input: '##div[data-v="{"] .ad',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: [],
    },
}, {
    id: 'cos-abp-css-009',
    input: "##div:has-text(It's) {color:red}",
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: "##div:has-text(It's) { color:red }",
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-010',
    input: "##div:has-text(it's) {color:red; content:'x'}",
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'none',
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-011',
    input: '##div[data-v="x"] {color:red}',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '##div[data-v="x"] { color:red }',
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
            roundTripKnown: KnownIssue.V6Architecture,
        },
    },
}, {
    id: 'cos-abp-css-012',
    input: '##.banner { display: none; }',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: [],
    },
    dialects: {
        adguard: {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
        },
        ubo: {
            error: { code: 'DialectNotAccepted', at: '{' },
            known: KnownIssue.V6Architecture,
        },
        'adguard+ubo': {
            facts: {
                kind: 'Cosmetic',
                type: 'CssInjectionRule',
                syntax: 'AdblockPlus',
                exception: false,
                domains: [],
            },
            factsKnown: KnownIssue.V6Architecture,
        },
    },
}] satisfies Case[];

export default defineCases('cosmetic/abp-css-injection', cases);
