import { describe, expect, it } from 'vitest';

import {
    cosmeticSepStartIndex,
    cosmeticSepTokenCount,
    findCosmeticSeparator,
} from '../../../src/structural/cosmetic/separator';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);

/**
 * Finds the cosmetic separator of a rule.
 *
 * @param rule Rule text.
 *
 * @returns Separator text and token count, or `null` without a separator.
 */
function findSeparator(rule: string): { text: string; tokenCount: number } | null {
    tokenizer.setSource(rule);
    const packed = findCosmeticSeparator(tokenizer.types, tokenizer.tokenCount);
    if (packed === -1) {
        return null;
    }
    const index = cosmeticSepStartIndex(packed);
    const tokenCount = cosmeticSepTokenCount(packed);
    const start = index === 0 ? 0 : tokenizer.ends[index - 1];
    return { text: rule.slice(start, tokenizer.ends[index + tokenCount - 1]), tokenCount };
}

describe('packed cosmetic separator', () => {
    it.each([
        ['example.com##.ad', '##', 2],
        ['example.com#@#.ad', '#@#', 3],
        ['example.com#?#.ad', '#?#', 3],
        ['example.com#@?#.ad', '#@?#', 4],
        ['example.com#$#body { padding: 0; }', '#$#', 3],
        ['example.com#@$#body { padding: 0; }', '#@$#', 4],
        ['example.com#$?#.ad', '#$?#', 4],
        ['example.com#@$?#.ad', '#@$?#', 5],
        ['example.com#%#//scriptlet', '#%#', 3],
        ['example.com#@%#//scriptlet', '#@%#', 4],
        ['example.com$$script', '$$', 2],
        ['example.com$@$script', '$@$', 3],
    ])('packs the separator of %s', (rule, text, tokenCount) => {
        expect(findSeparator(rule)).toEqual({ text, tokenCount });
    });

    it.each(['||example.com^', '! comment', '# host comment'])('finds no separator in %s', (rule) => {
        expect(findSeparator(rule)).toBeNull();
    });
});
