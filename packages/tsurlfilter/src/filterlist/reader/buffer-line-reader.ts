import { CR, LF } from '../../common/constants';

import { type ILineReader } from './line-reader';

/**
 * BufferLineReader is a class responsible for reading content line by line
 * from a bytes buffer with a UTF-8 encoded string. It splits the bytes into the
 * same lines as `StringLineReader` splits the string: LF, CRLF and a lone CR end
 * a line, and a byte order mark at the start is not part of the first line.
 */
export class BufferLineReader implements ILineReader {
    /**
     * LF character code.
     */
    private static readonly LF = LF.charCodeAt(0);

    /**
     * CR character code.
     */
    private static readonly CR = CR.charCodeAt(0);

    /**
     * Byte order mark in UTF-8.
     */
    private static readonly BOM = [0xef, 0xbb, 0xbf];

    /**
     * Byte buffer with a UTF-8 encoded string.
     */
    private readonly buffer: Uint8Array;

    /**
     * Current position of the reader.
     */
    private currentIndex: number;

    /**
     * Offset of the next CR at or after the current position, or the length of
     * the buffer. It is kept because most lists have no CR, and a search for it
     * reads the whole buffer then.
     */
    private nextCrIndex = -1;

    /**
     * Offset of the next LF, kept in the same way for lists that have only CR.
     */
    private nextLfIndex = -1;

    /**
     * Current line number (1-based).
     */
    private currentLineNumber = 1;

    /**
     * Text decoder that is used to read strings from the internal buffer of
     * UTF-8 encoded characters. It keeps a byte order mark, because only the one
     * at the start of the buffer is not part of a line.
     */
    private static readonly decoder = new TextDecoder('utf-8', { ignoreBOM: true });

    /**
     * Constructor of a the `BufferLineReader`.
     *
     * @param buffer Uint8Array that contains a UTF-8 encoded string.
     */
    constructor(buffer: Uint8Array) {
        this.buffer = buffer;
        this.currentIndex = BufferLineReader.BOM.every((byte, index) => buffer[index] === byte)
            ? BufferLineReader.BOM.length
            : 0;
    }

    /** @inheritdoc */
    public readLine(): string | null {
        if (this.currentIndex === -1 || this.currentIndex >= this.buffer.length) {
            this.currentIndex = -1;
            return null;
        }

        const { length } = this.buffer;
        const lineEnd = this.findLineEnd(this.currentIndex);
        const line = BufferLineReader.decoder.decode(this.buffer.subarray(this.currentIndex, lineEnd));

        if (lineEnd === length) {
            this.currentIndex = -1;
        } else {
            const isCrLf = this.buffer[lineEnd] === BufferLineReader.CR
                && this.buffer[lineEnd + 1] === BufferLineReader.LF;
            this.currentIndex = lineEnd + (isCrLf ? 2 : 1);
        }
        this.currentLineNumber += 1;

        return line;
    }

    /**
     * Finds the end of a line.
     *
     * @param startIndex Start of the line.
     *
     * @returns Offset of the LF or CR that ends the line, or the length of the
     * buffer.
     */
    private findLineEnd(startIndex: number): number {
        if (this.nextCrIndex < startIndex) {
            this.nextCrIndex = this.findByte(BufferLineReader.CR, startIndex);
        }
        if (this.nextLfIndex < startIndex) {
            this.nextLfIndex = this.findByte(BufferLineReader.LF, startIndex);
        }

        return Math.min(this.nextLfIndex, this.nextCrIndex);
    }

    /**
     * Finds a byte.
     *
     * @param byte Byte to find.
     * @param startIndex Start of the search.
     *
     * @returns Offset of the byte, or the length of the buffer.
     */
    private findByte(byte: number, startIndex: number): number {
        const index = this.buffer.indexOf(byte, startIndex);
        return index === -1 ? this.buffer.length : index;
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
        return this.buffer.length;
    }
}
