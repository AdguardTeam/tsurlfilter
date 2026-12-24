import {
    CR,
    firstLineStart,
    LF,
    skipLineBreak,
} from '@adguard/agtree/utils';

import { type ILineReader } from './line-reader';

/**
 * StringLineReader is a class responsible for reading content line by line
 * from a string. LF, CRLF and a lone CR end a line, as in the parser of AGTree. A
 * byte order mark at the start of the text is not part of the first line.
 */
export class StringLineReader implements ILineReader {
    /**
     * Full string to read lines from.
     */
    private readonly text: string;

    /**
     * Current read position or -1 when the reader is finished.
     */
    private currentIndex: number;

    /**
     * Offset of the last CR that was found, or the length of the text if there
     * is no other CR. It is `-1` before the first search, and it can be before
     * the current position until the next search. It is kept because most lists
     * have no CR, and a search for it reads the whole text then.
     */
    private nextCrIndex = -1;

    /**
     * Offset of the last LF that was found, kept in the same way for lists that
     * have only CR.
     */
    private nextLfIndex = -1;

    /**
     * Line number, 1-based.
     */
    private currentLineNumber = 1;

    /**
     * Constructor of the `StringLineReader`.
     *
     * @param text Text to read line by line.
     */
    constructor(text: string) {
        this.text = text;
        this.currentIndex = firstLineStart(text);
    }

    /** @inheritdoc */
    public readLine(): string | null {
        if (this.currentIndex === -1 || this.currentIndex >= this.text.length) {
            this.currentIndex = -1;
            return null;
        }

        const lineEnd = this.findLineEnd(this.currentIndex);
        const line = this.text.substring(this.currentIndex, lineEnd);

        this.currentIndex = lineEnd === this.text.length ? -1 : skipLineBreak(this.text, lineEnd);
        this.currentLineNumber += 1;

        return line;
    }

    /**
     * Finds the end of a line. It finds the same offset as `findLineEnd()` of
     * AGTree, but the native search is faster for a whole list.
     *
     * @param startIndex Start of the line.
     *
     * @returns Offset of the LF or CR that ends the line, or the length of the
     * text.
     */
    private findLineEnd(startIndex: number): number {
        if (this.nextCrIndex < startIndex) {
            this.nextCrIndex = this.findCharacter(CR, startIndex);
        }
        if (this.nextLfIndex < startIndex) {
            this.nextLfIndex = this.findCharacter(LF, startIndex);
        }

        return Math.min(this.nextLfIndex, this.nextCrIndex);
    }

    /**
     * Finds a character.
     *
     * @param character Character to find.
     * @param startIndex Start of the search.
     *
     * @returns Offset of the character, or the length of the text.
     */
    private findCharacter(character: string, startIndex: number): number {
        const index = this.text.indexOf(character, startIndex);
        return index === -1 ? this.text.length : index;
    }

    /** @inheritdoc */
    public getCurrentPos(): number {
        return this.currentIndex;
    }

    /** @inheritdoc */
    public getCurrentLineNumber(): number {
        return this.currentLineNumber;
    }

    /** @inheritdoc */
    public getDataLength(): number {
        return this.text.length;
    }
}
