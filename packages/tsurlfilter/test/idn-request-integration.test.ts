import { describe, expect, it } from 'vitest';

import { Request } from '../src/request';
import { RequestType } from '../src/request-type';

describe('IDN request integration', () => {
    it.each([
        ['https://пример.рф/a', 'https://sub.xn--e1afmkfd.xn--p1ai/', false],
        ['https://xn--e1afmkfd.xn--p1ai/a', 'https://sub.пример.рф/', false],
        ['https://пример.рф/a', 'https://other.example/', true],
    ])('classifies %s relative to %s', (url, source, thirdParty) => {
        const request = new Request(url, source, RequestType.Script);
        expect(request.url).toBe(url);
        expect(request.sourceUrl).toBe(source);
        expect(request.thirdParty).toBe(thirdParty);
    });

    it('keeps the raw URL and converts the host after credentials for matching', () => {
        const url = 'https://user:secret@пример.рф:8080/path?q=пример.рф';
        const request = new Request(url, null, RequestType.Other);
        expect(request.url).toBe(url);
        expect(request.hostname).toBe('пример.рф');
        expect(request.idn?.hostname).toBe('xn--e1afmkfd.xn--p1ai');
        expect(request.idn?.url).toBe('https://user:secret@xn--e1afmkfd.xn--p1ai:8080/path?q=пример.рф');
    });
});
