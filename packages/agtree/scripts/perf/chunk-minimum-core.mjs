// This plain module is shared with the sandboxed uBO child. Module-level helpers
// are intentional so the restricted child does not need the TypeScript loader.

/**
 * Keeps the fastest round independently for every chunk.
 *
 * @param {ReadonlyArray<ReadonlyArray<number>>} rounds Duration samples indexed by round and chunk.
 *
 * @returns {number[]} One minimum duration per chunk.
 */
export const chunkMinima = (rounds) => {
    if (rounds.length === 0) {
        throw new Error('Chunk minima require at least one round');
    }
    const chunkCount = rounds[0].length;
    if (chunkCount === 0) {
        throw new Error('Chunk minima require at least one chunk');
    }
    const minima = Array.from({ length: chunkCount }, () => Number.POSITIVE_INFINITY);
    for (const round of rounds) {
        if (round.length !== chunkCount) {
            throw new Error('Every round must have the same chunk count');
        }
        if (round.some((value) => !Number.isFinite(value) || value < 0)) {
            throw new Error('Expected finite, non-negative samples');
        }
        for (let index = 0; index < chunkCount; index += 1) {
            minima[index] = Math.min(minima[index], round[index]);
        }
    }
    return minima;
};

/**
 * Sums the fastest round for every chunk.
 *
 * @param {ReadonlyArray<ReadonlyArray<number>>} rounds Duration samples indexed by round and chunk.
 *
 * @returns {number} Composite chunk-minimum duration.
 */
export const sumChunkMinima = (rounds) => chunkMinima(rounds).reduce((sum, value) => sum + value, 0);

/**
 * Calculates the shared Node chunk size from one complete warm-up pass.
 *
 * @param {number} lastPassNs Last complete warm-up pass duration.
 * @param {number} size Number of input lines.
 * @param {number} chunkTargetNs Target chunk duration in nanoseconds.
 *
 * @returns {number} Lines per measured chunk.
 */
export const chunkSizeFor = (lastPassNs, size, chunkTargetNs) => {
    if (!Number.isFinite(lastPassNs) || !Number.isFinite(size) || !Number.isFinite(chunkTargetNs)
        || lastPassNs < 0 || size < 1 || chunkTargetNs <= 0) {
        throw new Error('Chunk sizing requires valid input and timing parameters');
    }
    const nsPerItem = Math.max(1, lastPassNs / size);
    return Math.max(1, Math.min(size, Math.max(8, Math.round(chunkTargetNs / nsPerItem))));
};
