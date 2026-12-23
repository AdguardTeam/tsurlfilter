/**
 * @file End of a line.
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
 * Finds the end of a line. LF, CRLF and a lone CR end a line, and nothing else:
 * a form feed, a vertical tab, NEL, U+2028 and U+2029 are characters of the
 * line.
 *
 * @param source Source text.
 * @param from Offset to search from.
 *
 * @returns Offset of the next line terminator at or after `from`, or the length
 * of the text if there is none.
 */
export const findLineEnd = (source: string, from: number): number => {
    const { length } = source;

    for (let i = from; i < length; i += 1) {
        const code = source.charCodeAt(i);
        if (code === CHAR_LINE_FEED || code === CHAR_CARRIAGE_RETURN) {
            return i;
        }
    }

    return length;
};
