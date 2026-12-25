import { describe, expect, test } from 'vitest';

import { UboTextArgument } from '../../../src/converter/cosmetic/ubo-text-argument';

describe('UboTextArgument', () => {
    test.each<[string, string | null]>([
        ['', null],
        ['a', 'a'],
        [' a"', ' a"'],
        ['""', ''],
        ['"a"', 'a'],
        ["'a\"'", 'a"'],
        [String.raw`"a\"b"`, 'a"b'],
        [String.raw`"a\\"`, 'a\\'],
        [String.raw`"a\d"`, String.raw`a\d`],
        [String.raw`"a\"`, null],
        ['"a\\', null],
        ['"a', null],
        ['"a"b', null],
    ])('reads %j as %j', (argument, expected) => {
        expect(UboTextArgument.unquote(argument)).toBe(expected);
    });
});
