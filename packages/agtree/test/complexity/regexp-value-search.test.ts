import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { measureOperations } from '../setup/measure-operations';

const SIZE = 10_000;
const TEXT = 'a'.repeat(SIZE);

/**
 * Counts the steps that the parser needs for a rule.
 *
 * @param rule Rule text.
 * @param previousRule Rule that the same parser reads before.
 *
 * @returns Number of steps.
 */
function countSteps(rule: string, previousRule?: string): number {
    const parser = new RuleParserPipeline();
    if (previousRule !== undefined) {
        parser.parse(previousRule);
    }
    return measureOperations(() => parser.parse(rule), false);
}

describe('search for the regexp values of a network rule', () => {
    test.each([
        ['/', '/$script,domain=example.com'],
        ['@@/', '/$script'],
        ['/', '/i$script'],
    ])('does not read the pattern of %s…%s again', (start, end) => {
        // The only difference is a second `$`, which cannot be the separator
        const difference = countSteps(`${start}${TEXT}$${end}`) - countSteps(`${start}${TEXT}${end}`);

        expect(difference).toBeLessThan(SIZE / 10);
    });

    test('ignores the tokens of the previous rule', () => {
        const rule = `/${TEXT}$/$script`;

        expect(countSteps(rule, '/a/b/c/d/e/f/g/h/')).toBeLessThan(countSteps(rule) + SIZE / 10);
    });

    test('reads the pattern again if a `/` follows the last `$`', () => {
        const difference = countSteps(`/${TEXT}$/$path=/a/`) - countSteps(`/${TEXT}/$path=/a/`);

        expect(difference).toBeGreaterThanOrEqual(SIZE);
    });
});
