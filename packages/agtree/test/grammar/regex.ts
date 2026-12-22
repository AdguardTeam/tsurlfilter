import fc from 'fast-check';

import { SeededRandom } from '../fuzz/random';

/**
 * Fast-check regex values used only by the lenient grammar family.
 */
export class RegexValues {
    /**
     * Small regular-expression fragment arbitrary.
     */
    private static readonly fragment = fc.array(
        fc.constantFrom('x', 'y', 'z', 'a', '0', '.', '\\d', '[a-z]'),
        { minLength: 1, maxLength: 4 },
    ).map((parts) => parts.join(''));

    /**
     * Regex arbitrary with two deliberately unescaped commas.
     */
    public static readonly arbitrary = fc.tuple(
        RegexValues.fragment,
        RegexValues.fragment,
        RegexValues.fragment,
    ).map(([left, middle, right]) => `/${left},${middle},${right}/`);

    /**
     * Generates one deterministic regex value.
     *
     * @param seed Run seed.
     * @param index Case index.
     *
     * @returns Regex literal text.
     */
    public static make(seed: number, index: number): string {
        if (index === 0) {
            return '/x,y,z/';
        }
        return fc.sample(RegexValues.arbitrary, {
            seed: SeededRandom.hash(seed, index),
            numRuns: 1,
        })[0];
    }

    /**
     * Uses fast-check to shrink a failing regex property.
     *
     * @param seed Run seed.
     * @param predicate Property that returns false for a defect.
     * @param numRuns Maximum generated values.
     *
     * @returns Shrunk counterexample, or `null` when the property passes.
     */
    public static shrink(seed: number, predicate: (value: string) => boolean, numRuns = 1000): string | null {
        const result = fc.check(fc.property(RegexValues.arbitrary, predicate), { seed, numRuns });
        return result.failed ? result.counterexample?.[0] ?? null : null;
    }
}
