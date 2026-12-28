/**
 * @file Writes constants and comments of the generated source files.
 */

/**
 * Longest line of a source file.
 */
const MAX_LINE_LENGTH = 120;

/**
 * Printer of source text.
 */
export class SourcePrinter {
    /**
     * Writes a text in quotes.
     *
     * @param text Text.
     *
     * @returns Source text.
     */
    public static quote(this: void, text: string): string {
        return `'${text.replace(/[\\']/g, '\\$&')}'`;
    }

    /**
     * Writes a constant with a list.
     *
     * @param name Name of the constant.
     * @param type Type of the items.
     * @param comment Comment of the constant.
     * @param items Source texts of the items.
     * @param itemsPerLine Highest number of items in a line.
     *
     * @returns Lines of the source file.
     */
    public static printList(
        name: string,
        type: string,
        comment: string,
        items: readonly string[],
        itemsPerLine = Infinity,
    ): string[] {
        const itemType = type.includes(' ') ? `(${type})` : type;
        return [
            ...SourcePrinter.printComment(comment),
            `export const ${name}: readonly ${itemType}[] = [`,
            ...SourcePrinter.wrap(items.map((item) => `${item},`), '    ', ' ', itemsPerLine)
                .flatMap((line) => SourcePrinter.breakArray(line)),
            '];',
            '',
        ];
    }

    /**
     * Writes a comment.
     *
     * @param text Text of the comment.
     *
     * @returns Lines of the source file.
     */
    public static printComment(text: string): string[] {
        return ['/**', ...SourcePrinter.wrap(text.split(' '), ' * ', ' ', Infinity), ' */'];
    }

    /**
     * Breaks a line with an array of numbers if it is too long.
     *
     * @param line Line.
     *
     * @returns One or more lines.
     */
    private static breakArray(line: string): string[] {
        const array = /^( *)\[(.*)\],$/.exec(line);
        if (line.length <= MAX_LINE_LENGTH || !array) {
            return [line];
        }
        const [, indent, items] = array;
        return [
            `${indent}[`,
            ...SourcePrinter.wrap(`${items},`.split(' '), `${indent}    `, ' ', Infinity),
            `${indent}],`,
        ];
    }

    /**
     * Breaks parts into lines.
     *
     * @param parts Parts of the text.
     * @param indent Start of every line.
     * @param separator Text between two parts of a line.
     * @param partsPerLine Highest number of parts in a line.
     *
     * @returns Lines.
     */
    private static wrap(parts: readonly string[], indent: string, separator: string, partsPerLine: number): string[] {
        const lines: string[] = [];
        let line = '';
        let count = 0;

        for (const part of parts) {
            const isFull = indent.length + line.length + separator.length + part.length > MAX_LINE_LENGTH;
            if (count > 0 && (isFull || count === partsPerLine)) {
                lines.push(`${indent}${line}`);
                line = '';
                count = 0;
            }
            line += count === 0 ? part : `${separator}${part}`;
            count += 1;
        }

        return [...lines, `${indent}${line}`];
    }
}
