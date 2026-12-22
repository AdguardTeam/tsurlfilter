import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { OfflineCorpus, OfflineSuite } from '../../scripts/differential/commands/corpus';
import { OfflineDifferential, type OfflineMetadataOptions } from '../../scripts/differential/commands/offline';
import { CandidateAdapterName, OfflineReferenceName } from '../../scripts/differential/commands/options';
import { CorpusRevision } from '../../scripts/differential/commands/revision';
import { ReferenceKind } from '../../scripts/differential/explainers';
import { type KnownDifferenceRegistryData, RegistryBaseline } from '../../scripts/differential/known-differences';
import { OperationStatus } from '../../scripts/shared/status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const METADATA: OfflineMetadataOptions = {
    now: () => new Date('2026-12-15T00:00:00.000Z'),
    git: () => 'a'.repeat(40),
    environment: {
        nodeVersion: 'v22.23.5',
        v8Version: 'test-v8',
        platform: 'darwin',
        release: 'test',
        arch: 'arm64',
        cpuModel: 'Test CPU',
        cores: 8,
        totalMemoryBytes: 16 * 1024 ** 3,
    },
    load: { before: [1, 1, 1], after: [1, 1, 1] },
};

const emptyRegistry = (): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.Released,
    baseline: RegistryBaseline.V5,
    lock: 'corpus.lock.json',
    entries: [],
});

describe('offline differential real corpus', () => {
    it('finds actual differences and the reviewed source-list defects under --limit', () => {
        const documents = OfflineCorpus.load({
            packageRoot: PACKAGE_ROOT,
            suites: [OfflineSuite.Fixtures],
            limit: 15_000,
        });
        const result = OfflineDifferential.run({
            packageRoot: PACKAGE_ROOT,
            documents,
            references: [OfflineReferenceName.V5],
            adapters: [CandidateAdapterName.Ast],
            suites: [OfflineSuite.Fixtures],
            registry: { [OfflineReferenceName.V5]: emptyRegistry() },
            writeReport: false,
            minimize: false,
            metadata: METADATA,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reports[0].totals.lists).toBe(1);
        expect(result.reports[0].totals.lines).toBe(15_000);
        expect(result.reports[0].totals.aspectMismatching).toBeGreaterThan(0);
        expect(result.reports[0].report.clusters.some(
            (cluster) => cluster.count >= 100,
        )).toBe(true);
        const defects = result.reports[0].report.filterListDefects;
        expect(defects.map((defect) => defect.text)).toEqual(expect.arrayContaining([
            '||103.179.189.35^$network',
            '||88.208.46.222^$network',
        ]));
        expect(result.reports[0].report.lifecycle.every(
            (issue) => issue.kind === 'unexplained',
        )).toBe(true);
    }, 120_000);

    it('finds actual differences in the committed ubo real fixture', () => {
        const loaded = OfflineCorpus.load({
            packageRoot: PACKAGE_ROOT,
            suites: [OfflineSuite.Fixtures],
        });
        const ubo = loaded.find((document) => document.name === 'fixtures/ubo-filters.txt');
        expect(ubo).toBeDefined();
        const lines = ubo!.lines.slice(0, 4000);
        const text = `${lines.join('\n')}\n`;
        const contentSha256 = CorpusRevision.sha256(text);
        const document = {
            ...ubo!,
            text,
            lines,
            contentSha256,
            revision: CorpusRevision.fixture(contentSha256),
        };
        const result = OfflineDifferential.run({
            packageRoot: PACKAGE_ROOT,
            documents: [document],
            references: [OfflineReferenceName.V5],
            adapters: [CandidateAdapterName.Ast],
            registry: { [OfflineReferenceName.V5]: emptyRegistry() },
            writeReport: false,
            minimize: false,
            metadata: METADATA,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reports[0].totals.lines).toBe(4000);
        expect(result.reports[0].totals.aspectMismatching).toBeGreaterThan(0);
        expect(result.reports[0].report.clusters.map((cluster) => cluster.field))
            .toContain('released.syntax');
    }, 120_000);

    it('passes automatic filter-list defects separately from registry lifecycle', () => {
        const documents = OfflineCorpus.fromFixtures([{
            name: 'fixtures/privacy.txt',
            text: [
                '! Title: Example Privacy List',
                "||example.com^$csp=scrip-src 'none'",
                '||example.net^$removeheader=set-cookie',
                '||192.0.2.10^$network',
            ].join('\n'),
        }], [OfflineSuite.Fixtures]);
        const result = OfflineDifferential.run({
            packageRoot: PACKAGE_ROOT,
            documents,
            references: [OfflineReferenceName.V5],
            adapters: [CandidateAdapterName.Ast],
            registry: { [OfflineReferenceName.V5]: emptyRegistry() },
            writeReport: false,
            minimize: false,
            metadata: METADATA,
        });

        expect(result.reports[0].report.filterListDefects).toHaveLength(3);
        expect(result.reports[0].report.lifecycle.every(
            (issue) => issue.kind === 'unexplained',
        )).toBe(true);
    });
});

describe('offline differential error classification', () => {
    it('fails with exit one for an invalid registry schema', () => {
        const documents = OfflineCorpus.fromFixtures([{
            name: 'fixtures/t.txt',
            text: '||example.com^\n',
        }], [OfflineSuite.Fixtures]);
        const result = OfflineDifferential.run({
            packageRoot: PACKAGE_ROOT,
            documents,
            references: [OfflineReferenceName.V5],
            adapters: [CandidateAdapterName.Ast],
            registry: {
                [OfflineReferenceName.V5]: {
                    reference: ReferenceKind.Released,
                    baseline: RegistryBaseline.V5,
                    lock: 'corpus.lock.json',
                    entries: [{ id: 'invalid' }],
                } as unknown as KnownDifferenceRegistryData,
            },
            writeReport: false,
            metadata: METADATA,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reason).toMatch(/registry/i);
    });

    it('returns infrastructure unavailable when the real corpus fixture is missing', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-offline-missing-'));
        try {
            const result = OfflineDifferential.run({
                packageRoot: root,
                distPath: path.join(PACKAGE_ROOT, 'dist', 'index.js'),
                references: [OfflineReferenceName.V5],
                adapters: [CandidateAdapterName.Ast],
                writeReport: false,
                metadata: METADATA,
            });

            expect(result.status).toBe(OperationStatus.InfraUnavailable);
            expect(result.reason).toMatch(/corpus/i);
            expect(result.reports).toEqual([]);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
