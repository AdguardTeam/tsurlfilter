/* eslint-disable import/extensions -- The plain module is shared with the restricted Node child. */

import { describe, expect, it } from 'vitest';

import { AgTreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import { CanonicalField } from '../../scripts/differential/canon';
import {
    UboCanon,
    UboCanonClass,
    UboCanonField,
    UboCanonSentinel,
    UboCanonSubtype,
} from '../../scripts/shared/ubo-sandbox/canon.mjs';

/**
 * Builds a minimal canonical reader for one network rule.
 *
 * @param overrides Reader overrides.
 *
 * @returns Reader values.
 */
const networkReader = (overrides: Record<string, unknown> = {}) => ({
    kind: 'network',
    flavor: 'plain',
    accepted: true,
    exception: false,
    error: null,
    unsupported: false,
    anchors: { leftHostname: true, left: false, right: false },
    netPatternRaw: '||example.com^',
    netOptionsRaw: '',
    ...overrides,
});

describe('uBO canonical extraction', () => {
    it('keeps the shared sentinel defaults', () => {
        const record = UboCanon.blank();

        expect(Object.values(record).every((value) => value === UboCanonSentinel.NotApplicable)).toBe(true);
        expect(UboCanonField.Cls).toBe(CanonicalField.Cls);
        expect(UboCanonField.RhHeader).toBe(CanonicalField.RhHeader);
    });

    it('extracts ordered raw network modifiers, types, anchors, and domain lists', () => {
        const record = UboCanon.record('||example.com^$script,domain=a.com|~b.com,3p', networkReader({
            netOptionsRaw: 'script,domain=a.com|~b.com,3p',
        }));

        expect(record.cls).toBe(UboCanonClass.Network);
        expect(record.subtype).toBe(UboCanonSubtype.Network);
        expect(record[UboCanonField.NetPattern]).toBe('||example.com^');
        expect(record[UboCanonField.NetIsRegex]).toBe(false);
        expect(record[UboCanonField.NetAnchors]).toEqual({
            leftHostname: true,
            left: false,
            right: false,
        });
        expect(record[UboCanonField.NetModifiers]).toEqual([
            ['script', false, null],
            ['domain', false, 'a.com|~b.com'],
            ['3p', false, null],
        ]);
        expect(record[UboCanonField.NetTypes]).toEqual(['script']);
        expect(record[UboCanonField.NetDomainLists]).toEqual([
            ['domain', [['a.com', false], ['b.com', true]]],
        ]);
    });

    it('uses parser option slices when regex commas or quantifiers are present', () => {
        const record = UboCanon.record('||example.com^$replace=/a,b/c/,domain=x.com', networkReader({
            netOptionsRaw: 'replace=/a,b/c/,domain=x.com',
            netOptions: ['replace=/a,b/c/', 'domain=x.com'],
        }));
        const quantifier = UboCanon.record('||example.com^$replace=/a{1,3}/', networkReader({
            netOptionsRaw: 'replace=/a{1,3}/',
            netOptions: ['replace=/a{1,3}/'],
        }));

        expect(record[UboCanonField.NetModifiers]).toEqual([
            ['replace', false, '/a,b/c/'],
            ['domain', false, 'x.com'],
        ]);
        expect(record[UboCanonField.NetDomainLists]).toEqual([
            ['domain', [['x.com', false]]],
        ]);
        expect(quantifier[UboCanonField.NetModifiers]).toEqual([
            ['replace', false, '/a{1,3}/'],
        ]);
    });

    it('falls back to regex-aware option splitting without parser option slices', () => {
        const record = UboCanon.record('||example.com^$replace=/a,b/c/,domain=x.com', networkReader({
            netOptionsRaw: 'replace=/a,b/c/,domain=x.com',
        }));
        const quantifier = UboCanon.record('||example.com^$replace=/a{1,3}/', networkReader({
            netOptionsRaw: 'replace=/a{1,3}/',
        }));

        expect(record[UboCanonField.NetModifiers]).toEqual([
            ['replace', false, '/a,b/c/'],
            ['domain', false, 'x.com'],
        ]);
        expect(quantifier[UboCanonField.NetModifiers]).toEqual([
            ['replace', false, '/a{1,3}/'],
        ]);
    });

    it('keeps quoted, escaped, and regex commas intact in fallback option splitting', () => {
        const quoted = UboCanon.record('||example.com^$csp="script-src a.com,domain=x",script', networkReader({
            netOptionsRaw: 'csp="script-src a.com,domain=x",script',
        }));
        const escaped = UboCanon.record('||example.com^$csp="a\\"b,c",script', networkReader({
            netOptionsRaw: 'csp="a\\"b,c",script',
        }));
        const regex = UboCanon.record('||example.com^$replace=/a\\,b,c/,script', networkReader({
            netOptionsRaw: 'replace=/a\\,b,c/,script',
        }));

        expect(quoted[UboCanonField.NetModifiers]).toEqual([
            ['csp', false, '"script-src a.com,domain=x"'],
            ['script', false, null],
        ]);
        expect(escaped[UboCanonField.NetModifiers]).toEqual([
            ['csp', false, '"a\\"b,c"'],
            ['script', false, null],
        ]);
        expect(regex[UboCanonField.NetModifiers]).toEqual([
            ['replace', false, '/a\\,b,c/'],
            ['script', false, null],
        ]);
    });

    it('keeps raw modifier values with quoted commas and windows-style options unchanged', () => {
        const record = UboCanon.record('||example.com^$csp="script-src example.com",xhr', networkReader({
            netOptionsRaw: 'csp="script-src example.com",xhr',
        }));

        expect(record[UboCanonField.NetModifiers]).toEqual([
            ['csp', false, '"script-src example.com"'],
            ['xhr', false, null],
        ]);
        expect(record[UboCanonField.NetTypes]).toEqual(['xmlhttprequest']);
    });

    it.each([
        ['|', String.raw`/example\.(com|org)$/`],
        ['|', 'a.com|/x(a|b)/|b.com'],
        ['|', '~/x(a|b)/|c.com'],
        ['|', '/a[/|]b/|c.com'],
        ['|', String.raw`/a\/|b/|c.com`],
        ['|', 'a.com|~b.com'],
        [',', '/a{1,2}/,b.com'],
        [',', '~a.com,/x(a,b)/'],
    ])('splits the domain list with separator %s like AGTree: %s', (separator, raw) => {
        const isModifier = separator === '|';
        const rule = isModifier ? `||example.com^$domain=${raw}` : `${raw}##.advert`;
        const record = new AgTreeAstAdapter().toCanonical([rule])[0];
        const expected = isModifier
            ? (record[CanonicalField.NetDomainLists] as [string, unknown][])[0][1]
            : record[CanonicalField.CosDomains];

        expect(UboCanon.domains(raw, separator)).toEqual(expected);
    });

    it('splits an unclosed regular expression as plain text', () => {
        expect(UboCanon.domains('/a|b', '|')).toEqual([['/a', false], ['b', false]]);
    });

    it('keeps negated cosmetic domains and raw separator', () => {
        const record = UboCanon.record('~a.com, b.com##.ad', {
            kind: 'extended',
            flavor: 'cosmetic',
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
            cosmeticDomainsRaw: '~a.com, b.com',
            cosmeticSeparator: '##',
            cosmeticBodyRaw: '.ad',
        });

        expect(record.cls).toBe(UboCanonClass.Cosmetic);
        expect(record.subtype).toBe(UboCanonSubtype.Elemhide);
        expect(record[UboCanonField.CosDomains]).toEqual([
            ['a.com', true],
            [' b.com', false],
        ]);
        expect(record[UboCanonField.CosSeparator]).toBe('##');
        expect(record[UboCanonField.CosBody]).toBe('.ad');
    });

    it('recognizes css style and remove actions with a procedural prefix', () => {
        const style = UboCanon.record('a.com##:matches-path(/x/) div:style(color: red)', {
            kind: 'extended',
            flavor: 'cosmetic',
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
            cosmeticDomainsRaw: 'a.com',
            cosmeticSeparator: '##',
            cosmeticBodyRaw: ':matches-path(/x/) div:style(color: red)',
        });
        const remove = UboCanon.record('a.com##.ad:remove()', {
            kind: 'extended',
            flavor: 'cosmetic',
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
            cosmeticDomainsRaw: 'a.com',
            cosmeticSeparator: '##',
            cosmeticBodyRaw: '.ad:remove()',
        });

        expect(style.subtype).toBe(UboCanonSubtype.Css);
        expect(style[UboCanonField.CosStyle]).toEqual([
            ':matches-path(/x/) div',
            'style',
            'color: red',
        ]);
        expect(remove[UboCanonField.CosStyle]).toEqual(['.ad', 'remove', '']);
    });

    it('extracts scriptlet raw arguments, normalized arguments, and quote kinds', () => {
        const record = UboCanon.record('example.com##+js(rpnt, script, "a,b", foo\\,bar, )', {
            kind: 'extended',
            flavor: 'scriptlet',
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
            cosmeticDomainsRaw: 'example.com',
            cosmeticSeparator: '##',
            cosmeticBodyRaw: '',
            scriptletArgsRaw: 'rpnt, script, "a,b", foo\\,bar, ',
            scriptletArgs: ['rpnt', 'script', 'a,b', 'foo,bar', ''],
        });

        expect(record.subtype).toBe(UboCanonSubtype.Scriptlet);
        expect(record[UboCanonField.ScrName]).toBe('rpnt');
        expect(record[UboCanonField.ScrArgsRaw]).toEqual([
            'rpnt',
            'script',
            '"a,b"',
            'foo\\,bar',
            null,
        ]);
        expect(record[UboCanonField.ScrArgs]).toEqual(['rpnt', 'script', 'a,b', 'foo,bar', null]);
        expect(record[UboCanonField.ScrQuotes]).toEqual(['', '', '"', '', '']);
    });

    it('extracts html bodies and response header names', () => {
        const html = UboCanon.record('a.com##^script:has-text(ad)', {
            kind: 'extended',
            flavor: 'html',
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
            cosmeticDomainsRaw: 'a.com',
            cosmeticSeparator: '##',
            cosmeticBodyRaw: '',
            htmlBodyRaw: 'script:has-text(ad)',
        });
        const header = UboCanon.record('a.com##^responseheader(link)', {
            kind: 'extended',
            flavor: 'responseheader',
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
            cosmeticDomainsRaw: 'a.com',
            cosmeticSeparator: '##',
            cosmeticBodyRaw: '',
            responseHeader: 'link',
        });

        expect(html.subtype).toBe(UboCanonSubtype.Html);
        expect(html[UboCanonField.HtmlBody]).toBe('script:has-text(ad)');
        expect(header.subtype).toBe(UboCanonSubtype.ResponseHeader);
        expect(header[UboCanonField.RhHeader]).toBe('link');
    });

    it.each([
        ['! Diff-Path: a', UboCanonSubtype.Metadata],
        ['!Diff-Path: a', UboCanonSubtype.Metadata],
        ['# Diff-Path: a', UboCanonSubtype.Metadata],
        ['#Diff-Path: a', UboCanonSubtype.Metadata],
        ['! Diff-Name: a', UboCanonSubtype.Metadata],
        ['! Diff-Expires: a', UboCanonSubtype.Metadata],
        ['! Last-Modified: a', UboCanonSubtype.Metadata],
        ['! Last  modified: a', UboCanonSubtype.Metadata],
        ['! Redirect: a', UboCanonSubtype.Metadata],
        ['!#endif//a', UboCanonSubtype.Preparser],
        ['!#include a', UboCanonSubtype.Preparser],
        ['!#if a', UboCanonSubtype.Preparser],
        ['!#if (a)', UboCanonSubtype.Preparser],
        ['!#if(a)', UboCanonSubtype.Preparser],
        ['!#else', UboCanonSubtype.Preparser],
        ['!#safari_cb_affinity', UboCanonSubtype.Preparser],
        ['!#safari_cb_affinity(a)', UboCanonSubtype.Preparser],
        ['!#------', UboCanonSubtype.Comment],
        // AGTree also takes it for a condition, and reports the wrong expression
        ['!#if,', UboCanonSubtype.Preparser],
        ['!#include(a)', UboCanonSubtype.Preparser],
        ['!#safari_cb_affinity(a) ', UboCanonSubtype.Preparser],
        [String.raw`!#safari_cb_affinity(a\)b)`, UboCanonSubtype.Preparser],
        ['!+ PLATFORM(windows)', UboCanonSubtype.Hint],
        ['!+PLATFORM(windows)', UboCanonSubtype.Hint],
        ['!#ifx', UboCanonSubtype.Comment],
        ['!#elsex', UboCanonSubtype.Comment],
        ['!#endifx', UboCanonSubtype.Comment],
        ['!#if', UboCanonSubtype.Comment],
        ['!#include', UboCanonSubtype.Comment],
        ['!#include ', UboCanonSubtype.Comment],
        ['!#safari_cb_affinity(a) b', UboCanonSubtype.Comment],
        ['!#safari_cb_affinity(a', UboCanonSubtype.Comment],
        ['!#includes', UboCanonSubtype.Comment],
    ])('classifies the comment %s', (text, subtype) => {
        expect(UboCanon.record(text, {
            kind: 'comment',
            flavor: null,
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
        }).subtype).toBe(subtype);
    });

    it('classifies metadata, hints, and preprocessor directives with raw values', () => {
        const metadata = UboCanon.record('! Title: example.org', {
            kind: 'comment',
            flavor: 'commentPreparser',
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
        });
        const hint = UboCanon.record('!+ PLATFORM(ext_ff)', {
            kind: 'comment',
            flavor: null,
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
        });
        const directive = UboCanon.record('!#if env_firefox', {
            kind: 'comment',
            flavor: 'commentPreparser',
            accepted: true,
            exception: false,
            error: null,
            unsupported: false,
        });

        expect(metadata.subtype).toBe(UboCanonSubtype.Metadata);
        expect(hint.subtype).toBe(UboCanonSubtype.Hint);
        expect(directive.subtype).toBe(UboCanonSubtype.Preparser);
        expect(directive[UboCanonField.PreDirective]).toBe('if');
        expect(directive[UboCanonField.PreValue]).toBe('env_firefox');
    });
});
