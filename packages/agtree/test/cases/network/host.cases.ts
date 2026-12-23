import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'net-hosts-001',
    input: '127.0.0.1 example.com example.org',
    spec: ['NET-08'],
    options: { hostRules: true },
    facts: {
        kind: 'Network',
        type: 'HostRule',
        syntax: 'Common',
    },
}, {
    id: 'net-hosts-002',
    input: 'example.org',
    spec: ['NET-08'],
    options: { hostRules: true },
    facts: {
        kind: 'Network',
        type: 'HostRule',
        syntax: 'Common',
    },
    roundTrip: 'normalized',
    roundTripOutput: '0.0.0.0 example.org',
}, {
    id: 'net-hosts-003',
    input: 'example.org^',
    spec: ['NET-08'],
    options: { hostRules: true },
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: 'example.org^',
    },
}, {
    id: 'net-hosts-004',
    input: '::1 localhost',
    spec: ['NET-08'],
    options: { hostRules: true },
    facts: {
        kind: 'Network',
        type: 'HostRule',
        syntax: 'Common',
    },
}, {
    id: 'net-hosts-005',
    input: '0.0.0.0 example.com # block this',
    spec: ['NET-08', 'CMT-06'],
    options: { hostRules: true },
    facts: {
        kind: 'Network',
        type: 'HostRule',
        syntax: 'Common',
    },
}, {
    id: 'net-hosts-006',
    input: '127.0.0.1',
    spec: ['NET-08'],
    options: { hostRules: true },
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '127.0.0.1',
    },
}] satisfies Case[];

export default defineCases('network/host', cases);
