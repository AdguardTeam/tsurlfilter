import { KnownIssue } from '../known-issues';

import { type Case, defineCases } from './_schema';

const cases = [{
    id: 'net-whitespace-001',
    input: '  ||example.com^  ',
    spec: ['LIST-01'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.com^',
}, {
    id: 'net-whitespace-002',
    input: '||example.com^$domain=example.org|example.net \t',
    spec: ['LIST-01'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
        modifiers: ['domain=example.org|example.net'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.com^$domain=example.org|example.net',
}, {
    id: 'net-whitespace-003',
    input: '||example.com^$script\r',
    spec: ['LIST-01'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
        modifiers: ['script'],
    },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.com^$script',
}, {
    id: 'net-whitespace-004',
    input: '\u2028\u3000||example.com^\u2029\u2003',
    spec: ['LIST-01'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
    },
    roundTrip: 'whitespace',
    roundTripOutput: '||example.com^',
}, {
    id: 'comment-whitespace-001',
    input: ' ! comment',
    spec: ['LIST-01'],
    facts: { kind: 'Comment', type: 'CommentRule', syntax: 'Common' },
    roundTrip: 'whitespace',
    roundTripOutput: '! comment',
}, {
    id: 'scriptlet-whitespace-001',
    input: 'example.com##+js(nowoif)\r',
    spec: ['LIST-01'],
    facts: {
        kind: 'Cosmetic',
        type: 'ScriptletInjectionRule',
        syntax: 'UblockOrigin',
        exception: false,
        domains: ['example.com'],
        args: ['nowoif'],
    },
    dialects: {
        adguard: { error: { code: 'DialectNotAccepted', at: '+js' }, known: KnownIssue.V6Architecture },
        abp: { error: { code: 'DialectNotAccepted', at: '+js' }, known: KnownIssue.V6Architecture },
        'adguard+abp': { error: { code: 'DialectNotAccepted', at: '+js' }, known: KnownIssue.V6Architecture },
    },
    roundTrip: 'whitespace',
    roundTripOutput: 'example.com##+js(nowoif)',
}] satisfies Case[];

export default defineCases('whitespace', cases);
