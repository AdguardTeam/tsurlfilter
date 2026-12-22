import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { agtreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import { agtreeAstValidatorAdapter } from '../../scripts/differential/adapters/agtree-ast-validator';
import { AgTreeCanon } from '../../scripts/differential/adapters/agtree-canon';
import {
    CanonicalClass,
    CanonicalField,
    CanonicalSentinel,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import { compare, ComparisonState } from '../../scripts/differential/compare';
import { Platform } from '../../src/compatibility-tables';

describe('AGTree AST adapter', () => {
    it('exposes raw network modifiers and domain lists in source order', () => {
        const [record] = agtreeAstAdapter.toCanonical([
            '@@||example.com^$~third-party,DOMAIN=Example.COM|~example.org,SCRIPT',
        ]);

        expect(record).toMatchObject({
            cls: CanonicalClass.Network,
            subtype: CanonicalSubtype.Network,
            accepted: true,
            exception: true,
            [CanonicalField.NetPattern]: '||example.com^',
            [CanonicalField.NetIsRegex]: false,
            [CanonicalField.NetAnchors]: CanonicalSentinel.NotExposed,
            [CanonicalField.NetTypes]: CanonicalSentinel.NotExposed,
            [CanonicalField.NetModifiers]: [
                ['third-party', true, null],
                ['DOMAIN', false, 'Example.COM|~example.org'],
                ['SCRIPT', false, null],
            ],
            [CanonicalField.NetDomainLists]: [
                ['DOMAIN', [['Example.COM', false], ['example.org', true]]],
            ],
        });
        expect(agtreeAstAdapter.capabilities.enabled).toBe(true);
        expect(agtreeAstAdapter.capabilities.fields).toContain(CanonicalField.NetModifiers);
        expect(agtreeAstAdapter.capabilities.fields).toContain(CanonicalField.RhHeader);
    });

    it('preserves cosmetic domains, separators, bodies, and negation', () => {
        const [record] = agtreeAstAdapter.toCanonical([
            'Example.COM,~example.org#@?#.advert > .banner',
        ]);

        expect(record).toMatchObject({
            cls: CanonicalClass.Cosmetic,
            subtype: CanonicalSubtype.Elemhide,
            accepted: true,
            exception: true,
            [CanonicalField.CosDomains]: [['Example.COM', false], ['example.org', true]],
            [CanonicalField.CosSeparator]: '#@?#',
            [CanonicalField.CosBody]: '.advert > .banner',
        });
    });

    it('preserves raw scriptlet arguments, escapes, quotes, empty slots, and boundaries', () => {
        const line = String.raw`example.com##+js(foo, a\,b, "c,d", 'e\'f', , " spaced ")`;
        const [record] = agtreeAstAdapter.toCanonical([line]);

        expect(record).toMatchObject({
            cls: CanonicalClass.Cosmetic,
            subtype: CanonicalSubtype.Scriptlet,
            [CanonicalField.ScrName]: 'foo',
            [CanonicalField.ScrArgsRaw]: ['foo', 'a\\,b', '"c,d"', "'e\\'f'", null, '" spaced "'],
            [CanonicalField.ScrArgs]: ['foo', 'a\\,b', 'c,d', "e'f", null, ' spaced '],
            [CanonicalField.ScrQuotes]: ['', '', '"', "'", '', '"'],
        });
    });

    it('keeps multiple ABP scriptlet calls as separate argument lists', () => {
        const [record] = agtreeAstAdapter.toCanonical([
            'example.com#$#foo arg0; bar "arg 0" arg1',
        ]);

        expect(record[CanonicalField.ScrArgs]).toEqual([
            ['foo', 'arg0'],
            ['bar', 'arg 0', 'arg1'],
        ]);
        expect(record[CanonicalField.ScrArgsRaw]).toEqual([
            ['foo', 'arg0'],
            ['bar', '"arg 0"', 'arg1'],
        ]);
    });

    it('exposes CSS and HTML bodies without normalizing their text', () => {
        const records = agtreeAstAdapter.toCanonical([
            'example.com#$#.advert { color: red; }',
            'example.com##^script:has-text(example)',
            '!#if adguard',
        ]);

        expect(records[0]).toMatchObject({
            subtype: CanonicalSubtype.Css,
            [CanonicalField.CosBody]: '.advert { color: red; }',
            [CanonicalField.CosStyle]: ['.advert', 'style', 'color: red;'],
        });
        expect(records[1]).toMatchObject({
            subtype: CanonicalSubtype.Html,
            [CanonicalField.HtmlBody]: 'script:has-text(example)',
        });
        expect(records[2]).toMatchObject({
            cls: CanonicalClass.Comment,
            subtype: CanonicalSubtype.Preparser,
            [CanonicalField.PreDirective]: 'if',
            [CanonicalField.PreValue]: 'adguard',
        });
    });

    it('gives response header rules their own subtype', () => {
        const [rule, exception, other] = agtreeAstAdapter.toCanonical([
            'example.com##^responseheader(location)',
            'example.com#@#^responseheader(refresh)',
            'example.com##^script:has-text(responseheader(location))',
        ]);

        expect(rule).toMatchObject({
            cls: CanonicalClass.Cosmetic,
            subtype: CanonicalSubtype.ResponseHeader,
            exception: false,
            [CanonicalField.RhHeader]: 'location',
            [CanonicalField.HtmlBody]: CanonicalSentinel.NotApplicable,
        });
        expect(exception).toMatchObject({
            subtype: CanonicalSubtype.ResponseHeader,
            exception: true,
            [CanonicalField.RhHeader]: 'refresh',
        });
        expect(other.subtype).toBe(CanonicalSubtype.Html);
    });

    it('marks rejection without structural classification as not exposed', () => {
        const [record] = agtreeAstAdapter.toCanonical(['example.com##']);

        expect(record.accepted).toBe(false);
        expect(record.cls).toBe(CanonicalSentinel.NotExposed);
        expect(record.error).toEqual(expect.any(String));
    });

    it('lets canonicalization errors throw instead of turning them into rejections', () => {
        const spy = vi.spyOn(AgTreeCanon, 'toRecord').mockImplementation(() => {
            throw new TypeError('canonicalizer failed');
        });
        try {
            expect(() => agtreeAstAdapter.toCanonical(['||example.com^'])).toThrow('canonicalizer failed');
        } finally {
            spy.mockRestore();
        }
    });
});

describe('AGTree AST and validator adapter', () => {
    it('keeps parser acceptance when the reference product accepts every modifier', () => {
        const [record] = agtreeAstValidatorAdapter.toCanonical(
            ['||example.com^$script'],
            { platforms: [Platform.UboExtFirefox] },
        );

        expect(record.accepted).toBe(true);
    });

    it('rejects a parsed modifier that the reference product does not support', () => {
        const line = '||example.com^$app=com.example';
        const [ast] = agtreeAstAdapter.toCanonical([line]);
        const [ubo] = agtreeAstValidatorAdapter.toCanonical(
            [line],
            { platforms: [Platform.UboExtFirefox] },
        );
        const [adg] = agtreeAstValidatorAdapter.toCanonical(
            [line],
            { platforms: [Platform.AdgOsWindows] },
        );

        expect(ast.accepted).toBe(true);
        expect(ubo.accepted).toBe(false);
        expect(ubo.error).toMatch(/validator/i);
        expect(adg.accepted).toBe(true);
        expect(compare(ast, ubo)[CanonicalField.NetPattern]).toBe(ComparisonState.InvalidForDialect);
    });
});
