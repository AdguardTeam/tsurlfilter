import { KnownIssue } from '../../known-issues';
import { type Case, defineCases } from '../_schema';

const cases = [{
    id: 'net-basic-001',
    input: '||example.com^$script,third-party',
    spec: ['NET-01'],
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
    spec: ['NET-06', 'MODG-02'],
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
    spec: ['NET-08'],
    options: { hostRules: true },
    facts: {
        kind: 'Network',
        type: 'HostRule',
        syntax: 'Common',
    },
}, {
    id: 'net-regex-value-001',
    input: '||example.com^$removeparam=/x,y,z/',
    spec: [],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
        modifiers: ['removeparam=/x,y,z/'],
    },
    loc: { 'modifiers[0]': ['removeparam=/x,y,z/', 1] } as Case['loc'],
    known: KnownIssue.LibraryDefect,
    origin: 'fuzz:seed=1,case=0',
}] satisfies Case[];

export default defineCases('network/basic', cases);
