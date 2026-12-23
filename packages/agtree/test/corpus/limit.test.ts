import { expect, it } from 'vitest';

import { CorpusOption } from './options';
import { runCorpus } from './run-corpus';

it('does not report the skipped cases of a limited run', async () => {
    const result = await runCorpus(CorpusOption.Default, 20);

    expect(result.cases).toBe(20);
    expect(result.rejectionDifferences).toEqual([]);
    expect(result.countDifferences).toEqual([]);
});
