import { describe, expect, it } from 'vitest';

import { DomainModifier, PIPE_SEPARATOR } from '../../src/modifiers/domain-modifier';
import { ToModifier } from '../../src/modifiers/to-modifier';
import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';
import { NetworkRule } from '../../src/rules/network-rule';

describe('IDN modifier integration', () => {
    it('preserves written domains while matching the browser form', () => {
        const modifier = new DomainModifier('ΟΣ-abc.gr|~www.ΟΣ-abc.gr', PIPE_SEPARATOR);
        expect(modifier.getPermittedDomains()).toEqual(['οσ-abc.gr']);
        expect(modifier.getRestrictedDomains()).toEqual(['www.οσ-abc.gr']);
        expect(modifier.matchDomain('xn---abc-zndy.gr')).toBe(true);
        expect(modifier.matchDomain('xn---abc-znds.gr')).toBe(false);
        expect(modifier.matchDomain('www.xn---abc-zndy.gr')).toBe(false);
    });

    it('retains the spelling of regular expressions and resolves the escaped separator', () => {
        const modifier = new ToModifier(String.raw`/foo\D\.(com\|org)/|~/bad\D\.com/`);
        expect(modifier.permittedValues).toEqual([String.raw`/foo\D\.(com|org)/`]);
        expect(modifier.restrictedValues).toEqual([String.raw`/bad\D\.com/`]);
        for (const invalid of ['/(/', String.raw`/a\/`, 'example.org|']) {
            expect(() => new ToModifier(invalid)).toThrow(SyntaxError);
        }
    });

    it('matches $to regexp case-sensitive character classes and escaped alternation', () => {
        const rule = new NetworkRule(String.raw`*$to=/foo\D\.(com\|org)/|~/fooQ\.com/`);
        const matches = (host: string) => rule.match(new Request(`https://${host}/`, null, RequestType.Script));
        expect(matches('foox.com')).toBe(true);
        expect(matches('foox.org')).toBe(true);
        expect(matches('foo1.com')).toBe(false);
        expect(matches('fooq.com')).toBe(false);
        expect(matches('fooq.org')).toBe(true);
    });

    it('matches $to regexps against the raw hostname, not its browser form', () => {
        const rule = new NetworkRule(String.raw`*$to=/пример\.рф/`);
        const matches = (host: string) => rule.match(new Request(`https://${host}/`, null, RequestType.Script));
        expect(matches('пример.рф')).toBe(true);
        expect(matches('xn--e1afmkfd.xn--p1ai')).toBe(false);
    });

    it('uses raw hostnames for regex and wildcard $domain values', () => {
        const regex = new DomainModifier(String.raw`/пример\.рф/`, PIPE_SEPARATOR);
        const wildcard = new DomainModifier('пример.*', PIPE_SEPARATOR);
        for (const modifier of [regex, wildcard]) {
            expect(modifier.matchDomain('пример.рф')).toBe(true);
            expect(modifier.matchDomain('xn--e1afmkfd.xn--p1ai')).toBe(false);
        }
    });

    it('honors live changes to permitted and restricted domains', () => {
        const modifier = new DomainModifier('пример.рф|~www.пример.рф', PIPE_SEPARATOR);
        const permitted = modifier.getPermittedDomains()!;
        const restricted = modifier.getRestrictedDomains()!;
        permitted.push('café.example');
        restricted.push('sub.café.example');
        expect(modifier.matchDomain('xn--caf-dma.example')).toBe(true);
        expect(modifier.matchDomain('sub.xn--caf-dma.example')).toBe(false);
        permitted[0] = 'other.example';
        restricted[0] = 'excluded.other.example';
        expect(modifier.matchDomain('xn--e1afmkfd.xn--p1ai')).toBe(false);
        expect(modifier.matchDomain('other.example')).toBe(true);
        expect(modifier.matchDomain('excluded.other.example')).toBe(false);
        permitted.pop();
        restricted.pop();
        expect(modifier.matchDomain('xn--caf-dma.example')).toBe(false);
    });

    it.each([
        ['ΟΣ-abc.gr', 'xn---abc-zndy.gr'],
        ['cafe\u0301.example', 'xn--caf-dma.example'],
        ['пример。рф', 'xn--e1afmkfd.xn--p1ai'],
    ])('normalizes the original $to hostname %s using browser mapping', (written, ascii) => {
        const modifier = new ToModifier(`${written}|~www.${written}`);
        expect(modifier.permittedValues).toEqual([ascii]);
        expect(modifier.restrictedValues).toEqual([`www.${ascii}`]);
    });

    it('keeps allowed wildcard positions and normalizes their IDN fragments', () => {
        const modifier = new ToModifier('*.ПРИМЕР.рф|~пример.*|foo*|ΟΣ-abc.*|~cafe\u0301.*');
        expect(modifier.permittedValues).toEqual(['*.xn--e1afmkfd.xn--p1ai', 'foo*', 'xn---abc-zndy.*']);
        expect(modifier.restrictedValues).toEqual(['xn--e1afmkfd.*', 'xn--caf-dma.*']);
        expect(() => new DomainModifier('*.пример.рф', PIPE_SEPARATOR)).toThrow(SyntaxError);
    });

    it.each([
        ['１２７.*', '127.*'],
        ['１２７。*', '127.*'],
        ['１２７．*', '127.*'],
        ['１２７｡*', '127.*'],
        ['０３７７.*', '0377.*'],
        ['０ｘｆｆ.*', '0xff.*'],
        ['*.１２７.example', '*.127.example'],
        ['１２７*', '127*'],
        ['cafe\u0301.*', 'xn--caf-dma.*'],
        ['１２７\u200b.*', '１２７\u200b.*'],
    ])('normalizes wildcard fragments %s as labels, not IPv4 addresses', (written, ascii) => {
        const modifier = new ToModifier(`${written}|~${written}`);
        expect(modifier.permittedValues).toEqual([ascii]);
        expect(modifier.restrictedValues).toEqual([ascii]);
    });

    it.each([
        'foo\u200b.１２７.*',
        '１２７.foo\u200b.*',
        '１２７.foo\u200b.café.*',
        'foo\u200b。１２７.*',
        'foo\u200b*１２７.example',
        '*.foo\u200b.１２７.example',
        '１２７\u200b.café.*',
        '\u2060foo.１２７.*',
        'foo\ufe0f.１２７.*',
        'foo\u0378.１２７.*',
    ])('keeps the whole wildcard %s when any fragment cannot be converted safely', (written) => {
        const modifier = new ToModifier(`${written}|~${written}`);
        expect(modifier.permittedValues).toEqual([written]);
        expect(modifier.restrictedValues).toEqual([written]);
    });

    it('converts safe entries independently of unsafe wildcard entries', () => {
        const modifier = new ToModifier('foo\u200b.１２７.*|１２７.*|~１２７.foo\u200b.*|~café.*');
        expect(modifier.permittedValues).toEqual(['foo\u200b.１２７.*', '127.*']);
        expect(modifier.restrictedValues).toEqual(['１２７.foo\u200b.*', 'xn--caf-dma.*']);
    });

    it('leaves numeric literal hosts and regex patterns on their existing paths', () => {
        const modifier = new ToModifier(String.raw`１２７|~１２７|/１２７\..*/|~/１２７\..*/`);
        expect(modifier.permittedValues).toEqual(['１２７', String.raw`/１２７\..*/`]);
        expect(modifier.restrictedValues).toEqual(['１２７', String.raw`/１２７\..*/`]);
    });

    it.each([
        ['foo*', 'https://foo.com/', false],
        ['*.example.com', 'https://sub.example.com/', false],
        ['example.*', 'https://sub.example.com/', true],
        ['*', 'https://example.com/', true],
        ['*', 'http://192.168.0.1/', true],
        ['~example.*', 'https://example.com/', false],
        ['~example.*', 'https://other.com/', true],
        ['~*', 'https://example.com/', false],
    ])('applies $to=%s to %s', (scope, url, expected) => {
        const rule = new NetworkRule(`*$to=${scope}`);
        expect(rule.match(new Request(url, null, RequestType.Script))).toBe(expected);
    });

    it('combines permitted and restricted IDN $to domains', () => {
        const rule = new NetworkRule('*$to=пример.рф|~www.пример.рф');
        const matches = (host: string) => rule.match(new Request(`https://${host}/`, null, RequestType.Script));
        expect(matches('xn--e1afmkfd.xn--p1ai')).toBe(true);
        expect(matches('sub.пример.рф')).toBe(true);
        expect(matches('www.xn--e1afmkfd.xn--p1ai')).toBe(false);
        expect(matches('www.пример.рф')).toBe(false);
        expect(matches('example.org')).toBe(false);
    });

    it('matches positive and negative IDN $to wildcards against Unicode and browser hostnames', () => {
        const rule = new NetworkRule('*$to=пример.*|~www.пример.*');
        const matches = (host: string) => rule.match(new Request(`https://${host}/`, null, RequestType.Script));
        expect(matches('пример.рф')).toBe(true);
        expect(matches('xn--e1afmkfd.xn--p1ai')).toBe(true);
        expect(matches('www.пример.рф')).toBe(false);
        expect(matches('www.xn--e1afmkfd.xn--p1ai')).toBe(false);
        expect(matches('example.org')).toBe(false);
    });
});
