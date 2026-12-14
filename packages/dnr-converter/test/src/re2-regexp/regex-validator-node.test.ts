import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import * as RE2Module from '@adguard/re2-wasm';

import { regexValidatorNode } from '../../../src/re2-regexp/regex-validator-node';

vi.mock('@adguard/re2-wasm', () => ({
    // eslint-disable-next-line prefer-arrow-callback
    RE2: vi.fn(function RE2Mock() {
        return { delete: vi.fn() };
    }),
}));

describe('regexValidatorNode', () => {
    const RE2Spy = vi.spyOn(RE2Module, 'RE2');

    it('should work properly', async () => {
        const result = regexValidatorNode('test-regex');
        expect(RE2Spy).toHaveBeenCalledWith('test-regex', 'u', expect.any(Number));
        await expect(result).resolves.toBe(true);
    });

    it('should reject invalid regex', async () => {
        /**
         * Mock RE2 constructor to throw an error.
         */
        function RE2Mock() {
            throw new Error('Invalid regex');
        }

        RE2Spy.mockImplementationOnce(RE2Mock);

        const result = regexValidatorNode('test-regex');
        expect(RE2Spy).toHaveBeenCalledWith('test-regex', 'u', expect.any(Number));
        await expect(result).rejects.toThrow('Invalid regex');
    });
});
