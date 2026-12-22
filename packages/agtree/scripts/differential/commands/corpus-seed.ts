/**
 * Stable seed hashing helpers shared by deterministic corpus adapters.
 */
export class OfflineCorpusSeed {
    /**
     * Hashes seed text into a stable unsigned 32-bit value.
     *
     * @param value Exact seed identity.
     *
     * @returns FNV-1a hash value.
     */
    public static hash(value: string): number {
        let hash = 0x811C9DC5;
        for (let index = 0; index < value.length; index += 1) {
            hash ^= value.charCodeAt(index);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return hash;
    }

    /**
     * Hashes seed text into a stable eight-character token.
     *
     * @param value Exact seed identity.
     *
     * @returns Lowercase FNV-1a token.
     */
    public static token(value: string): string {
        return OfflineCorpusSeed.hash(value).toString(16).padStart(8, '0');
    }
}
