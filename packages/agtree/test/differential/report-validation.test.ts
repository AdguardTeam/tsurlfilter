import { describe, expect, it } from 'vitest';

import {
    CanonicalClass,
    CanonicalField,
    type CanonicalRecord,
    CanonicalRecords,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import type { DifferenceObservation } from '../../scripts/differential/cluster';
import { compare, type ComparisonResult } from '../../scripts/differential/compare';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import type { KnownDifferenceRegistryData } from '../../scripts/differential/known-differences';
import { DifferentialReport } from '../../scripts/differential/report';
import type { ReportMetadata } from '../../scripts/shared/report-metadata';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';
import { OperationStatus } from '../../scripts/shared/status';

const REVISION = 'test@1';

const makeMetadata = (): ReportMetadata => ({
    agtreeRev: 'b'.repeat(40),
    dirty: false,
    distSha256: 'a'.repeat(64),
    staleSrc: false,
    refs: {},
    corpus: [],
    runtime: {
        type: RuntimeKind.Node,
        version: 'v22.23.5',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'test', release: 'test', arch: 'test' },
    cpu: { model: 'test', cores: 1 },
    memGb: 1,
    load: { before: [0, 0, 0], after: [0, 0, 0] },
    method: { neighbors: ['corelibs', 'CORELIBS-D002'] },
    commandLine: [],
    recordedAt: '2026-12-15T00:00:00.000Z',
    warnings: [],
});

const networkRecord = (pattern: string): CanonicalRecord => ({
    ...CanonicalRecords.blank(),
    cls: CanonicalClass.Network,
    subtype: CanonicalSubtype.Network,
    accepted: true,
    exception: false,
    [CanonicalField.NetPattern]: pattern,
    [CanonicalField.NetIsRegex]: false,
});

const makeObservation = (
    input: string,
    leftPattern: string,
    rightPattern = '||example.org^',
): DifferenceObservation => {
    const leftRecord = networkRecord(leftPattern);
    const rightRecord = networkRecord(rightPattern);
    return {
        input,
        reference: ReferenceKind.CoreLibs,
        adapter: 'ast',
        leftRecord,
        rightRecord,
        comparison: compare(leftRecord, rightRecord),
        provenance: { file: 'fixture.txt', line: 1, text: input },
        corpusRevision: REVISION,
    };
};

const makeRegistry = (): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.CoreLibs,
    lock: 'test.lock.json',
    entries: [
        {
            id: 'CORELIBS-D001',
            match: {
                field: CanonicalField.NetPattern,
                family: 'network/network',
                signature: '-a+a',
                input: '||example.net^',
            },
            class: DifferenceClass.NormalizationDifference,
            explanation: 'The first public representation differs intentionally.',
            references: ['https://example.com/first'],
            justification: 'The first difference loses no information.',
            regressionTest: 'test/differential/report-validation.test.ts#first cluster',
            count: { [REVISION]: 1 },
            owner: 'test-owner',
            review: { before: '7.0.0' },
        },
        {
            id: 'CORELIBS-D002',
            match: {
                field: CanonicalField.NetPattern,
                family: 'network/network',
                signature: '-a+ -a+a',
                input: '||example.com^',
            },
            class: DifferenceClass.ValidationResponsibility,
            explanation: 'The second public representation differs intentionally.',
            references: ['https://example.com/second'],
            justification: 'The second difference belongs to validation.',
            regressionTest: 'test/differential/report-validation.test.ts#second cluster',
            count: { [REVISION]: 1 },
            owner: 'test-owner',
            review: { before: '7.0.0' },
        },
    ],
});

describe('comparison validation', () => {
    it('rejects a truncated comparison instead of passing with null counters', () => {
        const observation = makeObservation('||example.net^', '||example.net^');
        observation.comparison = {} as ComparisonResult;

        expect(() => DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [observation],
            registry: makeRegistry(),
        })).toThrow(/comparison.*(?:field|missing)|missing.*field/i);
    });

    it('rejects an unknown comparison state', () => {
        const observation = makeObservation('||example.net^', '||example.net^');
        observation.comparison[CanonicalField.Accepted] = 'unknown-state' as ComparisonResult[CanonicalField.Accepted];

        expect(() => DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [observation],
            registry: makeRegistry(),
        })).toThrow(/comparison state|unknown state/i);
    });

    it('rejects a truncated canonical record even with a complete comparison', () => {
        const observation = makeObservation('||example.net^', '||example.net^');
        delete (observation.leftRecord as Partial<CanonicalRecord>)[CanonicalField.NetPattern];

        expect(() => DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [observation],
            registry: makeRegistry(),
        })).toThrow(/canonical record|required|net\.pattern/i);
    });
});

describe('independent sensitive clusters', () => {
    it('keeps entries and classes separate when public redaction produces the same key', () => {
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [
                makeObservation('||example.net^', '||example.net^'),
                makeObservation('||example.com^', '||example.com^'),
            ],
            registry: makeRegistry(),
        });
        const rows = artifacts.discrepanciesJsonl.trim().split('\n').map((line) => JSON.parse(line));
        const byInput = new Map(rows.map((row) => [row.input, row]));
        const byEntry = new Map(artifacts.report.clusters.map((cluster) => [cluster.registryEntry, cluster]));

        expect(artifacts.report.status).toBe(OperationStatus.Passed);
        expect(artifacts.report.clusters).toHaveLength(2);
        expect(byEntry.get('CORELIBS-D001')).toMatchObject({
            class: DifferenceClass.NormalizationDifference,
            registryEntries: ['CORELIBS-D001'],
        });
        expect(byEntry.get('CORELIBS-D002')).toMatchObject({
            class: DifferenceClass.ValidationResponsibility,
            registryEntries: ['CORELIBS-D002'],
        });
        expect(byInput.get('||example.net^')).toMatchObject({
            class: DifferenceClass.NormalizationDifference,
            registryEntry: 'CORELIBS-D001',
        });
        expect(byInput.get('||example.com^')).toMatchObject({
            class: DifferenceClass.ValidationResponsibility,
            registryEntry: 'CORELIBS-D002',
        });
        expect(artifacts.report.meta.method.neighbors).toEqual(['corelibs', 'CORELIBS-D002']);
    });
});
