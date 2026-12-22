import { describe, expect, it } from 'vitest';

// eslint-disable-next-line import/extensions
import { documentationSources } from '../../../scripts/doc-sources.mjs';

interface GitSource {
    /**
     * Source identifier.
     */
    id: string;
    /**
     * Remote Git repository.
     */
    gitRepository: string;
    /**
     * Pinned Git revision.
     */
    gitRevision: string;
    /**
     * File path within the repository.
     */
    gitPath: string;
}

describe('documentation sources', () => {
    it('provides Git metadata for uBlock Origin wiki documents', () => {
        const sources = (documentationSources() as GitSource[]).filter((source) => (
            ['UBO', 'PCF', 'RES'].includes(source.id)
        ));
        expect(sources).toHaveLength(3);
        for (const source of sources) {
            expect(source.gitRepository).toBe('https://github.com/gorhill/uBlock.wiki.git');
            expect(source.gitRevision).toBe('ddb461b39f3ee5eb31d6e502790fd9a5a35e9ee2');
            expect(source.gitPath).toMatch(/\.md$/);
        }
    });
});
