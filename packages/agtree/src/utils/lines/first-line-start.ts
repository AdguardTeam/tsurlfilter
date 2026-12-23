/**
 * @file Start of the first line of a text.
 */

/**
 * Character code of the byte order mark.
 */
const CHAR_BOM = 0xfeff;

/**
 * Gets the offset where the first line starts. A leading byte order mark is not
 * part of the line, so an empty text and a text with only a byte order mark
 * have no lines.
 *
 * @param source Source text.
 *
 * @returns `1` if the text starts with a byte order mark, `0` otherwise.
 */
export const firstLineStart = (source: string): number => (source.charCodeAt(0) === CHAR_BOM ? 1 : 0);
