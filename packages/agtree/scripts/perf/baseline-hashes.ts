import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/**
 * One hashed JavaScript artifact file.
 */
export interface BaselineArtifactFile {
    /**
     * POSIX path relative to the AGTree package.
     */
    path: string;

    /**
     * SHA-256 of the file bytes.
     */
    sha256: string;
}

/**
 * Hashes artifact identities independently of their absolute locations.
 */
export class BaselineHashes {
    /**
     * Hashes file bytes with SHA-256.
     *
     * @param filePath Regular file to hash.
     *
     * @returns Lowercase SHA-256 digest.
     */
    public static file(filePath: string): string {
        return createHash('sha256').update(readFileSync(filePath)).digest('hex');
    }

    /**
     * Hashes a sorted list of relative artifact paths and content digests.
     *
     * @param files Sorted artifact file identities.
     *
     * @returns Module graph SHA-256 digest.
     */
    public static fileList(files: readonly BaselineArtifactFile[]): string {
        return createHash('sha256').update(JSON.stringify(files)).digest('hex');
    }
}
