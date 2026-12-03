import { describe, expect, it } from 'vitest';

import { regexValidatorNode } from '../../../src/re2-regexp/regex-validator-node';

describe('regexValidatorNode with the real RE2', () => {
    /**
     * The loops below take a few seconds on a loaded CI runner, which is close
     * to the default timeout.
     */
    const TEST_TIMEOUT_MS = 30000;

    it('validates more regexps than fit into the WASM memory at once', async () => {
        /**
         * A long group name makes every regexp take about 13 KB of the 16 MB
         * WASM memory of `@adguard/re2-wasm`, so about 1300 regexps fill it
         * when validated regexps are not freed.
         */
        const GROUP_NAME = 'n'.repeat(4000);
        const REGEXPS_COUNT = 2500;

        let validated = 0;

        for (let i = 0; i < REGEXPS_COUNT; i += 1) {
            // eslint-disable-next-line no-await-in-loop
            await regexValidatorNode(`(?<${GROUP_NAME}>a)${i}`);
            validated += 1;
        }

        expect(validated).toBe(REGEXPS_COUNT);
    }, TEST_TIMEOUT_MS);

    it('rejects more invalid regexps than fit into the WASM memory at once', async () => {
        /**
         * About 15000 rejected regexps fill the WASM memory when
         * `@adguard/re2-wasm` does not free them.
         */
        const REGEXPS_COUNT = 20000;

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
    }, TEST_TIMEOUT_MS);
});
