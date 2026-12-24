/**
 * @file Finds CSS comments. The tokenizer does not know them, and all the code
 * that reads CSS needs the same answer.
 */

import { CHAR_ASTERISK, CHAR_SLASH } from './char-codes';

/**
 * Finds the end of a CSS comment. A backslash has no special meaning in a
 * comment.
 *
 * @param text CSS text.
 * @param offset Offset where the comment can start.
 * @param end Exclusive end of the text.
 *
 * @returns Offset after the closing `*` and `/`, `end` if the comment is not
 * closed, or `offset` if no comment starts there.
 */
export function findCssCommentEnd(text: string, offset: number, end: number): number {
    if (
        offset + 1 >= end
        || text.charCodeAt(offset) !== CHAR_SLASH
        || text.charCodeAt(offset + 1) !== CHAR_ASTERISK
    ) {
        return offset;
    }

    for (let i = offset + 3; i < end; i += 1) {
        if (text.charCodeAt(i) === CHAR_SLASH && text.charCodeAt(i - 1) === CHAR_ASTERISK) {
            return i + 1;
        }
    }

    return end;
}

/**
 * Checks whether the end that {@link findCssCommentEnd} found is a closing `*`
 * and `/`, and not only the end of the text.
 *
 * @param text CSS text.
 * @param offset Offset where the comment starts.
 * @param commentEnd Offset after the comment.
 *
 * @returns Whether the comment is closed.
 */
export function isCssCommentClosed(text: string, offset: number, commentEnd: number): boolean {
    return commentEnd - offset >= 4
        && text.charCodeAt(commentEnd - 1) === CHAR_SLASH
        && text.charCodeAt(commentEnd - 2) === CHAR_ASTERISK;
}
