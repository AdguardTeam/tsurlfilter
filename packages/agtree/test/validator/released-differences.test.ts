import { describe, expect, test } from 'vitest';

import { parseModifier } from '../../src/ast-utils/parsing';
import { Platform } from '../../src/compatibility-tables';
import { modifierValidator } from '../../src/validator';

describe('modifier validation differences from released versions', () => {
    test('accepts a regular expression in the $domain value', () => {
        const modifier = parseModifier(String.raw`domain=/^ads\d+\.example\.com$/|example.org`);

        expect(modifierValidator.validate([Platform.AdgOsWindows], modifier).valid).toBe(true);
    });

    test.each([
        ['redirect', 'noopjs'],
        ['redirect', 'noopjs:10'],
        ['redirect-rule', 'nooptext'],
        ['redirect', 'noopmp3-0.1s'],
        ['redirect', 'noopmp4-1s'],
    ])('accepts the uBlock Origin alias in $%s=%s', (name, value) => {
        const result = modifierValidator.validate([Platform.UboExtFirefox], parseModifier(`${name}=${value}`));

        expect(result.valid).toBe(true);
    });

    describe('known uBlock Origin data defects', () => {
        /**
         * Validates a modifier for uBlock Origin in Firefox.
         *
         * @param rawModifier Raw modifier text.
         * @param isException Whether the rule is an exception.
         *
         * @returns Whether the modifier is valid.
         */
        const isValid = (rawModifier: string, isException = false): boolean => (
            modifierValidator.validate([Platform.UboExtFirefox], parseModifier(rawModifier), isException).valid
        );

        test.fails('[library-defect] accepts a blocking $removeparam without a value', () => {
            expect(isValid('removeparam')).toBe(true);
        });

        test.fails('[library-defect] accepts $popunder in an exception', () => {
            expect(isValid('popunder', true)).toBe(true);
        });

        test.fails('[library-defect] accepts a $csp directive without a value', () => {
            expect(isValid('csp=frame-src')).toBe(true);
        });

        test.fails('[library-defect] accepts $redirect-rule without a value in an exception', () => {
            expect(isValid('redirect-rule', true)).toBe(true);
        });

        test.fails.each([
            'requestheader=Cookie:*example*',
            'uritransform=/a/b/',
        ])('[library-defect] knows the modifier in %s', (rawModifier) => {
            expect(isValid(rawModifier)).toBe(true);
        });

        test.fails.each([
            'urlskip=?url',
            'urlskip=?url -base64',
        ])('[library-defect] accepts the steps of %s', (rawModifier) => {
            expect(isValid(rawModifier)).toBe(true);
        });

        test.fails('[library-defect] accepts JavaScript flags of $replace', () => {
            expect(isValid('replace=/a/b/s')).toBe(true);
        });
    });
});
