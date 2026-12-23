import { describe, expect, it } from 'vitest';

import {
    CanonicalClass,
    CanonicalField,
    CanonicalRecords,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import { type DifferenceObservation } from '../../scripts/differential/cluster';
import { compare } from '../../scripts/differential/compare';
import { ReferenceKind } from '../../scripts/differential/explainers';
import { type KnownDifferenceRegistryData } from '../../scripts/differential/known-differences';
import { DifferentialReport } from '../../scripts/differential/report';
import { OperationStatus } from '../../scripts/shared/status';

const REVISION = 'fixtures@test';

const metadata = {
    agtreeRev: 'a'.repeat(40),
    dirty: false,
    distSha256: 'b'.repeat(64),
    staleSrc: false,
    refs: {},
    corpus: [{ name: 'fixtures/test.txt', sha256: 'c'.repeat(64), lines: 1 }],
    runtime: {
        type: 'node' as never,
        version: 'v22.23.5',
        v8: 'test-v8',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'darwin', release: 'test', arch: 'arm64' },
    cpu: { model: 'Test CPU', cores: 8 },
    memGb: 16,
    load: { before: [1, 1, 1], after: [1, 1, 1] },
    method: { reference: 'offline' },
    commandLine: ['pnpm', 'test:differential'],
    recordedAt: '2026-12-15T00:00:00.000Z',
    warnings: [],
};

const registry = (): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.Ubo,
    lock: 'corpus.lock.json',
    entries: [],
});

const observation = (): DifferenceObservation => {
    const leftRecord = {
        ...CanonicalRecords.blank(),
        cls: CanonicalClass.Network,
        subtype: CanonicalSubtype.Network,
        accepted: true,
        exception: false,
        [CanonicalField.NetPattern]: '||example.net^',
    };
    const rightRecord = {
        ...leftRecord,
        [CanonicalField.NetPattern]: '||example.org^',
    };
    return {
        input: '||example.net^',
        reference: ReferenceKind.Ubo,
        adapter: 'ast',
        leftRecord,
        rightRecord,
        comparison: compare(leftRecord, rightRecord),
        provenance: { file: 'fixtures/test.txt', line: 1, text: '||example.net^' },
        corpusRevision: REVISION,
    };
};

describe('offline minimization failures', () => {
    it('reports a minimizer error as a failed lifecycle issue without a silent fallback', () => {
        const artifacts = DifferentialReport.create({
            metadata: metadata as never,
            observations: [observation()],
            registry: registry(),
            minimize: () => {
                throw new Error('minimizer exploded');
            },
        });
        const row = JSON.parse(artifacts.discrepanciesJsonl.trim());

        expect(artifacts.report.status).toBe(OperationStatus.Failed);
        expect(artifacts.report.lifecycle).toContainEqual(expect.objectContaining({
            kind: 'minimization',
            message: expect.stringContaining('minimizer exploded'),
        }));
        expect(row.minimizedInput).toBeUndefined();
        expect(row.minimizationError).toBe('minimizer exploded');
        expect(artifacts.reportMarkdown).toContain('- Minimization error: minimizer exploded');
    });

    it('rejects a minimized input longer than the original', () => {
        const artifacts = DifferentialReport.create({
            metadata: metadata as never,
            observations: [observation()],
            registry: registry(),
            minimize: () => '||example.org^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^',
        });

        expect(artifacts.report.status).toBe(OperationStatus.Failed);
        expect(artifacts.report.lifecycle).toContainEqual(expect.objectContaining({
            kind: 'minimization',
            message: expect.stringContaining('longer than the original'),
        }));
    });

    it('keeps a successful minimized input without a minimization issue', () => {
        const artifacts = DifferentialReport.create({
            metadata: metadata as never,
            observations: [observation()],
            registry: registry(),
            minimize: () => '||e.n^',
        });
        const row = JSON.parse(artifacts.discrepanciesJsonl.trim());

        expect(row.minimizedInput).toBe('||e.n^');
        expect(row.minimizationError).toBeUndefined();
        expect(artifacts.report.lifecycle.some((issue) => issue.kind === 'minimization')).toBe(false);
    });
});
