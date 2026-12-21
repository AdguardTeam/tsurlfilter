import { describe, expect, it } from 'vitest';

import { Engine } from '../../src/engine/engine';
import { Request } from '../../src/request';
import { RequestType } from '../../src/request-type';

describe('IDN request cache', () => {
    it.each([
        '*$domain=/пример\\.рф/',
        '*$domain=пример.*',
        '||пример.рф/Ad$match-case',
        '*$to=пример.рф|~sub.пример.рф',
    ])('agrees with fresh engines for warm and cold requests: %s', (content) => {
        const requests = [
            new Request('https://пример.рф/Ad', 'https://пример.рф/', RequestType.Script),
            new Request('https://xn--e1afmkfd.xn--p1ai/Ad', 'https://xn--e1afmkfd.xn--p1ai/', RequestType.Script),
            new Request('https://sub.xn--e1afmkfd.xn--p1ai/ad', 'https://example.org/', RequestType.Script),
            new Request('https://пример.рф/ad', 'https://пример.рф/', RequestType.Image),
        ];
        const create = () => Engine.createSync({ filters: [{ id: 1, content }] });
        const expected = requests.map((request) => create().matchRequest(request).basicRule?.getPattern() ?? null);
        for (const order of [requests.map((_, index) => index), requests.map((_, index) => index).reverse()]) {
            const engine = create();
            for (let round = 0; round < 2; round += 1) {
                for (const index of order) {
                    expect(engine.matchRequest(requests[index]).basicRule?.getPattern() ?? null).toBe(expected[index]);
                }
            }
        }
    });
});
