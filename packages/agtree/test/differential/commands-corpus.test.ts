import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    OFFLINE_CORPUS_FIXTURES,
    OFFLINE_CORPUS_SEED,
    OfflineCorpus,
    OfflineCorpusError,
    OfflineSuite,
} from '../../scripts/differential/commands/corpus';
import { OfflineMutationAdapter } from '../../scripts/differential/commands/corpus-mutation';
import { OfflinePaddingAdapter } from '../../scripts/differential/commands/corpus-padding';
import { CorpusRevision } from '../../scripts/differential/commands/revision';
import { GeneratedCorpusCache, GeneratedCorpusCacheState } from '../../scripts/shared/generator-cache';
import { SeededGenerators } from '../../scripts/shared/generators';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const fixture = {
    name: 'fixtures/aglint.txt',
    text: '! aglint disable x\n||example.com^\nexample.com##.advert\n',
};

const allSuites = [
    OfflineSuite.Fixtures,
    OfflineSuite.Mutants,
    OfflineSuite.Padding,
    OfflineSuite.Conversion,
];

describe('offline differential corpus', () => {
    it('builds deterministic committed fixture, mutant, padding, and conversion documents', () => {
        const first = OfflineCorpus.fromFixtures([fixture], allSuites);
        const second = OfflineCorpus.fromFixtures([fixture], allSuites);

        expect(second).toEqual(first);
        expect(first.map((document) => document.name)).toEqual([
            'fixtures/aglint.txt',
            'mutants/aglint.txt',
            'padding/aglint.txt',
            'conversion/aglint.txt',
        ]);
        expect(first.map((document) => document.suite)).toEqual(allSuites);
        expect(first.map((document) => document.fixture)).toEqual([true, false, false, false]);
        expect(first.every((document) => /^[0-9a-f]{64}$/.test(document.contentSha256))).toBe(true);
        expect(first.map((document) => document.provenance.seed)).toEqual([
            'committed',
            OFFLINE_CORPUS_SEED,
            OFFLINE_CORPUS_SEED,
            OFFLINE_CORPUS_SEED,
        ]);
        expect(first[0].revision).toBe(CorpusRevision.fixture(CorpusRevision.sha256(fixture.text)));
        expect(first.slice(1).every((document) => document.revision.startsWith(`${document.suite}@`)))
            .toBe(true);
        expect(first.slice(1).every((document) => document.provenance.origin?.includes('aglint.txt')))
            .toBe(true);
        expect(first.every(
            (document) => document.provenance.sourceSha256 === CorpusRevision.sha256(fixture.text),
        )).toBe(true);
        expect(first[1].text).not.toBe(fixture.text);
        expect(first[2].lines.length).toBeGreaterThan(first[0].lines.length);
        expect(first[3].lines.length).toBeGreaterThan(0);
        expect(new Set(first[3].lines).size).toBe(first[3].lines.length);
    });

    it('changes derived content and revision keys when the seed changes', () => {
        const first = OfflineCorpus.fromFixtures([fixture], allSuites);
        const second = OfflineCorpus.fromFixtures([fixture], allSuites, undefined, { seed: 'other-seed' });

        expect(second[0]).toEqual(first[0]);
        for (let index = 1; index < first.length; index += 1) {
            expect(second[index].provenance.seed).toBe('other-seed');
            expect(second[index].revision).not.toBe(first[index].revision);
        }
        expect(second[2].contentSha256).not.toBe(first[2].contentSha256);
    });

    it('applies one total line limit across selected suites', () => {
        const documents = OfflineCorpus.fromFixtures([fixture], allSuites, 2);

        expect(documents.reduce((total, document) => total + document.lines.length, 0)).toBe(2);
        expect(documents.map((document) => document.name)).toEqual(['fixtures/aglint.txt']);
        expect(documents[0].lines).toEqual(['! aglint disable x', '||example.com^']);
        expect(documents[0].text.endsWith('\n')).toBe(true);
        expect(documents[0].contentSha256).toBe(CorpusRevision.sha256(documents[0].text));
    });

    it('keeps the revision key of the complete document under a line limit', () => {
        const complete = OfflineCorpus.fromFixtures([fixture], allSuites);
        for (const [index, document] of complete.entries()) {
            const before = complete.slice(0, index).reduce((total, { lines }) => total + lines.length, 0);
            const cut = OfflineCorpus.fromFixtures([fixture], allSuites, before + 1).at(-1)!;

            expect(cut.name).toBe(document.name);
            expect(cut.lines).toEqual(document.lines.slice(0, 1));
            expect(cut.revision).toBe(document.revision);
            expect(cut.contentSha256).toBe(CorpusRevision.sha256(cut.text));
        }
    });

    it('loads the committed real corpus with reviewed names and line counts', () => {
        const first = OfflineCorpus.load({ packageRoot: PACKAGE_ROOT, suites: [OfflineSuite.Fixtures] });
        const second = OfflineCorpus.load({ packageRoot: PACKAGE_ROOT, suites: [OfflineSuite.Fixtures] });

        expect(second).toEqual(first);
        expect(first.map((document) => document.name)).toEqual(
            OFFLINE_CORPUS_FIXTURES.map((descriptor) => descriptor.corpusName),
        );
        expect(first.map((document) => document.lines.length)).toEqual(
            OFFLINE_CORPUS_FIXTURES.map((descriptor) => descriptor.expectedLines),
        );
        expect(first.every((document) => document.fixture)).toBe(true);
        expect(first.every((document) => document.text.length > 0)).toBe(true);
        expect(first.every((document) => document.revision === CorpusRevision.fixture(document.contentSha256)))
            .toBe(true);
        expect(first.every((document) => document.provenance.origin?.startsWith('test/fixtures/'))).toBe(true);
    });

    it('returns an empty corpus when no suite is selected', () => {
        expect(OfflineCorpus.fromFixtures([fixture], [])).toEqual([]);
    });

    it('reports a missing committed real fixture as corpus infrastructure', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-offline-corpus-'));
        try {
            expect(() => OfflineCorpus.load({ packageRoot: root, suites: [OfflineSuite.Fixtures] }))
                .toThrow(OfflineCorpusError);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    it('conforms to the external adapter and generated-cache boundary', async () => {
        const source = [{
            name: 'aglint.txt',
            text: fixture.text,
            sha256: CorpusRevision.sha256(fixture.text),
        }];
        const adapter = new OfflineMutationAdapter(source);
        const padding = new OfflinePaddingAdapter(source);
        const wrapped: Array<{ name: string; provenance: { kind: string } }> = [];
        for await (const document of SeededGenerators.wrap('seed', [adapter, padding])) {
            wrapped.push(document);
        }

        expect(wrapped.map((document) => document.name)).toEqual([
            'ag-63810/mutation/offline-mutation/aglint.txt',
            'ag-63810/padding/offline-padding/aglint.txt',
        ]);
        expect(wrapped.map((document) => document.provenance.kind)).toEqual(['mutation', 'padding']);
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-offline-cache-'));
        try {
            const options = {
                cacheRoot: root,
                seed: 'seed',
                sources: [{ id: 'AG-63808', revision: 'offline-adapters/1' }],
                catalog: SeededGenerators.wrapCatalog('seed', [adapter, padding]),
            };
            const written = await GeneratedCorpusCache.write({
                ...options,
                documents: SeededGenerators.wrap('seed', [adapter, padding]),
            });
            const warm = await GeneratedCorpusCache.verify({
                ...options,
                catalog: SeededGenerators.wrapCatalog('seed', [adapter, padding]),
            });

            expect(written.state).toBe(GeneratedCorpusCacheState.Cold);
            expect(written.manifest.files.map((file) => file.sha256)).toHaveLength(2);
            expect(warm.files.map((file) => file.path)).toEqual(written.manifest.files.map((file) => file.path));
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
