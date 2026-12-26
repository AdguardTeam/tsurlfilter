/**
 * @file Syntax that only a scan of the body can find. Without its dialect, it is part of the selector. The place of an
 * operator in a selector has a meaning, so the generator has to keep it.
 */

import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

import { DialectSets } from './_sets';

/**
 * Result of the generic rules below without uBlock Origin: the operators are part of the selector.
 */
const WITHOUT_OPERATORS = DialectSets.withoutUbo({
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'Common',
        exception: false,
        domains: [],
    },
    known: KnownIssue.V6Architecture,
});

const cases = [{
    id: 'dia-body-001',
    input: '##.ad:style(color: red)',
    spec: ['UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    dialects: DialectSets.withoutUbo({
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            exception: false,
            domains: [],
        },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-body-002',
    input: '##.ad.big:remove()',
    spec: ['UACT-02'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    dialects: DialectSets.withoutUbo({
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            exception: false,
            domains: [],
        },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-body-003',
    input: '##.ad.big:matches-media((min-width: 800px))',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: DialectSets.withoutUbo({
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            exception: false,
            domains: [],
        },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-body-004',
    input: '##.ad.big:matches-path(/page)',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: DialectSets.withoutUbo({
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            exception: false,
            domains: [],
        },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-body-005',
    input: 'example.com##.ad { display: none; }',
    spec: ['COS-06'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'AdblockPlus',
        exception: false,
        domains: ['example.com'],
    },
    dialects: DialectSets.withoutAbp({
        facts: {
            kind: 'Cosmetic',
            type: 'ElementHidingRule',
            syntax: 'Common',
            exception: false,
            domains: ['example.com'],
        },
        factsKnown: KnownIssue.V6Architecture,
    }),
}, {
    // The modifier list belongs to AdGuard, so the body is not read as uBlock Origin syntax.
    id: 'dia-body-006',
    input: '[$path=/a]example.com##.ad:style(color:red)',
    spec: ['COS-12', 'UACT-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
    known: KnownIssue.V6Architecture,
    dialects: DialectSets.withoutAdGuard({
        error: { code: 'DialectNotAccepted', at: '[$' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-body-007',
    input: '[$path=/a]example.com##.ad:matches-path(/b)',
    spec: ['COS-12', 'UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'AdGuard',
        exception: false,
        domains: ['example.com'],
    },
    known: KnownIssue.V6Architecture,
    dialects: DialectSets.withoutAdGuard({
        error: { code: 'DialectNotAccepted', at: '[$' },
        known: KnownIssue.V6Architecture,
    }),
}, {
    id: 'dia-body-008',
    input: '##.a:matches-path(/x), .b',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: WITHOUT_OPERATORS,
}, {
    id: 'dia-body-009',
    input: '##.a, .b:not(:matches-path(/x)) .c',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: WITHOUT_OPERATORS,
}, {
    id: 'dia-body-010',
    input: '##.a :matches-path(/x)',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: WITHOUT_OPERATORS,
}, {
    id: 'dia-body-011',
    input: '##:matches-path(/x).a',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: WITHOUT_OPERATORS,
}, {
    id: 'dia-body-012',
    input: '##.a:matches-path(/x) .b:matches-media((min-width: 1px))',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'ElementHidingRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: WITHOUT_OPERATORS,
}, {
    id: 'dia-body-013',
    input: '##.a:matches-media((min-width: 1px)), .b:style(color: red)',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: WITHOUT_OPERATORS,
}, {
    id: 'dia-body-014',
    input: '##:matches-path(/x).a:matches-media((min-width: 1px)) .b:remove()',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: WITHOUT_OPERATORS,
}, {
    id: 'dia-body-015',
    input: '##.a :matches-media((min-width: 1px)):matches-path(/x) .b:style(color: red)',
    spec: ['UACT-04'],
    facts: {
        kind: 'Cosmetic',
        type: 'CssInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: [],
    },
    roundTripKnown: KnownIssue.V6Architecture,
    dialects: WITHOUT_OPERATORS,
}] satisfies readonly Case[];

export default defineCases('dialects/body-syntax', cases);
