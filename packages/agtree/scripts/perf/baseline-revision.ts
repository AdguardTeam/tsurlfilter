import path from 'node:path';

/**
 * Safe filename pattern for an explicit baseline label.
 */
export const BASELINE_LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

/**
 * Validates revision and commit identifiers before they reach a command or path.
 */
export class BaselineRevisions {
    /**
     * Validates an explicit Git revision expression.
     *
     * @param revision User-supplied revision expression.
     */
    public static validateRevision(revision: string): void {
        const hasUnsafeCharacter = [...revision].some((character) => {
            const code = character.charCodeAt(0);
            return code <= 32 || code === 127 || character === '\\' || character === ':';
        });
        if (revision.length === 0
            || revision.length > 256
            || revision !== revision.trim()
            || revision.startsWith('-')
            || path.isAbsolute(revision)
            || hasUnsafeCharacter
            || revision.includes('..')
            || revision.includes('@{')) {
            throw new Error(`Invalid explicit revision: ${revision || '(empty)'}`);
        }
    }

    /**
     * Validates a full SHA-1 commit identifier used as a directory name.
     *
     * @param commit Resolved commit identifier.
     */
    public static validateCommit(commit: string): void {
        if (!/^[0-9a-f]{40}$/.test(commit)) {
            throw new Error('Git revision did not resolve to a full lowercase SHA-1 commit');
        }
    }

    /**
     * Validates one explicit baseline filename label.
     *
     * @param label Baseline label without a file extension.
     */
    public static validateLabel(label: string): void {
        if (!BASELINE_LABEL_PATTERN.test(label) || label === '.' || label === '..') {
            throw new Error(`Invalid baseline label: ${label}`);
        }
    }
}
