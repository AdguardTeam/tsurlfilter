import { describe, expect, it } from 'vitest';

import {
    CanonicalClass,
    CanonicalField,
    type CanonicalRecord,
    CanonicalRecords,
    canonicalRecordSchema,
    CanonicalSentinel,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import { compare, ComparisonState } from '../../scripts/differential/compare';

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

describe('canonical record schema', () => {
    it('accepts all specified fields and rejects malformed modifiers', () => {
        const record = networkRecord({
            [CanonicalField.NetModifiers]: [['domain', false, 'example.com|~example.org']],
            [CanonicalField.NetDomainLists]: [
                ['domain', [['example.com', false], ['example.org', true]]],
            ],
        });

        expect(canonicalRecordSchema.parse(record)).toEqual(record);
        const malformed = {
            ...networkRecord(),
            [CanonicalField.NetModifiers]: [['domain', 'no', null]],
        } as unknown as CanonicalRecord;
        expect(canonicalRecordSchema.safeParse(malformed).success).toBe(false);
    });
});

describe('domain lists as sets', () => {
    const withDomains = (domains: [string, boolean][]): CanonicalRecord => CanonicalRecords.withDomainSets(
        networkRecord({
            [CanonicalField.CosDomains]: domains,
            [CanonicalField.NetDomainLists]: [['domain', domains]],
        }),
    );

    it('ignores the order and repeated domains, but not negation', () => {
        const record = withDomains([['b.example.com', false], ['a.example.com', true], ['b.example.com', false]]);

        expect(record).toEqual(withDomains([['a.example.com', true], ['b.example.com', false]]));
        expect(record).not.toEqual(withDomains([['a.example.com', false], ['b.example.com', false]]));
        expect(withDomains([['a.example.com', false], ['a.example.com', true]])[CanonicalField.CosDomains])
            .toHaveLength(2);
    });

    it('keeps records without domain lists', () => {
        const record = CanonicalRecords.blank();

        expect(CanonicalRecords.withDomainSets(record)).toEqual(record);
    });
});

describe('compare', () => {
    it('keeps modifier order, spelling, negation, and raw values significant', () => {
        const modifiers: CanonicalRecord[CanonicalField.NetModifiers] = [
            ['third-party', true, null],
            ['DOMAIN', false, 'example.com|~example.org'],
        ];
        const left = networkRecord({ [CanonicalField.NetModifiers]: modifiers });

        expect(compare(left, networkRecord({
            [CanonicalField.NetModifiers]: modifiers,
        }))[CanonicalField.NetModifiers]).toBe(ComparisonState.Match);
        expect(compare(left, networkRecord({
            [CanonicalField.NetModifiers]: [...modifiers].reverse(),
        }))[CanonicalField.NetModifiers]).toBe(ComparisonState.Differ);
        expect(compare(left, networkRecord({
            [CanonicalField.NetModifiers]: [
                ['third-party', false, null],
                ['domain', false, 'example.com|example.org'],
            ],
        }))[CanonicalField.NetModifiers]).toBe(ComparisonState.Differ);
    });

    it('keeps domain order, raw spelling, and negation significant', () => {
        const left = networkRecord({
            [CanonicalField.NetDomainLists]: [
                ['domain', [['Example.COM', false], ['example.org', true]]],
            ],
        });

        expect(compare(left, networkRecord({
            [CanonicalField.NetDomainLists]: [
                ['domain', [['example.org', true], ['Example.COM', false]]],
            ],
        }))[CanonicalField.NetDomainLists]).toBe(ComparisonState.Differ);
        expect(compare(left, networkRecord({
            [CanonicalField.NetDomainLists]: [
                ['domain', [['example.com', false], ['example.org', true]]],
            ],
        }))[CanonicalField.NetDomainLists]).toBe(ComparisonState.Differ);
    });

    it('keeps escapes and quotes significant but equates only null scriptlet slots with empty strings', () => {
        const left = networkRecord({
            [CanonicalField.ScrArgsRaw]: ['foo', 'a\\,b', '"c,d"'],
            [CanonicalField.ScrArgs]: ['foo', null, 'a\\,b'],
            [CanonicalField.ScrQuotes]: ['', '', '"'],
        });
        const equivalent = networkRecord({
            [CanonicalField.ScrArgsRaw]: ['foo', 'a\\,b', '"c,d"'],
            [CanonicalField.ScrArgs]: ['foo', '', 'a\\,b'],
            [CanonicalField.ScrQuotes]: ['', '', '"'],
        });
        const unescaped = networkRecord({
            [CanonicalField.ScrArgs]: ['foo', '', 'a,b'],
        });

        expect(compare(left, equivalent)[CanonicalField.ScrArgs]).toBe(ComparisonState.Match);
        expect(compare(left, equivalent)[CanonicalField.ScrArgsRaw]).toBe(ComparisonState.Match);
        expect(compare(left, unescaped)[CanonicalField.ScrArgs]).toBe(ComparisonState.Differ);
        expect(compare(left, networkRecord({
            [CanonicalField.ScrQuotes]: ['', '', "'"],
        }))[CanonicalField.ScrQuotes]).toBe(ComparisonState.Differ);
    });

    it('never counts not-exposed as a match', () => {
        const left = networkRecord({ [CanonicalField.NetAnchors]: CanonicalSentinel.NotExposed });
        const right = networkRecord({ [CanonicalField.NetAnchors]: CanonicalSentinel.NotExposed });

        expect(compare(left, right)[CanonicalField.NetAnchors]).toBe(ComparisonState.NotExposed);
        expect(compare(left, networkRecord())[CanonicalField.NetAnchors]).toBe(ComparisonState.NotExposed);
    });

    it('distinguishes not-applicable from a missing value', () => {
        const left = networkRecord();

        expect(compare(left, networkRecord())[CanonicalField.CosBody]).toBe(ComparisonState.NotApplicable);
        expect(compare(left, networkRecord({
            [CanonicalField.CosBody]: '.advert',
        }))[CanonicalField.CosBody]).toBe(ComparisonState.Differ);
    });

    it('makes every field after a differing class non-comparable', () => {
        const result = compare(networkRecord(), networkRecord({ cls: CanonicalClass.Cosmetic }));

        expect(result.cls).toBe(ComparisonState.Differ);
        expect(result.subtype).toBe(ComparisonState.NonComparable);
        expect(result.accepted).toBe(ComparisonState.NonComparable);
        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.NonComparable);
    });

    it('makes every value field after a differing subtype non-comparable', () => {
        const result = compare(networkRecord(), networkRecord({ subtype: CanonicalSubtype.Host }));

        expect(result.cls).toBe(ComparisonState.Match);
        expect(result.subtype).toBe(ComparisonState.Differ);
        expect(result.accepted).toBe(ComparisonState.Match);
        expect(result.exception).toBe(ComparisonState.NonComparable);
        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.NonComparable);
    });

    it('marks value fields invalid when either side rejects', () => {
        const result = compare(networkRecord(), networkRecord({ accepted: false }));

        expect(result.accepted).toBe(ComparisonState.Differ);
        expect(result.exception).toBe(ComparisonState.InvalidForDialect);
        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.InvalidForDialect);
    });

    it('compares only acceptance when rejection has no classification', () => {
        const rejected = networkRecord({
            cls: CanonicalSentinel.NotExposed,
            accepted: false,
        });
        const result = compare(networkRecord({ accepted: false }), rejected);

        expect(result.cls).toBe(ComparisonState.NotExposed);
        expect(result.subtype).toBe(ComparisonState.NonComparable);
        expect(result.accepted).toBe(ComparisonState.Match);
        expect(result.exception).toBe(ComparisonState.InvalidForDialect);
        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.InvalidForDialect);
    });

    it('reports unsupported values without hiding class and verdict differences', () => {
        const result = compare(networkRecord(), networkRecord({ unsupported: true }));

        expect(result.cls).toBe(ComparisonState.Match);
        expect(result.accepted).toBe(ComparisonState.Match);
        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.Unsupported);
        expect(result[CanonicalField.CosBody]).toBe(ComparisonState.NotApplicable);
    });

    it('reports not-exposed acceptance for a disabled adapter', () => {
        const cursor = CanonicalRecords.notExposed();
        const result = compare(networkRecord(), cursor);

        expect(result.accepted).toBe(ComparisonState.NotExposed);
        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.NotExposed);
    });

    it('keeps subtype non-comparable precedence when rejection and sentinels combine', () => {
        const result = compare(networkRecord(), networkRecord({
            subtype: CanonicalSubtype.Host,
            accepted: false,
            [CanonicalField.NetPattern]: CanonicalSentinel.NotExposed,
        }));

        expect(result.subtype).toBe(ComparisonState.Differ);
        expect(result.accepted).toBe(ComparisonState.Differ);
        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.NonComparable);
        expect(result[CanonicalField.CosBody]).toBe(ComparisonState.NonComparable);
    });

    it('keeps not-applicable and not-exposed distinct when a side rejects', () => {
        const result = compare(networkRecord(), networkRecord({
            accepted: false,
            [CanonicalField.NetPattern]: CanonicalSentinel.NotExposed,
        }));

        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.InvalidForDialect);
        expect(result[CanonicalField.CosBody]).toBe(ComparisonState.NotApplicable);
    });

    it('uses rejection before unsupported for values but not for applicable sentinels', () => {
        const result = compare(networkRecord(), networkRecord({
            accepted: false,
            unsupported: true,
        }));

        expect(result[CanonicalField.NetPattern]).toBe(ComparisonState.InvalidForDialect);
        expect(result[CanonicalField.CosBody]).toBe(ComparisonState.NotApplicable);
    });
});
