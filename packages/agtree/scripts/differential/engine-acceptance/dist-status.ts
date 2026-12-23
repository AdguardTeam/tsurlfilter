import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/**
 * Dist contents and freshness relative to current sources.
 */
export interface EngineAcceptanceDistInspection {
    /**
     * Bytes of dist/index.js used for the report hash.
     */
    readonly contents: Buffer;

    /**
     * Whether the newest source file is newer than dist/index.js.
     */
    readonly stale: boolean;
}

/**
 * Checks the built AGTree entry against all source-file mtimes.
 */
export class EngineAcceptanceDistStatus {
    /**
     * Reads dist/index.js and compares its mtime with every src/** file.
     *
     * @param sourceRoot AGTree src directory.
     * @param distEntry AGTree dist/index.js path.
     *
     * @returns Dist bytes and a deterministic stale flag.
     */
    public static async inspect(sourceRoot: string, distEntry: string): Promise<EngineAcceptanceDistInspection> {
        const [contents, newestSourceMtime, distStats] = await Promise.all([
            readFile(distEntry),
            EngineAcceptanceDistStatus.newestMtime(sourceRoot),
            stat(distEntry),
        ]);
        return {
            contents,
            stale: newestSourceMtime > distStats.mtimeMs,
        };
    }

    /**
     * Finds the newest file mtime below one directory.
     *
     * @param directory Directory to traverse.
     *
     * @returns Newest file mtime in milliseconds, or negative infinity for no files.
     */
    private static async newestMtime(directory: string): Promise<number> {
        const entries = await readdir(directory, { withFileTypes: true });
        const mtimes = await Promise.all(entries.map(async (entry) => {
            const entryPath = path.join(directory, entry.name);
            if (entry.isDirectory()) {
                return EngineAcceptanceDistStatus.newestMtime(entryPath);
            }
            if (entry.isFile()) {
                const stats = await stat(entryPath);
                return stats.mtimeMs;
            }
            return Number.NEGATIVE_INFINITY;
        }));
        return Math.max(Number.NEGATIVE_INFINITY, ...mtimes);
    }
}
