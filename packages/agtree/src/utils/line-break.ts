/**
 * @file Line-break scanning shared by the converter and the filter-list
 * scanner, so the line-break policy has a single owner. Two policies live
 * here: the converter's ({@link findNextLineBreak}, LF/CRLF/CR only) and the
 * tokenizer-aligned one ({@link LineBreakFinder}, which also treats form feed
 * as a line break).
 */

import {
    CR,
    CRLF,
    FF,
    LF,
} from './constants';

/**
 * Finds the next line break at or after `offset`.
 *
 * Recognizes LF (`\n`), CRLF (`\r\n`), and a lone CR (`\r`). Form feed is
 * intentionally NOT treated as a line break in v5 (the legacy scanner did).
 *
 * @param source Source text.
 * @param offset Start offset.
 *
 * @returns Tuple of the line-break index and its length (0 length at EOF).
 */
export function findNextLineBreak(source: string, offset: number): [index: number, length: number] {
    const { length } = source;
    for (let i = offset; i < length; i += 1) {
        const c = source.charCodeAt(i);
        // Line feed (`\n`).
        if (c === 0x0a) {
            return [i, 1];
        }
        // Carriage return (`\r`), either CRLF (length 2) or a lone CR (length 1).
        if (c === 0x0d) {
            return [i, i + 1 < length && source.charCodeAt(i + 1) === 0x0a ? 2 : 1];
        }
    }
    return [length, 0];
}

/**
 * Returns the length of the line break that starts at `index`.
 *
 * @param source Source text.
 * @param index Index of a line break character.
 *
 * @returns `2` for CRLF, otherwise `1`.
 */
export function lineBreakLength(source: string, index: number): number {
    return source.startsWith(CRLF, index) ? CRLF.length : 1;
}

/**
 * Finds line breaks as the tokenizer sees them: LF, CRLF, lone CR and form feed.
 *
 * It remembers the next position of every line break character, so a character
 * that the source does not contain is searched only once.
 */
export class LineBreakFinder {
    /**
     * Next index of LF at or after the last searched offset.
     */
    private lf = -1;

    /**
     * Next index of CR at or after the last searched offset.
     */
    private cr = -1;

    /**
     * Next index of FF at or after the last searched offset.
     */
    private ff = -1;

    /**
     * Creates a finder for one source text.
     *
     * @param source Source text.
     */
    constructor(private readonly source: string) {}

    /**
     * Finds the next line break.
     *
     * @param offset Offset to search from. It must not be lower than in the previous call.
     *
     * @returns Index of the line break, or the source length if there is none.
     */
    public find(offset: number): number {
        if (this.lf < offset) {
            this.lf = this.indexOf(LF, offset);
        }
        if (this.cr < offset) {
            this.cr = this.indexOf(CR, offset);
        }
        if (this.ff < offset) {
            this.ff = this.indexOf(FF, offset);
        }
        return Math.min(this.lf, this.cr, this.ff);
    }

    /**
     * Finds the next index of a character.
     *
     * @param character Character to find.
     * @param offset Offset to search from.
     *
     * @returns Index of the character, or the source length if there is none.
     */
    private indexOf(character: string, offset: number): number {
        const index = this.source.indexOf(character, offset);
        return index === -1 ? this.source.length : index;
    }
}
