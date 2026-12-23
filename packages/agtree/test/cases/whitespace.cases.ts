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
}] satisfies Case[];

export default defineCases('whitespace', cases);
