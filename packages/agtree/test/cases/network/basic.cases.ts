import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'net-basic-001',
    input: '||example.com^$script,third-party',
    spec: ['NET-1'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
        modifiers: ['script', 'third-party'],
    },
    loc: { pattern: ['||example.com^', 1] },
}, {
    id: 'net-exception-001',
    input: '@@||example.org^$~third-party,domain=example.com|~example.org',
    spec: ['NET-2'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: true,
        pattern: '||example.org^',
        modifiers: ['~third-party', 'domain=example.com|~example.org'],
    },
}, {
    id: 'net-host-001',
    input: '127.0.0.1 example.com',
    spec: ['NET-HOST'],
    options: { hostRules: true },
    facts: {
        kind: 'Network',
        type: 'HostRule',
        syntax: 'Common',
    },
}] satisfies Case[];

export default defineCases('network/basic', cases);
