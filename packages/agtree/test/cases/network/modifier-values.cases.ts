import { type Case, defineCases } from '../_schema';

const cases = [{
    // The value of `$replace` is not a regular expression, but it stays one
    // value instead of becoming a separate `important` modifier.
    id: 'net-modvalue-001',
    input: '||example.com^$replace=important',
    spec: ['MODG-01'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^',
        modifiers: ['replace=important'],
    },
}, {
    // The slash after the name makes `$script/` a part of the pattern.
    id: 'net-modvalue-002',
    input: '||example.com^$script/',
    spec: ['NET-13'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        exception: false,
        pattern: '||example.com^$script/',
    },
}] satisfies Case[];

export default defineCases('network/modifier-values', cases);
