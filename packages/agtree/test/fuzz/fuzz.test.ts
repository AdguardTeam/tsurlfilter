import { expect, it } from 'vitest';

import knownSignatures from './known-signatures.json';
import { runFuzz } from './run-fuzz';

it('[fuzz] 20000 fixed cases', { timeout: 300_000 }, async () => {
    const result = await runFuzz({ seed: 1, cases: 20_000 });
    expect(result.cases).toBe(20_000);
    expect(result.counts.differences('fuzz:random:')).toEqual([]);
    expect(result.signatures.map((record) => record.signature)).toEqual(knownSignatures);
});
