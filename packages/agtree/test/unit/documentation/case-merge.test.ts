import { describe, expect, it } from 'vitest';

import { assertCoveredBySeed, mergeEdgeCase } from '../../../scripts/syntax-case-merge';
import type { Case } from '../../cases/_schema';

const INPUT = '||example.com^$script';
const FACTS = { kind: 'Network', type: 'NetworkRule', syntax: 'Common' } as const;

const testCase = (id: string, fields: Partial<Case> = {}): Case => ({
    id,
    input: INPUT,
    spec: ['NET-01'],
    facts: FACTS,
    ...fields,
} as Case);

describe('cases with the same input', () => {
    it('adds every expectation of an edge case to the generated case', () => {
        const generated = testCase('doc-matrix-001');
        const dialects = { ubo: { facts: FACTS } };
        mergeEdgeCase(generated, testCase('doc-network-001', {
            spec: ['NET-02'],
            facts: { ...FACTS, pattern: '||example.com^' },
            loc: { pattern: ['||example.com^', 1] },
            dialects,
        }));

        expect(generated).toEqual(testCase('doc-matrix-001', {
            spec: ['NET-01', 'NET-02'],
            facts: { ...FACTS, pattern: '||example.com^' },
            loc: { pattern: ['||example.com^', 1] },
            dialects,
        }));
    });

    it.each<[string, Partial<Case>, Partial<Case>]>([
        ['facts', { facts: { ...FACTS, pattern: 'a' } }, { facts: { ...FACTS, pattern: 'b' } }],
        ['validity', { facts: undefined, error: { code: 'AdblockSyntaxError', at: '$' } }, {}],
        ['an explicit round trip', { roundTrip: 'none' }, {}],
        ['the default round trip', {}, { roundTrip: 'none' }],
        ['dialects', { dialects: { ubo: { facts: FACTS } } }, {
            dialects: { ubo: { error: { code: 'DialectNotAccepted', at: '$' } } },
        }],
    ])('rejects contradicting %s', (_name, edge, existing) => {
        expect(() => mergeEdgeCase(testCase('doc-matrix-001', existing), testCase('doc-network-001', edge))).toThrow();
        expect(() => assertCoveredBySeed(testCase('doc-network-001', edge), testCase('net-basic-001', existing)))
            .toThrow();
    });

    it('names the expectations that a hand-written case does not have', () => {
        const edge = testCase('doc-network-001', { dialects: { ubo: { facts: FACTS } } });

        expect(() => assertCoveredBySeed(edge, testCase('net-basic-001')))
            .toThrow('doc-network-001: add dialects.ubo to net-basic-001');
        expect(() => assertCoveredBySeed(testCase('doc-network-002'), testCase('net-basic-001'))).not.toThrow();
    });
});
