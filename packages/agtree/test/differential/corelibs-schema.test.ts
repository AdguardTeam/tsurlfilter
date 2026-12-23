import { describe, expect, it } from 'vitest';

import {
    CanonicalClass,
    CanonicalField,
    type CanonicalRecord,
    CanonicalSentinel,
    CanonicalStyleAction,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import { DifferenceClusterer } from '../../scripts/differential/cluster';
import { compare } from '../../scripts/differential/compare';
import { ReferenceKind } from '../../scripts/differential/explainers';
import { type CoreLibsCanonicalRecord, coreLibsCanonicalRecordSchema } from '../../scripts/shared/corelibs-schema';

const fullRecord = (): CoreLibsCanonicalRecord => ({
    cls: CanonicalClass.Network,
    subtype: CanonicalSubtype.Network,
    accepted: true,
    exception: false,
    [CanonicalField.NetPattern]: '||example.com^',
    [CanonicalField.NetIsRegex]: false,
    [CanonicalField.NetAnchors]: { leftHostname: true, left: true, right: true },
    [CanonicalField.NetModifiers]: [['third-party', false, null]],
    [CanonicalField.NetTypes]: ['script'],
    [CanonicalField.NetDomainLists]: [['domain', [['example.org', false]]]],
    [CanonicalField.CosDomains]: [['example.org', false]],
    [CanonicalField.CosSeparator]: '##',
    [CanonicalField.CosBody]: '.advert',
    [CanonicalField.CosStyle]: ['.advert', CanonicalStyleAction.Style, 'display: none'],
    [CanonicalField.ScrName]: 'abort-on-property-read',
    [CanonicalField.ScrArgsRaw]: ['"abort-on-property-read"', '"advert"'],
    [CanonicalField.ScrArgs]: ['abort-on-property-read', 'advert'],
    [CanonicalField.ScrQuotes]: ['"', '"'],
    [CanonicalField.HtmlBody]: 'script',
    [CanonicalField.RhHeader]: 'X-Test',
    [CanonicalField.PreDirective]: 'if',
    [CanonicalField.PreValue]: 'adguard',
    unsupported: false,
});

describe('CoreLibs public canonical schema', () => {
    it('declares every canonical comparison field', () => {
        const parsed = coreLibsCanonicalRecordSchema.parse(fullRecord());
        const keys = new Set(Object.keys(coreLibsCanonicalRecordSchema.shape));

        for (const field of Object.values(CanonicalField)) {
            expect(keys.has(field)).toBe(true);
            expect(parsed).toHaveProperty(field);
        }
    });

    it('sets omitted fields to not-exposed, so the record can be compared', () => {
        const parsed = coreLibsCanonicalRecordSchema.parse({
            cls: CanonicalClass.Network,
            subtype: CanonicalSubtype.Network,
            accepted: true,
            exception: false,
        });
        for (const field of Object.values(CanonicalField).slice(4)) {
            expect(parsed[field]).toBe(CanonicalSentinel.NotExposed);
        }

        const leftRecord: CanonicalRecord = { ...parsed, unsupported: false };
        const rightRecord: CanonicalRecord = { ...fullRecord(), unsupported: false, exception: true };
        const analyzed = DifferenceClusterer.analyze({
            input: '||example.com^',
            reference: ReferenceKind.CoreLibs,
            adapter: 'ast',
            leftRecord,
            rightRecord,
            comparison: compare(leftRecord, rightRecord),
            provenance: { file: 'filters/test.txt', line: 1, text: '||example.com^' },
            corpusRevision: 'test@1',
        });

        expect(analyzed?.differingFields).toEqual([CanonicalField.Exception]);
    });

    it('rejects an unknown style action', () => {
        const record = { ...fullRecord(), [CanonicalField.CosStyle]: ['.advert', 'unknown', ''] };

        expect(coreLibsCanonicalRecordSchema.safeParse(record).success).toBe(false);
    });

    it('accepts every optional canonical sentinel', () => {
        const record = fullRecord();
        for (const field of Object.values(CanonicalField).slice(4)) {
            Object.assign(record, { [field]: CanonicalSentinel.NotExposed });
        }

        expect(coreLibsCanonicalRecordSchema.parse(record)[CanonicalField.NetPattern])
            .toBe(CanonicalSentinel.NotExposed);
    });

    it.each([
        ['cls', CanonicalSentinel.NotExposed],
        ['accepted', CanonicalSentinel.NotExposed],
        ['cls', CanonicalSentinel.NotApplicable],
        ['accepted', CanonicalSentinel.NotApplicable],
    ])('rejects sentinel %s value from the required contract', (field, value) => {
        const record = { ...fullRecord(), [field]: value };

        expect(coreLibsCanonicalRecordSchema.safeParse(record).success).toBe(false);
    });

    it.each(Object.values(CanonicalSentinel))('accepts the sentinel %j for subtype and exception', (value) => {
        const record = { ...fullRecord(), subtype: value, exception: value };

        expect(coreLibsCanonicalRecordSchema.parse(record)).toMatchObject({ subtype: value, exception: value });
    });

    it('rejects a record whose required fields are all sentinels', () => {
        const record = {
            cls: CanonicalSentinel.NotExposed,
            subtype: CanonicalSentinel.NotExposed,
            accepted: CanonicalSentinel.NotExposed,
            exception: CanonicalSentinel.NotExposed,
        };

        expect(coreLibsCanonicalRecordSchema.safeParse(record).success).toBe(false);
    });

    it.each([
        ['cls', 'network-plus'],
        ['subtype', 'network-plus'],
        ['accepted', 'yes'],
        ['exception', 'no'],
        [CanonicalField.NetPattern, true],
        [CanonicalField.NetModifiers, [['third-party', 'no', null]]],
        [CanonicalField.ScrArgs, [['name', 1]]],
    ])('rejects an unknown adapter value for %s', (field, value) => {
        const record = { ...fullRecord(), [field]: value };

        expect(coreLibsCanonicalRecordSchema.safeParse(record).success).toBe(false);
    });

    it('keeps declared adapter metadata and timings', () => {
        const parsed = coreLibsCanonicalRecordSchema.parse({
            ...fullRecord(),
            timing: true,
            sampleMs: '200',
            timings: [],
        });

        expect(parsed).toMatchObject({ timing: true, sampleMs: '200', timings: [] });
    });

    it.each([
        ['net.anchor', '||example.com^'],
        ['unknown', true],
    ])('rejects undeclared adapter key %s', (key, value) => {
        const parsed = coreLibsCanonicalRecordSchema.safeParse({
            ...fullRecord(),
            [key]: value,
        });

        expect(parsed.success).toBe(false);
    });

    it('rejects extra keys inside net.anchors', () => {
        const parsed = coreLibsCanonicalRecordSchema.safeParse({
            ...fullRecord(),
            [CanonicalField.NetAnchors]: {
                leftHostname: true,
                left: true,
                right: true,
                extra: true,
            },
        });

        expect(parsed.success).toBe(false);
    });

    it.each([
        ['bogus timing entry', [{ bogus: true }]],
        ['timing sample below 200 ms', [{
            level: 'L0',
            workload: 'parser-only',
            sampleMs: 199,
            nsPerLine: 100,
            linesUsed: 1,
        }]],
        ['extra timing summary key', [{
            level: 'L0',
            workload: 'parser-only',
            sampleMs: 200,
            nsPerLine: 100,
            linesUsed: 1,
            extra: true,
        }]],
    ])('rejects %s in timings', (_label, timings) => {
        const parsed = coreLibsCanonicalRecordSchema.safeParse({
            ...fullRecord(),
            timings,
        });

        expect(parsed.success).toBe(false);
    });
});
