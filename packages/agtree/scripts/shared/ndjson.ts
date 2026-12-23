/**
 * Incremental NDJSON reader with byte limits for each line and the complete stream.
 */
export class BoundedNdjsonReader {
    /**
     * Bytes retained for the current incomplete line.
     */
    private pending: Buffer = Buffer.alloc(0);

    /**
     * Total bytes received, including line terminators.
     */
    private totalBytes = 0;

    /**
     * Maximum allowed bytes in one line.
     */
    private readonly maxLineBytes: number;

    /**
     * Maximum allowed bytes in the complete stream.
     */
    private readonly maxTotalBytes: number;

    /**
     * Creates a bounded reader.
     *
     * @param maxLineBytes Maximum bytes allowed in one line.
     * @param maxTotalBytes Maximum bytes allowed in the complete stream.
     */
    constructor(maxLineBytes: number, maxTotalBytes: number) {
        this.maxLineBytes = maxLineBytes;
        this.maxTotalBytes = maxTotalBytes;
    }

    /**
     * Consumes one stream chunk and returns newly completed lines.
     *
     * The limit crossed first in the stream decides the error. The size of the
     * chunks depends on scheduling, so it must not influence the result.
     *
     * @param chunk Raw stream bytes.
     *
     * @returns Complete lines without terminators.
     *
     * @throws Error when a line or the complete stream exceeds its byte limit.
     */
    public push(chunk: Buffer): string[] {
        const allowed = chunk.subarray(0, Math.max(0, this.maxTotalBytes - this.totalBytes));
        this.totalBytes += chunk.length;
        this.pending = this.pending.length === 0 ? allowed : Buffer.concat([this.pending, allowed]);
        const lines: string[] = [];
        let newline = this.pending.indexOf(0x0A);
        while (newline !== -1) {
            if (newline > this.maxLineBytes) {
                throw new Error('Process output line byte limit exceeded');
            }
            const line = this.pending.subarray(0, newline);
            lines.push((line.at(-1) === 0x0D ? line.subarray(0, -1) : line).toString('utf8'));
            this.pending = this.pending.subarray(newline + 1);
            newline = this.pending.indexOf(0x0A);
        }
        if (this.pending.length > this.maxLineBytes) {
            throw new Error('Process output line byte limit exceeded');
        }
        if (this.totalBytes > this.maxTotalBytes) {
            throw new Error('Process output total byte limit exceeded');
        }
        return lines;
    }

    /**
     * Returns a final unterminated line when present.
     *
     * @returns Zero or one final line.
     */
    public finish(): string[] {
        if (this.pending.length === 0) {
            return [];
        }
        if (this.pending.length > this.maxLineBytes) {
            throw new Error('Process output line byte limit exceeded');
        }
        const line = this.pending.toString('utf8');
        this.pending = Buffer.alloc(0);
        return [line];
    }
}
