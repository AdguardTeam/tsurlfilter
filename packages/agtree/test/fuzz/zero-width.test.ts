import { expect, it } from 'vitest';

import { runZeroWidthChecks } from './zero-width';

it('[fuzz] zero-width component and specialized ranges', () => {
    expect(runZeroWidthChecks().differences('fuzz:zero-width:')).toEqual([]);
});
