import { describe, expect, it } from 'vitest';

import { type Case, defineCaseCatalog, defineCases } from '../../cases/_schema';
import docExamples from '../../fixtures/doc-examples.json';
import { DocExamplesReader } from '../../helpers/doc-examples';
import { KnownIssue } from '../../known-issues';

const validCase = {
    id: 'net-basic-001',
    input: '||example.com^',
    spec: ['NET-1'],
    facts: {
        kind: 'Network',
        type: 'NetworkRule',
        syntax: 'Common',
        pattern: '||example.com^',
    },
} satisfies Case;

const singletonGoldenKeys = new Set(['kind', 'type', 'syntax', 'pattern']);

describe('case schema', () => {
    it('applies the exact round-trip default', () => {
        const cases = defineCases('network/basic', [validCase]);

        expect(cases[0].roundTrip).toBe('exact');
    });

    it('requires exactly one of facts and error', () => {
        const withoutResult = {
            id: 'net-basic-001',
            input: '||example.com^',
            spec: ['NET-1'],
        };
        const withBoth = {
            ...validCase,
            error: { code: 'UnexpectedText', at: 'example' },
        };

        expect(() => defineCases('network/basic', [withoutResult as Case])).toThrow(/facts.*error|error.*facts/i);
        expect(() => defineCases('network/basic', [withBoth as unknown as Case])).toThrow(/facts.*error|error.*facts/i);
    });

    it('rejects duplicate ids and inputs in one group', () => {
        expect(() => defineCases('network/basic', [validCase, validCase])).toThrow(/duplicate id/i);
        expect(() => defineCases('network/basic', [
            validCase,
            { ...validCase, id: 'net-basic-002' },
        ])).toThrow(/duplicate input/i);
    });

    it('rejects duplicate ids and inputs across groups', () => {
        const other = {
            ...validCase,
            id: 'cos-basic-001',
        } satisfies Case;

        expect(() => defineCaseCatalog({
            'network/basic': [validCase],
            'cosmetic/basic': [other],
        })).toThrow(/duplicate input/i);
    });

    it('validates error substrings, location occurrences and known-issue names', () => {
        expect(() => defineCases('errors/basic', [{
            id: 'err-basic-001',
            input: '||example.com^$',
            spec: ['NET-1'],
            error: { code: 'UnexpectedText', at: 'missing' },
        }])).toThrow(/substring/i);
        expect(() => defineCases('network/basic', [{
            ...validCase,
            loc: { pattern: ['example.com', 0] },
        }])).toThrow(/occurrence/i);
        expect(() => defineCases('network/basic', [{
            ...validCase,
            known: 'not-a-known-issue',
        } as unknown as Case])).toThrow(/Known must be a name/);
    });

    it('rejects an unknown issue name in the documentation examples', () => {
        const [example] = docExamples.examples;

        expect(() => DocExamplesReader.read({
            ...docExamples,
            examples: [{ ...example, known: { parse: 'not-a-known-issue' } }],
        })).toThrow(/known/);
    });

    it('validates location substrings against the input', () => {
        expect(() => defineCases('network/basic', [{
            ...validCase,
            loc: { pattern: ['missing', 1] },
        }])).toThrow(/substring/i);
        expect(() => defineCases('network/basic', [{
            ...validCase,
            dialects: {
                adguard: { facts: validCase.facts, loc: { pattern: ['missing', 1] } },
            },
        }])).toThrow(/substring/i);
    });

    it('rejects parse options the current API cannot apply', () => {
        expect(() => defineCases('network/basic', [{
            ...validCase,
            options: { raws: true },
        } as unknown as Case])).toThrow(/raws/i);
    });

    it.each(['adguard', 'ubo+abp'] as const)('validates the %s error substring with its path', (dialect) => {
        const candidate = {
            ...validCase,
            dialects: {
                [dialect]: { error: { code: 'DialectNotAccepted', at: 'missing' } },
            },
        } as unknown as Case;
        let thrown: unknown;
        try {
            defineCases('network/basic', [candidate]);
        } catch (error: unknown) {
            thrown = error;
        }

        expect(thrown).toMatchObject({
            issues: expect.arrayContaining([
                expect.objectContaining({
                    path: [0, 'dialects', dialect, 'error', 'at'],
                    message: 'Error at must be a substring of input',
                }),
            ]),
        });
    });

    describe.each([
        { mode: 'whitespace', output: `${validCase.input} `, unfit: `${validCase.input}$script` },
        { mode: 'normalized', output: `${validCase.input}$script`, unfit: `${validCase.input} ` },
    ] as const)('$mode round trip', ({ mode, output, unfit }) => {
        it.each([
            ['base', (roundTripOutput?: string) => ({ roundTrip: mode, roundTripOutput })],
            ['dialect', (roundTripOutput?: string) => ({
                dialects: { adguard: { facts: validCase.facts, roundTrip: mode, roundTripOutput } },
            })],
        ])('requires a fitting output for the %s expectation', (_level, fields) => {
            const define = (roundTripOutput?: string) => () => defineCases('network/basic', [{
                ...validCase,
                ...fields(roundTripOutput),
            }]);

            expect(define(output)()).toHaveLength(1);
            expect(define()).toThrow(/require an exact roundTripOutput/);
            expect(define(unfit)).toThrow(
                mode === 'whitespace' ? /cannot change other characters/ : /changes more than whitespace/,
            );
        });
    });

    it.each(['exact', 'none'] as const)('rejects base roundTripOutput for %s round trips', (roundTrip) => {
        expect(() => defineCases('network/basic', [{
            ...validCase,
            roundTrip,
            roundTripOutput: validCase.input,
        }])).toThrow(/roundTripOutput/);
    });

    it.each(['exact', 'none'] as const)('rejects dialect roundTripOutput for %s round trips', (roundTrip) => {
        expect(() => defineCases('network/basic', [{
            ...validCase,
            dialects: {
                adguard: {
                    facts: validCase.facts,
                    roundTrip,
                    roundTripOutput: validCase.input,
                },
            },
        }])).toThrow(/roundTripOutput/);
    });

    it.each(['exact', 'none'] as const)('rejects inherited output when a dialect selects %s', (roundTrip) => {
        expect(() => defineCases('network/basic', [{
            ...validCase,
            roundTrip: 'whitespace',
            roundTripOutput: validCase.input,
            dialects: {
                adguard: {
                    facts: validCase.facts,
                    roundTrip,
                },
            },
        }])).toThrow(/roundTripOutput/);
    });

    it('allows an empty spec only for a regression case', () => {
        expect(() => defineCases('network/basic', [{
            ...validCase,
            spec: [],
        }])).toThrow(/regression/i);
        expect(defineCases('network/basic', [{
            ...validCase,
            spec: [],
            refs: [KnownIssue.LibraryDefect],
        }])).toHaveLength(1);
    });

    it('checks spec references when a matrix is supplied', () => {
        expect(() => defineCaseCatalog(
            { 'network/basic': [validCase] },
            { specIds: new Set(['NET-2']), goldenFactKeys: singletonGoldenKeys },
        )).toThrow(/unknown spec/i);
        expect(() => defineCaseCatalog(
            { 'network/basic': [validCase] },
            { specIds: new Set(['NET-1']), goldenFactKeys: singletonGoldenKeys },
        )).not.toThrow();
    });

    it('counts dialect-only fact keys once per case', () => {
        const baseFacts = {
            kind: 'Network',
            type: 'NetworkRule',
            syntax: 'Common',
        } as const;
        const first = {
            ...validCase,
            facts: baseFacts,
            dialects: {
                adguard: {
                    facts: { ...baseFacts, pattern: validCase.input },
                },
            },
        } satisfies Case;
        const second = {
            ...first,
            id: 'net-basic-002',
            input: '@@||example.org^',
        } satisfies Case;
        const goldenFactKeys = new Set(['kind', 'type', 'syntax']);

        expect(() => defineCaseCatalog(
            { 'network/basic': [first] },
            { goldenFactKeys },
        )).toThrow(/fact key.*pattern/i);
        expect(() => defineCaseCatalog(
            { 'network/basic': [first, second] },
            { goldenFactKeys },
        )).not.toThrow();
    });

    it('does not count a repeated base and dialect key as two cases', () => {
        const candidate = {
            ...validCase,
            dialects: {
                adguard: { facts: validCase.facts },
            },
        } satisfies Case;

        expect(() => defineCaseCatalog(
            { 'network/basic': [candidate] },
            { goldenFactKeys: new Set(['kind', 'type', 'syntax']) },
        )).toThrow(/fact key.*pattern/i);
    });

    it('requires two uses of a new fact key or a golden registration', () => {
        const withBody = {
            ...validCase,
            facts: { ...validCase.facts, body: 'example' },
        } satisfies Case;

        expect(() => defineCaseCatalog(
            { 'network/basic': [withBody] },
            { goldenFactKeys: singletonGoldenKeys },
        )).toThrow(/fact key.*body/i);
        expect(() => defineCaseCatalog(
            { 'network/basic': [withBody] },
            { goldenFactKeys: new Set([...singletonGoldenKeys, 'body']) },
        )).not.toThrow();
    });
});
