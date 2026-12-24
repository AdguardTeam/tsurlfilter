/**
 * @file Reader of the text arguments of uBO operators.
 */

import {
    DOUBLE_QUOTE,
    EMPTY,
    ESCAPE_CHARACTER,
    SINGLE_QUOTE,
} from '../../utils/constants';

/**
 * Reads the text arguments of uBO operators, e.g. of `:has-text()` and
 * `:matches-path()`.
 */
export class UboTextArgument {
    /**
     * Unquotes an argument the same way uBlock's `unquoteString()` does. White
     * space at the ends is not trimmed.
     *
     * @param argument Raw argument of the operator.
     *
     * @returns Unquoted text, or `null` if uBlock rejects the argument.
     */
    public static unquote(argument: string): string | null {
        if (argument === EMPTY) {
            return null;
        }

        const quote = argument.charAt(0);
        if (quote !== DOUBLE_QUOTE && quote !== SINGLE_QUOTE) {
            return argument;
        }

        let result = EMPTY;
        let index = 1;
        let isClosed = false;

        for (; index < argument.length; index += 1) {
            const char = argument.charAt(index);

            if (char === quote) {
                index += 1;
                isClosed = true;
                break;
            }

            if (char === ESCAPE_CHARACTER) {
                index += 1;

                if (index === argument.length) {
                    break;
                }

                const nextChar = argument.charAt(index);

                if (nextChar !== ESCAPE_CHARACTER && nextChar !== quote) {
                    result += ESCAPE_CHARACTER;
                }

                result += nextChar;
                continue;
            }

            result += char;
        }

        return isClosed && index === argument.length ? result : null;
    }
}
