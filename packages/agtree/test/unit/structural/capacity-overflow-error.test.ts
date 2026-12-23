import { describe, expect, test } from 'vitest';

import { CapacityOverflowError } from '../../../src/errors/capacity-overflow-error';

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
