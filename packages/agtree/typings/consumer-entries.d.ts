/**
 * Lazy loaders of the published consumer entries, created by `vitest.bench.config.ts`.
 * A missing entry has no loader, because Vite cannot resolve an unpublished import.
 */
declare module 'virtual:agtree-consumer-entries' {
    export const loaders: Record<string, () => Promise<Record<string, unknown>>>;
}
