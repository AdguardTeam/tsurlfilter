/**
 * Keeps the fastest round independently for every chunk.
 *
 * @param rounds Duration samples indexed by round and chunk.
 *
 * @returns One minimum duration per chunk.
 */
export function chunkMinima(rounds: readonly (readonly number[])[]): number[];

/**
 * Sums the fastest round for every chunk.
 *
 * @param rounds Duration samples indexed by round and chunk.
 *
 * @returns Composite chunk-minimum duration.
 */
export function sumChunkMinima(rounds: readonly (readonly number[])[]): number;

/**
 * Calculates the shared Node chunk size from one complete warm-up pass.
 *
 * @param lastPassNs Last complete warm-up pass duration.
 * @param size Number of input lines.
 * @param chunkTargetNs Target chunk duration in nanoseconds.
 *
 * @returns Lines per measured chunk.
 */
export function chunkSizeFor(lastPassNs: number, size: number, chunkTargetNs: number): number;
