import { describe, expect, it } from 'vitest';

import { SeparatorFinder } from '../../../src/structural/network/separator-finder';
import { measureNativeSearches } from '../../setup/measure-operations';

describe('SeparatorFinder', () => {
    it.each(['$', '#'])('finds a %s only inside the range', (char) => {
        const source = `ab${char}cd`;

        expect(new SeparatorFinder(source).isInRange(0, 2)).toBe(false);
        expect(new SeparatorFinder(source).isInRange(0, 3)).toBe(true);
        expect(new SeparatorFinder(source).isInRange(2, 3)).toBe(true);
        expect(new SeparatorFinder(source).isInRange(3, 5)).toBe(false);
    });

    it('gives the same result as a search in every line', () => {
        const lines = ['a', 'b$', 'c', '#d', '', 'e#$', '$f#', 'g', 'h'];
        const finder = new SeparatorFinder(lines.join('\n'));
        let start = 0;

        for (const line of lines) {
            expect(finder.isInRange(start, start + line.length), line).toBe(/[$#]/.test(line));
            start += line.length + 1;
        }
    });

    it('does not search the rest of the list for every line', () => {
        const line = '||example.com^\n';
        const source = line.repeat(1000);
        const finder = new SeparatorFinder(source);

        const count = measureNativeSearches(() => {
            for (let start = 0; start < source.length; start += line.length) {
                finder.isInRange(start, start + line.length - 1);
            }
        });

        // At most one search for the `$` and one for the `#`
        expect(count).toBeLessThanOrEqual(2 * source.length);
    });
});
