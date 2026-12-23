import { describe, expect, it } from 'vitest';

import { Tokenizer } from '../../src/tokenizer/tokenizer';

import knownSignatures from './known-signatures.json';
import { GrammarGenerator } from './models';
import { runGrammar } from './run-grammar';
import { GrammarFamily } from './types';

describe('grammar generator shapes', () => {
    it('covers the required patterns, modifiers, and kinds', () => {
        expect(GrammarGenerator.shapeCounts()).toMatchObject({
            networkPatterns: 12,
            networkModifiers: 75,
            commentKinds: 11,
        });
        expect(GrammarGenerator.shapeCounts().cosmeticKinds).toBeGreaterThanOrEqual(14);
        const large = GrammarGenerator.make(GrammarFamily.LargeBody, 1, 0);
        const tokenizer = new Tokenizer(2048);
        tokenizer.setSource(large.text, 0);
        expect(tokenizer.eof()).toBe(true);
        expect(tokenizer.tokenCount).toBeGreaterThan(1024);
    });
});

it('[grammar] 5000 fixed cases per family', { timeout: 300_000 }, () => {
    const result = runGrammar({ seed: 1, cases: 5000 });
    expect(result.cases).toBe(35_000);
    for (const family of Object.values(GrammarFamily)) {
        if (family === GrammarFamily.CrossFamily) {
            continue;
        }
        expect(result.coverage[family]).toEqual(expect.arrayContaining(GrammarGenerator.variants(family)));
    }
    expect(result.counts.differences('grammar:')).toEqual([]);
    expect(result.signatures.map((record) => record.signature)).toEqual(knownSignatures);
});
