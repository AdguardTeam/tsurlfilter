import { describe, expect, it } from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import {
    CanonicalClass,
    CanonicalField,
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
