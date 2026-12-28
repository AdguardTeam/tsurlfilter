import { describe, expect, test } from 'vitest';

import {
    CapacityOverflowError,
    type CapacityRegion,
    REGION_DOMAINS,
    REGION_MODIFIERS,
    REGION_SCRIPTLET_BODY,
    REGION_TOKENS,
} from '../../../src/errors/capacity-overflow-error';
import {
    MAX_DOMAIN_CAPACITY,
    MAX_MODIFIER_CAPACITY,
    MAX_SCRIPTLET_BODY_CAPACITY,
    MAX_TOKEN_CAPACITY,
} from '../../../src/limits';
import {
    createParserContext,
    CTX_STATUS_HARD_CAP,
    CTX_STATUS_OK,
    CTX_STATUS_OVERFLOW,
    throwOnOverflow,
} from '../../../src/structural/context';

describe('CapacityOverflowError', () => {
    test('carries the region, the requested size, and the hard cap', () => {
        const error = new CapacityOverflowError('domains', 80_000, 65_536);

        expect(error).toBeInstanceOf(Error);
        expect(error).toMatchObject({
            name: 'CapacityOverflowError',
            region: 'domains',
            requested: 80_000,
            hardCap: 65_536,
        });
        expect(error.message).toMatch(/domains.*80000.*65536/);
    });

    test('names the rule offset in the message when it is known', () => {
        const error = new CapacityOverflowError('tokens', 1_000_000, 262_144, 42);

        expect(error.message).toMatch(/Rule at offset 42.*tokens.*1000000.*262144/);
    });

    test('is catchable by its class', () => {
        const fail = (): never => {
            throw new CapacityOverflowError('tokens', 1_000_000, 262_144);
        };

        expect(fail).toThrow(CapacityOverflowError);
        expect(fail).toThrow(expect.objectContaining({ region: 'tokens' }));
    });
});

describe('throwOnOverflow', () => {
    test('does nothing after a parse that had enough capacity', () => {
        expect(() => throwOnOverflow(createParserContext())).not.toThrow();
    });

    test.each<[region: CapacityRegion | undefined, reported: CapacityRegion, hardCap: number]>([
        [REGION_TOKENS, REGION_TOKENS, MAX_TOKEN_CAPACITY],
        [REGION_MODIFIERS, REGION_MODIFIERS, MAX_MODIFIER_CAPACITY],
        [REGION_DOMAINS, REGION_DOMAINS, MAX_DOMAIN_CAPACITY],
        [REGION_SCRIPTLET_BODY, REGION_SCRIPTLET_BODY, MAX_SCRIPTLET_BODY_CAPACITY],
        [undefined, REGION_TOKENS, MAX_TOKEN_CAPACITY],
    ])('reports the hard cap of the region %s and resets the context', (overflowRegion, region, hardCap) => {
        const ctx = Object.assign(createParserContext(), { status: CTX_STATUS_HARD_CAP, overflowRegion });

        expect(() => throwOnOverflow(ctx)).toThrow(
            expect.objectContaining({
                name: 'CapacityOverflowError', region, requested: hardCap + 1, hardCap,
            }),
        );
        expect(ctx).toMatchObject({ status: CTX_STATUS_OK, overflowRegion: undefined });
    });

    test('reports a buffer that may not grow and resets the context', () => {
        const ctx = Object.assign(createParserContext(), { status: CTX_STATUS_OVERFLOW });

        expect(() => throwOnOverflow(ctx)).toThrow('Parser data buffer overflow');
        expect(ctx.status).toBe(CTX_STATUS_OK);
    });
});
