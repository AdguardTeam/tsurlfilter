import { describe, expect, it } from 'vitest';

import { copyString } from '../../src/utils/copy-string';

describe('copyString', () => {
    it.each(['', '||a.com^', 'ő \uD83D\uDE00 \uD83D'])('keeps the characters of %j', (str) => {
        expect(copyString(str)).toBe(str);
    });
});
