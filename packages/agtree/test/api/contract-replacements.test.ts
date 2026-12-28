import { describe, expect, it } from 'vitest';

import { CONTRACT_FILES, type ContractEntry } from './contract-entries';
import { ContractModel } from './contract-model';
import { REPLACED_SYMBOLS } from './contract-replacements';

describe('symbols that 6.0.0 replaces', () => {
    const contractNames = new Set(Object.keys(CONTRACT_FILES).flatMap((entry) => (
        [...ContractModel.load().getExports(entry as ContractEntry).keys()]
    )));

    it('lists every symbol once, in order', () => {
        const symbols = REPLACED_SYMBOLS.map(({ symbol }) => symbol);

        expect(symbols).toEqual([...new Set(symbols)].sort());
    });

    it.each(REPLACED_SYMBOLS)('$symbol has a replacement or a reason', ({ replacements, note, consumers }) => {
        expect(replacements.filter((name) => !contractNames.has(name))).toEqual([]);
        expect(replacements).toEqual([...replacements].sort());
        expect(consumers).not.toHaveLength(0);
        expect(replacements.length > 0 || note !== undefined).toBe(true);
    });
});
