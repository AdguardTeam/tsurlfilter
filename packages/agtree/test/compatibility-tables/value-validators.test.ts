import { describe, expect, it } from 'vitest';

import { validate } from '../../src/compatibility-tables/validators';
import { ValidationContext } from '../../src/compatibility-tables/validators/types';

/**
 * Checks a value with a registered validator.
 *
 * @param name Validator name, as in `value_format` of the compatibility data.
 * @param value Modifier value.
 *
 * @returns Whether the value is valid.
 */
const isValid = (name: string, value: string): boolean => {
    const context = new ValidationContext();
    validate(name, value, context);
    return context.valid;
};

describe('pipe_separated_extensions', () => {
    it.each([
        'Name',
        "'First name'|\"Second (Beta)\"",
        '~"First name"|~"Second name"',
        String.raw`"a \"b\"\, c \| d"`,
    ])('accepts %s', (value) => {
        expect(isValid('pipe_separated_extensions', value)).toBe(true);
    });

    it.each(['~A|B', "'A''B'", "'A", 'A"B"', "''", 'A|', '|A', '~'])('rejects %s', (value) => {
        expect(isValid('pipe_separated_extensions', value)).toBe(false);
    });
});

describe('urlskip_value', () => {
    it.each([
        '?url',
        '&1',
        '#',
        '/x=(.+)/',
        '?u ?v +https -base64 -safebase64 -uricomponent -blocked',
    ])('accepts %s', (value) => {
        expect(isValid('urlskip_value', value)).toBe(true);
    });

    it.each(['url', '&0', '-unknown', '/(/'])('rejects %s', (value) => {
        expect(isValid('urlskip_value', value)).toBe(false);
    });
});
