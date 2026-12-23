import { describe, expect, it } from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import {
    CanonicalClass,
    type CanonicalDomain,
    CanonicalField,
    type CanonicalModifier,
    type CanonicalRecord,
    CanonicalRecords,
    CanonicalSentinel,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import { DifferenceClusterer, type DifferenceObservation } from '../../scripts/differential/cluster';
import { compare } from '../../scripts/differential/compare';
import { ExplainerName, ReferenceKind } from '../../scripts/differential/explainers';
import { DifferenceSignature } from '../../scripts/differential/signature';

const networkRecord = (overrides: Partial<CanonicalRecord> = {}): CanonicalRecord => ({
    ...CanonicalRecords.blank(),
    cls: CanonicalClass.Network,
    subtype: CanonicalSubtype.Network,
    accepted: true,
    exception: false,
    [CanonicalField.NetPattern]: '||example.com^',
    [CanonicalField.NetIsRegex]: false,
    ...overrides,
});

const observation = (
    left: CanonicalRecord,
    right: CanonicalRecord,
    input = '||example.com^',
): DifferenceObservation => ({
    input,
    reference: ReferenceKind.Ubo,
    adapter: 'ast',
    leftRecord: left,
    rightRecord: right,
    comparison: compare(left, right),
    provenance: { file: 'filters/test.txt', line: 1, text: input },
    corpusRevision: 'test@1',
});

describe('difference signatures', () => {
    it('rejects unknown aspect names in signatures and observations', () => {
        expect(() => DifferenceSignature.forAspect(
            'verdict-typo' as AdapterAspect,
            'accepted',
            'rejected',
        )).toThrow(/aspect/i);
        expect(() => DifferenceClusterer.analyze({
            ...observation(networkRecord(), networkRecord()),
            aspect: 'verdict-typo' as AdapterAspect,
            aspectField: 'released.verdict',
            aspectComparison: { left: 'accepted', right: 'rejected', equal: false },
        })).toThrow(/aspect/i);
    });

    it('collapses character-LCS hunks to alphanumeric shapes', () => {
        expect(DifferenceSignature.diff('abc123', 'xyz789')).toBe('-a+a');
        expect(DifferenceSignature.diff('domain=example.com', 'domain=example.org')).toBe('-a+ -a+a');
    });

    it('keeps insertion and deletion directions distinct', () => {
        expect(DifferenceSignature.diff('abc', 'abcXYZ')).toBe('-+a');
        expect(DifferenceSignature.diff('abcXYZ', 'abc')).toBe('-a+');
    });

    it('names the error when only one side produces a conversion', () => {
        const signature = (rule: string): string => DifferenceSignature.forAspect(
            AdapterAspect.Conversion,
            { status: 'error', formCount: 0, error: `Cannot convert: '${rule}'` },
            { status: 'converted', formCount: 1, forms: [rule] },
        );

        expect(signature('example.com##.advert')).toBe(signature("example.org##+js(name, 'value')"));
        expect(signature('example.com##.advert')).toBe("status error->converted forms 0->1 error=Cannot convert: '…'");
    });

    it('normalizes quoted values of diagnostics and keeps numeric error codes', () => {
        const signature = (error?: string): string => DifferenceSignature.forField(
            CanonicalField.Accepted,
            networkRecord({ accepted: false, error }),
            networkRecord(),
        );

        expect(signature("Invalid value: 'a'")).toBe(signature("Invalid value: 'b 'nested' c'"));
        expect(signature("Invalid value: 'a'")).not.toBe(signature("Unknown modifier: 'a'"));
        expect(signature('13')).toBe('reference-rejects(err=13)');
        expect(signature()).toBe('reference-rejects(err=0)');
    });

    it('keeps the direction of a modifier negation', () => {
        const plain = networkRecord({ [CanonicalField.NetModifiers]: [['third-party', false, null]] });
        const negated = networkRecord({ [CanonicalField.NetModifiers]: [['third-party', true, null]] });

        expect(DifferenceSignature.forField(CanonicalField.NetModifiers, plain, negated))
            .toBe('negation third-party->~third-party');
        expect(DifferenceSignature.forField(CanonicalField.NetModifiers, negated, plain))
            .toBe('negation ~third-party->third-party');
    });

    it.each<[string, CanonicalModifier[], CanonicalModifier[], string]>([
        [
            'one negation',
            [['third-party', true, null], ['image', false, null]],
            [['third-party', false, null], ['image', false, null]],
            'negation ~third-party->third-party',
        ],
        [
            'two negations',
            [['third-party', true, null], ['image', false, null]],
            [['third-party', false, null], ['image', true, null]],
            'negation ~third-party->third-party, negation image->~image',
        ],
        [
            'one modifier with another negation and value',
            [['domain', false, 'example.com']],
            [['domain', true, 'example.com|']],
            'negation domain->~domain, value domain -+|',
        ],
        [
            'one modifier with another name and value',
            [['from', false, 'example.com']],
            [['to', false, 'example.com|']],
            'name from->to, value from -+|',
        ],
        [
            'an additional modifier before a changed one',
            [['image', false, null]],
            [['script', false, null], ['image', true, null]],
            'candidate-only script, negation image->~image',
        ],
        [
            'an additional modifier with a value',
            [['image', false, null], ['domain', true, 'example.com']],
            [['image', false, null]],
            'reference-only ~domain=a.a',
        ],
        [
            'another order',
            [['image', false, null], ['script', false, null]],
            [['script', false, null], ['image', false, null]],
            'reference-only image, candidate-only image',
        ],
    ])('covers every differing modifier: %s', (_name, reference, candidate, signature) => {
        expect(DifferenceSignature.forField(
            CanonicalField.NetModifiers,
            networkRecord({ [CanonicalField.NetModifiers]: reference }),
            networkRecord({ [CanonicalField.NetModifiers]: candidate }),
        )).toBe(signature);
    });

    it('names every differing content type', () => {
        const signature = (reference: string[], candidate: string[]): string => DifferenceSignature.forField(
            CanonicalField.NetTypes,
            networkRecord({ [CanonicalField.NetTypes]: reference }),
            networkRecord({ [CanonicalField.NetTypes]: candidate }),
        );

        expect(signature(['image'], ['image', 'popup'])).toBe('candidate-only popup');
        expect(signature(['image'], ['script', 'popup'])).toBe('name image->script, candidate-only popup');
    });

    it('keeps the direction of a domain negation', () => {
        const cosmetic = (...domains: CanonicalDomain[]): CanonicalRecord => (
            networkRecord({ [CanonicalField.CosDomains]: domains })
        );
        const network = (...domains: CanonicalDomain[]): CanonicalRecord => (
            networkRecord({ [CanonicalField.NetDomainLists]: [['domain', domains]] })
        );
        for (const [field, record] of [
            [CanonicalField.CosDomains, cosmetic],
            [CanonicalField.NetDomainLists, network],
        ] as const) {
            const plain = record(['example.com', false]);
            const negated = record(['example.com', true]);

            expect(DifferenceSignature.forField(field, plain, negated)).toBe('-+~');
            expect(DifferenceSignature.forField(field, negated, plain)).toBe('-~+');
        }
    });

    it('covers the changed items of lists with different lengths', () => {
        const signature = (...domains: CanonicalDomain[]): string => DifferenceSignature.forField(
            CanonicalField.CosDomains,
            networkRecord({ [CanonicalField.CosDomains]: [['example.com', false], ['example.org', false]] }),
            networkRecord({ [CanonicalField.CosDomains]: domains }),
        );

        expect(signature(['example.org', false])).toBe('length 2->1 -a.a+');
        expect(signature(['example.com', true])).toBe('length 2->1 -+~ -a.a+');
    });

    it('bounds work on long values after trimming common edges', () => {
        const left = `prefix-${'a'.repeat(3000)}-suffix`;
        const right = `prefix-${'b'.repeat(3000)}-suffix`;

        expect(DifferenceSignature.diff(left, right)).toBe('-a+a');
    });
});

describe('difference clustering', () => {
    it('names the cluster after the first differing field and signs every differing field', () => {
        const left = networkRecord();
        const right = networkRecord({
            [CanonicalField.NetPattern]: '||example.org^',
            [CanonicalField.NetIsRegex]: true,
        });

        const analyzed = DifferenceClusterer.analyze(observation(left, right));

        expect(analyzed).toMatchObject({
            field: CanonicalField.NetPattern,
            family: 'network/network',
            differingFields: [CanonicalField.NetPattern, CanonicalField.NetIsRegex],
        });
        expect(analyzed?.key).toBe('net.pattern :: network/network :: -a+ -a+a; net.isRegex: false->true');
    });

    it('separates a line with an additional differing field from the registered shape', () => {
        const pattern = { [CanonicalField.NetPattern]: '||example.org^' };
        const { clusters } = DifferenceClusterer.cluster([
            observation(networkRecord(), networkRecord(pattern)),
            observation(networkRecord(), networkRecord({ ...pattern, exception: true })),
        ]);

        expect(clusters).toHaveLength(2);
    });

    it('separates an additional differing modifier from the registered shape', () => {
        const modifiers = (thirdParty: boolean, image: boolean): CanonicalRecord => networkRecord({
            [CanonicalField.NetModifiers]: [['third-party', thirdParty, null], ['image', image, null]],
        });
        const { clusters } = DifferenceClusterer.cluster([
            observation(modifiers(true, false), modifiers(false, false)),
            observation(modifiers(true, false), modifiers(false, true)),
        ]);

        expect(clusters).toHaveLength(2);
    });

    it('groups equal shapes deterministically and keeps the first examples', () => {
        const first = observation(
            networkRecord({ [CanonicalField.NetPattern]: '||example.net^' }),
            networkRecord({ [CanonicalField.NetPattern]: '||example.org^' }),
            '||example.net^',
        );
        const second = observation(
            networkRecord({ [CanonicalField.NetPattern]: '||ad.example.net^' }),
            networkRecord({ [CanonicalField.NetPattern]: '||ad.example.org^' }),
            '||ad.example.net^',
        );
        second.provenance.line = 2;

        const result = DifferenceClusterer.cluster([second, first, first]);

        expect(result.differences).toHaveLength(3);
        expect(result.clusters).toHaveLength(1);
        expect(result.clusters[0].count).toBe(3);
        expect(result.clusters[0].examples.map((example) => example.input)).toEqual([
            '||ad.example.net^',
            '||example.net^',
            '||example.net^',
        ]);
        expect(DifferenceClusterer.cluster([first, second, first]).clusters[0].key)
            .toBe(result.clusters[0].key);
    });

    it('runs explainers before assigning the cluster', () => {
        const left = networkRecord({
            cls: CanonicalClass.Cosmetic,
            subtype: CanonicalSubtype.Elemhide,
        });
        const right = networkRecord({
            cls: CanonicalClass.Cosmetic,
            subtype: CanonicalSubtype.Css,
        });
        const analyzed = DifferenceClusterer.analyze(observation(
            left,
            right,
            'example.com##.advert:remove()',
        ));

        expect(analyzed?.explanation?.name).toBe(ExplainerName.UboStyleActionModel);
        expect(analyzed?.key).toBe('subtype :: cosmetic/elemhide :: elemhide->css');
    });

    it('does not turn not-exposed fields into discrepancies or matches', () => {
        const left = networkRecord({ [CanonicalField.NetAnchors]: CanonicalSentinel.NotExposed });
        const right = networkRecord({ [CanonicalField.NetAnchors]: CanonicalSentinel.NotExposed });

        expect(DifferenceClusterer.analyze(observation(left, right))).toBeNull();
        expect(left[CanonicalField.NetAnchors]).toBe(CanonicalSentinel.NotExposed);
    });
});
