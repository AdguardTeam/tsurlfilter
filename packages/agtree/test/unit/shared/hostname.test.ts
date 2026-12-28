import { describe, expect, it } from 'vitest';

import { isHostname, isHostnameAfterIp, isIpAddress } from '../../../src/shared/hostname';

const LABEL = 'a'.repeat(49);

describe('isHostname', () => {
    it.each([
        'localhost',
        'ab',
        'a.zz',
        'A.ZZ',
        'Z.AA',
        '0.com',
        '9.com',
        '0a.com',
        'a-b.com',
        'a.c1d',
        'a.c-d',
        `${'a'.repeat(63)}.com`,
        `a.${'b'.repeat(63)}`,
        `${`${LABEL}.`.repeat(5)}com`,
    ])('accepts %s', (text) => {
        expect(isHostname(text)).toBe(true);
    });

    it.each([
        '',
        '.',
        'a',
        'a.b',
        'a..com',
        '.com',
        'com.',
        '-a.com',
        'a-.com',
        'a.com-',
        'a.-com',
        'a.1com',
        'a.co1',
        '127.0.0.1',
        `${'a'.repeat(64)}.com`,
        `a.${'b'.repeat(64)}`,
        `${`${LABEL}.`.repeat(5)}comm`,
        ...Array.from('/:@[`{_ é*', (char) => `a${char}b.com`),
    ])('rejects %j', (text) => {
        expect(isHostname(text)).toBe(false);
    });
});

describe('isIpAddress', () => {
    it.each([
        '127.0.0.1',
        '0.9.10.99',
        '100.199.200.249',
        '250.255.255.255',
        '::1',
        'fe80::1',
        '2001:db8::1',
    ])('accepts %s', (text) => {
        expect(isIpAddress(text)).toBe(true);
    });

    it.each([
        '',
        '127.0.0',
        '127.0.0.256',
        '127.0.0.260',
        '127.0.0.300',
        '127.0.0.01',
        '127.0.0.1.',
        '1.2.3.4.5',
        'a:b',
        ':',
        'localhost',
    ])('rejects %j', (text) => {
        expect(isIpAddress(text)).toBe(false);
    });
});

describe('isHostnameAfterIp', () => {
    it.each(['example.com', 'a_b.com', 'A_B.com', 'é.com'])('accepts %s', (text) => {
        expect(isHostnameAfterIp(text)).toBe(true);
    });

    it.each(['', '-', 'a..b', 'a/b', 'a:b'])('rejects %j', (text) => {
        expect(isHostnameAfterIp(text)).toBe(false);
    });
});
