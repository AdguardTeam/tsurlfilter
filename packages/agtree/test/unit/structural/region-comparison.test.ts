import { describe, expect, test } from 'vitest';

import { regionEqualsCI } from '../../../src/structural/context';

describe('regionEqualsCI()', () => {
    test.each<[string, string, number, number, string, boolean]>([
        ['the same text', 'media', 0, 5, 'media', true],
        ['upper case', 'MEDIA', 0, 5, 'media', true],
        ['a capital letter', 'Media', 0, 5, 'media', true],
        ['mixed case', 'mEdIa', 0, 5, 'media', true],
        ['a shorter region', 'med', 0, 3, 'media', false],
        ['a longer region', 'mediaX', 0, 6, 'media', false],
        ['other text of the same length', 'medic', 0, 5, 'media', false],
        ['an empty source and target', '', 0, 0, '', true],
        ['an empty region and target', 'a', 0, 0, '', true],
        ['an empty region and a non-empty target', '', 0, 0, 'a', false],
        ['accented letters, which are not folded', 'médía', 0, 5, 'media', false],
        ['a region inside the source', 'xxMEDIAyy', 2, 7, 'media', true],
        ['other text inside the source', 'xxMEDICyy', 2, 7, 'media', false],
        // Only the source is folded, so the target must be in lower case.
        ['an upper-case target', 'MEDIA', 0, 5, 'MEDIA', false],
    ])('compares %s: "%s" from %d to %d with "%s" is %s', (_, source, start, end, target, expected) => {
        expect(regionEqualsCI(source, start, end, target)).toBe(expected);
    });
});
