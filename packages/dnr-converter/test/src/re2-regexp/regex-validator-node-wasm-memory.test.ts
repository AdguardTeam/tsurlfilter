import { describe, expect, it } from 'vitest';

import { regexValidatorNode } from '../../../src/re2-regexp/regex-validator-node';

describe('regexValidatorNode with the real RE2', () => {
    /**
     * More regexps than fit into the WASM memory of `@adguard/re2-wasm` when
     * validated regexps are not freed.
     */
    const REGEXPS_COUNT = 20000;

    it('validates more regexps than fit into the WASM memory at once', async () => {
        let validated = 0;

        for (let i = 0; i < REGEXPS_COUNT; i += 1) {
            // eslint-disable-next-line no-await-in-loop
            await regexValidatorNode(`^https?://example${i}\\.org/(?<name>[a-z]+)`);
            validated += 1;
        }

        expect(validated).toBe(REGEXPS_COUNT);
    });

    it('rejects more invalid regexps than fit into the WASM memory at once', async () => {
        let syntaxErrors = 0;

        for (let i = 0; i < REGEXPS_COUNT; i += 1) {
            try {
                // eslint-disable-next-line no-await-in-loop
                await regexValidatorNode(`example${i}(a)\\1`);
            } catch (e) {
                if (e instanceof SyntaxError) {
                    syntaxErrors += 1;
                }
            }
        }

        expect(syntaxErrors).toBe(REGEXPS_COUNT);
    });
});
