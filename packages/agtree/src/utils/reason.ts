/**
 * @file Utilities for the `$reason` modifier value.
 */

import {
    BACKSLASH,
    CR,
    DOUBLE_QUOTE,
    FF,
    LF,
    TAB,
} from './constants';

/**
 * Length of a `\uXXXX` escape sequence without the leading reverse solidus.
 */
const UNICODE_ESCAPE_LENGTH = 5;

/**
 * Start index of the hexadecimal part in a `\uXXXX` escape sequence.
 */
const UNICODE_HEX_START = 2;

/**
 * Number of hexadecimal digits in a `\uXXXX` escape sequence.
 */
const UNICODE_HEX_LENGTH = 4;

/**
 * Checks whether a character is a hexadecimal digit.
 *
 * @param char Character to check.
 *
 * @returns True if the character is a hexadecimal digit, false otherwise.
 */
const isHexDigit = (char: string): boolean => /^[0-9a-fA-F]$/.test(char);

/**
 * Utilities for the `$reason` modifier value.
 *
 * The value may be unquoted or wrapped in double quotes. Inside a quoted
 * value, JSON-style escape sequences are unescaped, like in CoreLibs.
 *
 * @see {@link https://adguard.app/kb/general/ad-filtering/create-own-filters/#reason-modifier}
 */
export class ReasonUtils {
    /**
     * Parses the raw `$reason` modifier value.
     *
     * Removes surrounding double quotes, if any, and unescapes JSON-style
     * escape sequences.
     *
     * @param rawValue Raw modifier value, as written in the rule.
     *
     * @returns Unescaped reason text.
     */
    public static parseValue(rawValue: string): string {
        let value = rawValue;

        if (
            value.length >= 2
            && value.startsWith(DOUBLE_QUOTE)
            && value.endsWith(DOUBLE_QUOTE)
        ) {
            value = value.slice(1, -1);
        }

        return ReasonUtils.unescape(value);
    }

    /**
     * Unescapes JSON-style escape sequences in a string.
     *
     * Supported sequences are `\"`, `\\`, `\/`, `\b`, `\f`, `\n`, `\r`,
     * `\t` and `\uXXXX`. An unknown or incomplete sequence is kept as written.
     *
     * @param value String to unescape.
     *
     * @returns Unescaped string.
     */
    public static unescape(value: string): string {
        let result = '';

        for (let i = 0; i < value.length; i += 1) {
            const char = value[i];

            if (char !== BACKSLASH || i + 1 >= value.length) {
                result += char;
                continue;
            }

            const nextChar = value[i + 1];

            switch (nextChar) {
                case DOUBLE_QUOTE:
                case BACKSLASH:
                case '/':
                    result += nextChar;
                    i += 1;
                    break;
                case 'b':
                    result += '\b';
                    i += 1;
                    break;
                case 'f':
                    result += FF;
                    i += 1;
                    break;
                case 'n':
                    result += LF;
                    i += 1;
                    break;
                case 'r':
                    result += CR;
                    i += 1;
                    break;
                case 't':
                    result += TAB;
                    i += 1;
                    break;
                case 'u': {
                    const hex = value.slice(i + UNICODE_HEX_START, i + UNICODE_ESCAPE_LENGTH + 1);
                    const isValidUnicodeEscape = hex.length === UNICODE_HEX_LENGTH
                        && [...hex].every(isHexDigit);

                    if (isValidUnicodeEscape) {
                        result += String.fromCharCode(Number.parseInt(hex, 16));
                        i += UNICODE_ESCAPE_LENGTH;
                    } else {
                        result += char;
                    }
                    break;
                }
                default:
                    result += char;
            }
        }

        return result;
    }
}
