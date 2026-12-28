/**
 * @file Lines of a text for tests.
 *
 * The code here does not use the line helpers of `src/shared/lines`, so a test
 * that compares with it can find a defect in them.
 */

/**
 * Finds the lines of a text. LF, CRLF and a lone CR end a line. A byte order
 * mark at the start of the text belongs to no line, and a line break at the end
 * starts no new line.
 *
 * @param text Text to split.
 *
 * @returns Start and end offset of every line.
 */
export function linesOf(text: string): [number, number][] {
    const lines: [number, number][] = [];
    let start = text.startsWith('\uFEFF') ? 1 : 0;

    for (const lineBreak of text.matchAll(/\r\n|\r|\n/g)) {
        lines.push([start, lineBreak.index]);
        start = lineBreak.index + lineBreak[0].length;
    }

    if (start < text.length) {
        lines.push([start, text.length]);
    }

    return lines;
}
