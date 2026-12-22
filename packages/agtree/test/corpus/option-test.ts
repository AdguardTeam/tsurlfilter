import { expect, it } from 'vitest';

import type { CorpusOption } from './options';
import { runCorpus } from './run-corpus';

/**
 * Registers one committed-corpus option-set test.
 *
 * @param option Corpus option set.
 */
export function testCorpusOption(option: CorpusOption): void {
    it(`[corpus] ${option}`, { timeout: 300_000 }, async () => {
        const result = await runCorpus(option);
        expect(result.rejectionDifferences, `expected rejections for ${option}`).toEqual([]);
        expect(result.counts.differences(`:${option}/`), `invariant counts for ${option}`).toEqual([]);
        expect(result.cases).toBeGreaterThan(0);
        expect(result.accepted + result.rejected).toBe(result.cases);
    });
}
