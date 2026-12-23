/**
 * @file Start of the text after a line terminator.
 */

/**
 * Character code of the line feed.
 */
const CHAR_LINE_FEED = 0x0a;

/**
 * Character code of the carriage return.
 */
const CHAR_CARRIAGE_RETURN = 0x0d;

/**
 * Skips the line terminator at an offset. CRLF is one terminator. A terminator
 * at the end of the text starts no new line, so there is a next line only if
 * the returned offset is lower than the length of the text.
 *
 * @param source Source text.
 * @param at Offset of the terminator.
 *
 * @returns Offset after the terminator, or `at` if no terminator starts there.
 */
export const skipLineBreak = (source: string, at: number): number => {
    const code = source.charCodeAt(at);

    if (code === CHAR_LINE_FEED) {
        return at + 1;
    }

    if (code === CHAR_CARRIAGE_RETURN) {
        return source.charCodeAt(at + 1) === CHAR_LINE_FEED ? at + 2 : at + 1;
    }

    return at;
};
