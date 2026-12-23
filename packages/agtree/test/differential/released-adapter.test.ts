import * as AGTreeV4 from 'agtree-v4';
import * as AGTreeV5 from 'agtree-v5';
import { describe, expect, it } from 'vitest';

import { ValidatorProduct } from '../../scripts/differential/adapter';
import {
    AgTreeReleasedAdapter,
    ReleasedConversionStatus,
    ReleasedVerdict,
    ReleasedVersion,
} from '../../scripts/differential/adapters/agtree-released';
import { CanonicalField } from '../../scripts/differential/canon';

const adapters = [
    new AgTreeReleasedAdapter(ReleasedVersion.V5),
    new AgTreeReleasedAdapter(ReleasedVersion.V4),
];

describe('released AGTree adapter', () => {
    it.each([
        [ReleasedVersion.V5, AGTreeV5.AGTREE_VERSION],
        [ReleasedVersion.V4, AGTreeV4.AGTREE_VERSION],
    ])('captures verdict, type, syntax, normalized facts, and text for %s', (version, exactVersion) => {
        const adapter = new AgTreeReleasedAdapter(version);
        const line = 'example.com##.advert:style(color: red)';
        const [record] = adapter.toCanonical([line]);

        expect(record.released.version).toBe(exactVersion);
        expect(record.released.verdict).toBe(ReleasedVerdict.Accepted);
        expect(record.released.type).toBe('CssInjectionRule');
        expect(record.released.syntax).toBe('ubo');
        expect(record.released.generated).toBe(line);
        expect(record[CanonicalField.CosStyle]).toEqual(['.advert', 'style', 'color: red']);

        const facts = JSON.parse(record.released.facts!) as Record<string, unknown>;
        expect(facts.type).toBe('CssInjectionRule');
        expect(facts).not.toHaveProperty('syntax');
        expect(facts).not.toHaveProperty('start');
        expect(facts).not.toHaveProperty('raws');
        expect(JSON.stringify(facts)).not.toContain('"remove":false');
    });

    it.each(adapters)('captures byte-exact conversion forms and counts for %#', (adapter) => {
        const [record] = adapter.toCanonical(['example.com##.advert:style(color: red)']);

        expect(record.released.conversions.adg).toMatchObject({
            status: ReleasedConversionStatus.Converted,
            forms: ['example.com#$#.advert { color: red }'],
            formCount: 1,
        });
        expect(record.released.conversions.ubo).toMatchObject({
            status: ReleasedConversionStatus.Unchanged,
            forms: ['example.com##.advert:style(color: red)'],
            formCount: 1,
        });
    });

    it('keeps multiple conversion forms separate and byte exact', () => {
        const line = 'example.com#$#abp-snippet1 arg0 arg1; abp-snippet2 arg0 arg1';
        const expected = [
            "example.com#%#//scriptlet('abp-snippet1', 'arg0', 'arg1')",
            "example.com#%#//scriptlet('abp-snippet2', 'arg0', 'arg1')",
        ];

        for (const adapter of adapters) {
            const [record] = adapter.toCanonical([line]);
            expect(record.released.conversions.adg.forms).toEqual(expected);
            expect(record.released.conversions.adg.formCount).toBe(2);
        }
    });

    it.each(adapters)('preserves raw preprocessor and domain whitespace for %#', (adapter) => {
        const records = adapter.toCanonical([
            '!#if   adguard   &&   !env_x  ',
            '||example.com^$domain= example.com | ~example.org ,script',
        ]);

        expect(records[0][CanonicalField.PreValue]).toBe('  adguard   &&   !env_x  ');
        expect(records[1][CanonicalField.NetModifiers]).toEqual([
            ['domain', false, ' example.com | ~example.org '],
            ['script', false, null],
        ]);
        expect(records[1][CanonicalField.NetDomainLists]).toEqual([
            ['domain', [[' example.com ', false], [' example.org ', true]]],
        ]);
    });

    it('captures rejection and conversion failures without a thrown adapter call', () => {
        for (const adapter of adapters) {
            const [record] = adapter.toCanonical(['example.com##']);

            expect(record.accepted).toBe(false);
            expect(record.released.verdict).toBe(ReleasedVerdict.Rejected);
            expect(record.released.type).toBeNull();
            expect(record.released.facts).toBeNull();
            expect(record.released.generated).toBeNull();
            expect(record.released.conversions.adg.status).toBe(ReleasedConversionStatus.Invalid);
            expect(record.released.conversions.adg.forms).toEqual([]);
            expect(record.released.conversions.adg.formCount).toBe(0);
        }
    });

    it.each(adapters)('uses released quote parsing and unescaping for scriptlet arguments for %#', (adapter) => {
        const records = adapter.toCanonical([
            String.raw`example.com##+js(foo, 'a\'b')`,
            String.raw`example.com##+js(foo, ')`,
            'example.com##+js(foo, `a,b`)',
        ]);

        expect(records[0][CanonicalField.ScrArgs]).toEqual(['foo', "a'b"]);
        expect(records[0][CanonicalField.ScrArgsRaw]).toEqual(['foo', "'a\\'b'"]);
        expect(records[0][CanonicalField.ScrQuotes]).toEqual(['', "'"]);
        expect(records[1][CanonicalField.ScrQuotes]).toEqual(['', '']);
        expect(records[2][CanonicalField.ScrArgs]).toEqual(['foo', 'a,b']);
        expect(records[2][CanonicalField.ScrArgsRaw]).toEqual(['foo', '`a,b`']);
        expect(records[2][CanonicalField.ScrQuotes]).toEqual(['', '`']);
    });

    it.each(adapters)('applies the released modifier validator of the selected product for %#', (adapter) => {
        const lines = ['||example.com^$app=com.example', '||example.com^$popunder', 'example.com##.advert'];
        const records = adapter.toCanonical(lines);
        const verdicts = (product: ValidatorProduct) => (
            adapter.validate(lines, records, product).map((record) => record.accepted)
        );

        expect(records.map((record) => record.accepted)).toEqual([true, true, true]);
        expect(verdicts(ValidatorProduct.AdguardForWindows)).toEqual([true, false, true]);
        expect(verdicts(ValidatorProduct.UboForFirefox)).toEqual([false, true, true]);
    });

    it.each([
        ['/ads/banner/', false],
        ['//aka-cdn-ns.adtechus.com/images/', false],
        ['/abc/i', true],
        [String.raw`/foo\/bar/`, true],
    ] as const)('classifies released pattern %s as regex %s', (line, expected) => {
        for (const adapter of adapters) {
            const [record] = adapter.toCanonical([line]);

            expect(record[CanonicalField.NetIsRegex]).toBe(expected);
        }
    });
});
