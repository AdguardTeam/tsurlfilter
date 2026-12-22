import { describe, expect, it } from 'vitest';

import { documentationSources } from '../../../scripts/doc-sources';

describe('documentation sources', () => {
    it('uses one consistent pin for every document from Git', () => {
        const sources = documentationSources().filter((source) => source.gitRevision !== undefined);
        expect(sources.map((source) => source.id)).toEqual(expect.arrayContaining(['UBO', 'PCF', 'RES']));
        for (const source of sources) {
            expect(source.gitRevision, source.id).toMatch(/^[0-9a-f]{40}$/);
            expect(source.revision, source.id).toContain(source.gitRevision);
            expect(source.gitRepository, source.id).toMatch(/^https:\/\/.*\.git$/);
            expect(source.gitPath, source.id).toMatch(/\.md$/);
        }
    });

    it('pins every document to a commit or an archived copy when one exists', () => {
        const unpinned = documentationSources().filter((source) => (
            source.gitRevision === undefined
            && !/\/[0-9a-f]{40}\/|web\.archive\.org\/web\/\d{14}id_\//.test(source.pinnedRawUrl)
        ));
        // No archived copy has the pinned text of this page. The stored hash still detects a change.
        expect(unpinned.map((source) => source.id)).toEqual(['ABPO']);
    });
});
