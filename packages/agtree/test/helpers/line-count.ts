import { findLineEnd } from '../../src/utils/lines/find-line-end';
import { firstLineStart } from '../../src/utils/lines/first-line-start';
import { skipLineBreak } from '../../src/utils/lines/skip-line-break';

/**
 * Counts the lines of a text. An empty text and a text with only a byte order
 * mark have none.
 *
 * @param text Text to count the lines of.
 *
 * @returns Number of lines.
 */
export function countLines(text: string): number {
    let lines = 0;
    let start = firstLineStart(text);
    while (start < text.length) {
        lines += 1;
        start = skipLineBreak(text, findLineEnd(text, start));
    }
    return lines;
}
