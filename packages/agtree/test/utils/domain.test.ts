import { describe, expect, test } from 'vitest';

import { DomainUtils } from '../../src/utils/domain';

describe('Domain utils', () => {
    test('keeps distinct domain spellings separate when lowercasing', () => {
        expect(DomainUtils.lowercaseDomain('ΟΣ-abc.gr')).toBe('οσ-abc.gr');
        expect(DomainUtils.lowercaseDomain('ος-abc.gr')).toBe('ος-abc.gr');
        expect(DomainUtils.lowercaseDomain('ПРИМЕР.РФ')).toBe('пример.рф');
    });

    test.each([
        ['жкхнсо.рф', 'xn--f1aijeow.xn--p1ai'],
        ['WWW.Пример。РФ', 'www.xn--e1afmkfd.xn--p1ai'],
        ['ΟΣ-abc.gr', 'xn---abc-zndy.gr'],
        ['cafe\u0301.example', 'xn--caf-dma.example'],
        ['ｅｘａｍｐｌｅ.com', 'example.com'],
    ])('maps the literal hostname %s to its browser form', (hostname, expected) => {
        expect(DomainUtils.toAsciiHostname(hostname)).toBe(expected);
        expect(DomainUtils.toAsciiHostname(expected)).toBe(expected);
    });

    test.each([
        'EXAMPLE.COM', '||пример.рф^', 'пример.рф/path', 'пример.рф:80', 'пример.рф@evil.org',
        'пример.рф%2f', '*.пример.рф', 'при*мер.рф', 'при\u200bмер.рф', 'при\tмер.рф',
        'xn--.пример.рф', 'a..пример.рф', '１２７.１', '\ud800.example',
    ])('leaves ASCII, rule syntax and unsafe input unchanged (%s)', (input) => {
        expect(DomainUtils.toAsciiHostname(input)).toBe(input);
    });

    test('isValidDomainOrHostname should return true for valid domains', () => {
        // Wildcard-only
        expect(DomainUtils.isValidDomainOrHostname('*')).toBeTruthy();

        // Regular domains
        expect(DomainUtils.isValidDomainOrHostname('example.com')).toBeTruthy();
        expect(DomainUtils.isValidDomainOrHostname('something.example.com')).toBeTruthy();
        expect(DomainUtils.isValidDomainOrHostname('anything.something.example.com')).toBeTruthy();

        // Wildcard TLD
        expect(DomainUtils.isValidDomainOrHostname('example.*')).toBeTruthy();
        expect(DomainUtils.isValidDomainOrHostname('something.example.*')).toBeTruthy();
        expect(DomainUtils.isValidDomainOrHostname('anything.something.example.*')).toBeTruthy();

        // Wildcard subdomain
        expect(DomainUtils.isValidDomainOrHostname('*.example.com')).toBeTruthy();
        expect(DomainUtils.isValidDomainOrHostname('*.something.example.com')).toBeTruthy();

        // Wildcard subdomain and TLD
        expect(DomainUtils.isValidDomainOrHostname('*.example.*')).toBeTruthy();
        expect(DomainUtils.isValidDomainOrHostname('*.something.example.*')).toBeTruthy();

        // IP address
        expect(DomainUtils.isValidDomainOrHostname('127.0.0.1')).toBeTruthy();

        // IDN
        expect(DomainUtils.isValidDomainOrHostname('한글코딩.org')).toBeTruthy();
    });

    test('isValidDomainOrHostname should return false for invalid domains', () => {
        // Missed TLD
        expect(DomainUtils.isValidDomainOrHostname('example.')).toBeFalsy();

        // Dot only
        expect(DomainUtils.isValidDomainOrHostname('.')).toBeFalsy();
        expect(DomainUtils.isValidDomainOrHostname('...')).toBeFalsy();

        // Invalid characters
        expect(DomainUtils.isValidDomainOrHostname('AA BB')).toBeFalsy();
        expect(DomainUtils.isValidDomainOrHostname('AA BB CC')).toBeFalsy();

        // Another invalid characters
        expect(DomainUtils.isValidDomainOrHostname('a^b')).toBeFalsy();
        expect(DomainUtils.isValidDomainOrHostname('a//b')).toBeFalsy();
    });

    test.each([
        '.com',
        '._',
        '.example.com',
        '*..example.com',
        '.example.*',
    ])('rejects leading dots in %s', (hostname) => {
        expect(DomainUtils.isValidDomainOrHostname(hostname)).toBe(false);
    });

    test.each([
        'lorenne_.wehype.app',
        'a.lorenne_.wehype.app',
        '*.lorenne_.wehype.app',
    ])('accepts trailing underscore labels in %s', (hostname) => {
        expect(DomainUtils.isValidDomainOrHostname(hostname)).toBe(true);
    });
});
