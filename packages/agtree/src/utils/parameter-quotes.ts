/**
 * @file Escapes of quotes in scriptlet parameters.
 */

import { EMPTY, ESCAPE_CHARACTER } from './constants';

/**
 * Escapes quotes as the scriptlet parsers read them: a quote is escaped if a
 * backslash stands directly before it, even if this backslash is escaped too.
 */
export class ParameterQuotes {
    /**
     * Escapes the unescaped quotes.
     *
     * @param value Value of a parameter.
     * @param quote Quote character.
     *
     * @returns Escaped value.
     */
    public static escape(value: string, quote: string): string {
        let result = EMPTY;
        let runStart = 0;

        // Copy the text between the quotes, so the time is linear
        for (let i = value.indexOf(quote); i !== -1; i = value.indexOf(quote, i + 1)) {
            if (value[i - 1] !== ESCAPE_CHARACTER) {
                result += value.slice(runStart, i) + ESCAPE_CHARACTER;
                runStart = i;
            }
        }

        return result + value.slice(runStart);
    }

    /**
     * Removes the backslash before the escaped quotes. A quote after two
     * backslashes keeps them, so {@link escape} gives the same text again.
     *
     * @param value Text between the quotes of a parameter.
     * @param quote Quote character.
     *
     * @returns Unescaped value.
     */
    public static unescape(value: string, quote: string): string {
        let result = EMPTY;
        let runStart = 0;

        // Copy the text between the escapes, so the time is linear
        for (let i = value.indexOf(quote, 1); i !== -1; i = value.indexOf(quote, i + 1)) {
            if (value[i - 1] === ESCAPE_CHARACTER && (i === 1 || value[i - 2] !== ESCAPE_CHARACTER)) {
                result += value.slice(runStart, i - 1);
                runStart = i;
            }
        }

        return result + value.slice(runStart);
    }
}
