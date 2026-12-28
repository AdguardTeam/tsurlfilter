import { expect, test } from 'vitest';

import { ModifierId } from '../../src/vocabulary/generated/modifiers';
import { checkCombination } from '../../src/vocabulary/modifiers';
import { ProductCode } from '../../src/vocabulary/products';
import { CombinationCheck } from '../../src/vocabulary/verdicts';
import { growthExponents, measureOperations } from '../setup/measure-operations';

const MODIFIERS = Object.values(ModifierId);

/**
 * Lists of modifiers. Adblock Plus accepts all modifiers together, so no problem ends the search.
 */
const LISTS: Readonly<Record<string, (index: number, count: number) => ModifierId>> = {
    'all modifiers in turn': (index) => MODIFIERS[index % MODIFIERS.length],
    'every modifier many times in a row': (index, count) => MODIFIERS[Math.floor((index / count) * MODIFIERS.length)],
};

test.each(Object.entries(LISTS))('checkCombination() needs a linear number of steps for %s', (_, getModifier) => {
    const countSteps = (count: number): number => {
        const ids = Int32Array.from({ length: count }, (item, index) => getModifier(index, count));
        const negated = Uint8Array.from({ length: count }, (item, index) => index % 2);
        const out = { first: 0, second: 0 };
        let verdict: CombinationCheck | undefined;

        const steps = measureOperations(() => {
            verdict = checkCombination(ids, negated, count, false, ProductCode.AbpExtChrome, out);
        }, false);
        expect(verdict).toBe(CombinationCheck.Ok);
        return steps;
    };
    const exponents = growthExponents([countSteps(1_500), countSteps(3_000), countSteps(6_000)]);

    expect(Math.max(...exponents)).toBeLessThan(1.3);
});
