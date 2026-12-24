/**
 * @file Versions of adblock agents, e.g. `2.0` in `[Adblock Plus 2.0]`.
 *
 * There are no regexps here, because the JavaScript engine remembers the last
 * string that a regexp matched. This would keep the text of the whole filter list
 * in memory.
 */

import {
    CHAR_DOT,
    CHAR_HYPHEN,
    CHAR_LOWER_A,
    CHAR_LOWER_Z,
    CHAR_NINE,
    CHAR_PLUS_SIGN,
    CHAR_SPACE,
    CHAR_TAB,
    CHAR_UNDERSCORE,
    CHAR_ZERO,
} from '../../tokenizer/char-codes';

/**
 * The bit that differs between the cases of an ASCII letter.
 */
const CASE_BIT = 0x20;

/**
 * Smallest and largest count of the numbers in a version. A
 * {@link https://semver.org semantic version} has three, but `Adblock Plus 2.0`
 * and `uBlock Origin 1.0.15.0` are allowed too.
 */
const MIN_NUMBER_COUNT = 2;
const MAX_NUMBER_COUNT = 4;

/**
 * Checks whether a character is a digit.
 *
 * @param code Character code.
 *
 * @returns Whether the character is an ASCII digit.
 */
const isDigit = (code: number): boolean => code >= CHAR_ZERO && code <= CHAR_NINE;

/**
 * Checks whether a character can stand in an identifier of a version.
 *
 * @param code Character code.
 *
 * @returns Whether the character is an ASCII letter, a digit or `-`.
 */
const isIdentifierCharacter = (code: number): boolean => isDigit(code)
    || code === CHAR_HYPHEN
    // eslint-disable-next-line no-bitwise
    || ((code | CASE_BIT) >= CHAR_LOWER_A && (code | CASE_BIT) <= CHAR_LOWER_Z);

/**
 * Checks whether a character belongs to a word.
 *
 * @param code Character code.
 *
 * @returns Whether the character is an ASCII letter, a digit or `_`.
 */
const isWordCharacter = (code: number): boolean => code === CHAR_UNDERSCORE
    || (code !== CHAR_HYPHEN && isIdentifierCharacter(code));

/**
 * Finds the end of a run of digits.
 *
 * @param source Source text.
 * @param start Start of the run.
 * @param end Exclusive end of the text to read.
 *
 * @returns Exclusive end of the run. It is `start` if there is no digit.
 */
const skipDigits = (source: string, start: number, end: number): number => {
    let i = start;
    while (i < end && isDigit(source.charCodeAt(i))) {
        i += 1;
    }
    return i;
};

/**
 * Finds the end of identifiers with dots between them, e.g. `beta.1`.
 *
 * @param source Source text.
 * @param start Start of the first identifier.
 * @param end Exclusive end of the text to read.
 * @param allowLeadingZero Whether an identifier of digits can start with a `0`.
 *
 * @returns Exclusive end of the identifiers, or `-1` if one of them is not valid.
 */
const skipIdentifiers = (source: string, start: number, end: number, allowLeadingZero: boolean): number => {
    let i = start;
    for (;;) {
        const identifierStart = i;
        while (i < end && isIdentifierCharacter(source.charCodeAt(i))) {
            i += 1;
        }
        const hasLeadingZero = i - identifierStart > 1
            && source.charCodeAt(identifierStart) === CHAR_ZERO
            && skipDigits(source, identifierStart, i) === i;
        if (i === identifierStart || (hasLeadingZero && !allowLeadingZero)) {
            return -1;
        }
        if (i >= end || source.charCodeAt(i) !== CHAR_DOT) {
            return i;
        }
        i += 1;
    }
};

/**
 * Checks whether a text is the version of an agent, e.g. `1.0.15.0` or
 * `1.2-beta.1`.
 *
 * @param source Source text.
 * @param start Start of the text.
 * @param end Exclusive end of the text.
 *
 * @returns Whether the whole text is a version.
 */
export function isAgentVersion(source: string, start: number, end: number): boolean {
    let i = start;
    let count = 0;

    for (;;) {
        const numberEnd = skipDigits(source, i, end);
        if (numberEnd === i || (numberEnd - i > 1 && source.charCodeAt(i) === CHAR_ZERO)) {
            return false;
        }
        i = numberEnd;
        count += 1;
        if (count === MAX_NUMBER_COUNT || i >= end || source.charCodeAt(i) !== CHAR_DOT) {
            break;
        }
        i += 1;
    }

    if (count < MIN_NUMBER_COUNT) {
        return false;
    }

    if (i < end && source.charCodeAt(i) === CHAR_HYPHEN) {
        i = skipIdentifiers(source, i + 1, end, false);
    }

    if (i !== -1 && i < end && source.charCodeAt(i) === CHAR_PLUS_SIGN) {
        i = skipIdentifiers(source, i + 1, end, true);
    }

    return i === end;
}

/**
 * Counts the words that have a version in them, such as `2.0,`.
 *
 * @param source Source text.
 * @param start Start of the agent.
 * @param end Exclusive end of the agent.
 *
 * @returns Number of the words.
 */
export function countVersionWords(source: string, start: number, end: number): number {
    let count = 0;
    let isCounted = false;
    let canStart = true;

    for (let i = start; i < end; i += 1) {
        const code = source.charCodeAt(i);

        if (code === CHAR_SPACE || code === CHAR_TAB) {
            isCounted = false;
            canStart = true;
        } else if (canStart && !isCounted && isDigit(code)) {
            // Digits, a dot and digits, and no letter after them
            const numberEnd = skipDigits(source, i, end);
            const nextStart = numberEnd + 1;
            const nextEnd = numberEnd < end && source.charCodeAt(numberEnd) === CHAR_DOT
                ? skipDigits(source, nextStart, end)
                : nextStart;
            if (nextEnd > nextStart && (nextEnd === end || !isWordCharacter(source.charCodeAt(nextEnd)))) {
                count += 1;
                isCounted = true;
            }
            canStart = false;
            i = numberEnd - 1;
        } else {
            canStart = !isWordCharacter(code);
        }
    }

    return count;
}
