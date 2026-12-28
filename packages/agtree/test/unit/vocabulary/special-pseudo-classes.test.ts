import { expect, test } from 'vitest';

import { SPECIAL_PSEUDO_CLASS_NAMES } from '../../../src/vocabulary/special-pseudo-classes';

test('SPECIAL_PSEUDO_CLASS_NAMES has plain strings', () => {
    // It is a type error if an item of the list is a member of an enum
    const names: (typeof SPECIAL_PSEUDO_CLASS_NAMES)[number][] = ['contains', '-abp-contains', 'has-text'];

    expect(SPECIAL_PSEUDO_CLASS_NAMES).toEqual(names);
});
