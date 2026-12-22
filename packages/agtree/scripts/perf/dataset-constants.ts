/**
 * Maximum selected lines in one family or overlay dataset.
 */
export const SELECTION_LIMIT = 2000;

/**
 * Real unique-line threshold for seeded supplementation.
 */
export const RARE_THRESHOLD = 200;

/**
 * Compact frozen manifest schema identifier.
 */
export const DATASET_SCHEMA = 'agtree-benchmark-datasets/2';

/**
 * Acquisition command required before family benchmarks.
 */
export const BENCHMARK_CORPUS_ACQUIRE = 'pnpm corpus:acquire --lock test/benchmarks/corpus.lock.json';

/**
 * Acquisition command required for uBO tie-breaker data.
 */
export const UBO_CORPUS_ACQUIRE = 'pnpm corpus:acquire --lock test/differential/ubo-differential.lock.json';
