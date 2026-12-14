/**
 * A range in the original source.
 */
export interface SourceRange {
    start: number;
    end: number;
    text: string;
}

/**
 * Finds a one-based substring occurrence. Negative values count from the end.
 *
 * @param input Source text.
 * @param substring Text to find.
 * @param occurrence Non-zero occurrence index.
 *
 * @returns The UTF-16 start offset.
 */
export function findOccurrence(input: string, substring: string, occurrence: number): number {
    if (!Number.isInteger(occurrence) || occurrence === 0) {
        throw new Error('Occurrence must be a non-zero integer');
    }
    const offsets: number[] = [];
    let from = 0;
    while (from <= input.length - substring.length) {
        const index = input.indexOf(substring, from);
        if (index < 0) {
            break;
        }
        offsets.push(index);
        from = index + substring.length;
    }
    const index = occurrence > 0 ? occurrence - 1 : offsets.length + occurrence;
    if (index < 0 || index >= offsets.length) {
        throw new Error(`Substring ${JSON.stringify(substring)} occurrence ${occurrence} not found`);
    }
    return offsets[index];
}

/**
 * Resolves a substring and occurrence to a source range.
 *
 * @param input Source text.
 * @param substring Text to find.
 * @param occurrence Non-zero occurrence index.
 *
 * @returns The resolved range and exact source substring.
 */
export function rangeForSubstring(input: string, substring: string, occurrence = 1): SourceRange {
    const start = findOccurrence(input, substring, occurrence);
    return {
        start,
        end: start + substring.length,
        text: input.slice(start, start + substring.length),
    };
}
