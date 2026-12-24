import { findLineEnd, firstLineStart, skipLineBreak } from '@adguard/agtree/utils';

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

        const lineEnd = findLineEnd(this.text, this.currentIndex);
        const line = this.text.substring(this.currentIndex, lineEnd);

        this.currentIndex = lineEnd === this.text.length ? -1 : skipLineBreak(this.text, lineEnd);
        this.currentLineNumber += 1;

        return line;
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
