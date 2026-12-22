import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import { AgTreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import {
    AgTreeReleasedAdapter,
    RELEASED_NORMALIZATIONS,
    ReleasedVersion,
} from '../../scripts/differential/adapters/agtree-released';
import { AgTreeWorkspaceDetails } from '../../scripts/differential/adapters/agtree-workspace';
import { DifferenceClusterer } from '../../scripts/differential/cluster';
import { OfflineCorpus, OfflineSuite } from '../../scripts/differential/commands/corpus';
import { OfflineDifferential, type OfflineMetadataOptions } from '../../scripts/differential/commands/offline';
import { CandidateAdapterName, OfflineReferenceName } from '../../scripts/differential/commands/options';
import { compare } from '../../scripts/differential/compare';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import { type KnownDifferenceRegistryData, RegistryBaseline } from '../../scripts/differential/known-differences';
import { OperationStatus } from '../../scripts/shared/status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Entry point for the report metadata. The commands compare the sources, so the tests need no build.
 */
const STUB_DIST = fileURLToPath(new URL('./fixtures/stub-dist.js', import.meta.url));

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

const CONVERSION_LINE = 'example.com##^div:has-text(example)';

describe('offline released aspects', () => {
    it.each([ReleasedVersion.V5, ReleasedVersion.V4])(
        'captures workspace details comparable with %s',
        (version) => {
            const released = new AgTreeReleasedAdapter(version);
            const workspace = new AgTreeWorkspaceDetails();
            const lines = [
                '||example.com^$script',
                'example.com##.advert',
                CONVERSION_LINE,
                '! comment',
            ];
            const left = released.toCanonical(lines).map((record) => record.released);
            const right = workspace.toDetails(lines);

            expect(right.map((details) => details.verdict)).toEqual(left.map((details) => details.verdict));
            expect(right.map((details) => details.type)).toEqual(left.map((details) => details.type));
            expect(right.map((details) => details.syntax)).toEqual(left.map((details) => details.syntax));
            expect(right.map((details) => details.facts)).toEqual(left.map((details) => details.facts));
            expect(right.map((details) => details.generated)).toEqual(left.map((details) => details.generated));
            const last = right.at(-1)!;
            const lastLeft = left.at(-1)!;
            expect(last.conversions.adg).toEqual(lastLeft.conversions.adg);
            expect(last.conversions.ubo).toEqual(lastLeft.conversions.ubo);
        },
    );

    it('detects byte-exact conversion form, status, and count differences', () => {
        const workspace = new AgTreeWorkspaceDetails();
        for (const version of [ReleasedVersion.V5, ReleasedVersion.V4]) {
            const [left] = new AgTreeReleasedAdapter(version).toCanonical([CONVERSION_LINE]);
            const [right] = workspace.toDetails([CONVERSION_LINE]);

            expect(left.released.conversions.adg.status).toBe('converted');
            expect(left.released.conversions.adg.formCount).toBe(1);
            expect(left.released.conversions.adg.forms).toEqual(['example.com$$div:contains(example)']);
            expect(right.conversions.adg.forms).toEqual(['example.com$$div:contains(/example/i)']);
            expect(right.conversions.adg.formCount).toBe(1);
            expect(left.released.conversions.ubo).toMatchObject({
                status: 'unchanged',
                forms: [CONVERSION_LINE],
                formCount: 1,
            });
        }
    });

    it('compares released aspects in the offline report and metadata', () => {
        const documents = OfflineCorpus.fromFixtures([{
            name: 'fixtures/conversion.txt',
            text: 'example.com##.advert\n',
        }], [OfflineSuite.Conversion]);
        const result = OfflineDifferential.run({
            packageRoot: PACKAGE_ROOT,
            distPath: STUB_DIST,
            documents,
            references: [OfflineReferenceName.V5],
            adapters: [CandidateAdapterName.Ast],
            registry: { [OfflineReferenceName.V5]: emptyRegistry() },
            writeReport: false,
            captureArtifacts: true,
            minimize: false,
            metadata: METADATA,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        const { report } = result.reports[0];
        expect(report.clusters.map((cluster) => cluster.field)).toContain('released.conversion.adg');
        expect(report.meta.method).toMatchObject({
            aspect: 'canonical+released',
            conversionStress: true,
            releasedNormalizations: RELEASED_NORMALIZATIONS.map((normalization) => normalization.id),
        });
        const rows = result.reports[0].artifacts!.discrepanciesJsonl
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as { aspect?: string; field: string });
        expect(rows).toContainEqual(expect.objectContaining({
            aspect: AdapterAspect.Conversion,
            field: 'released.conversion.adg',
        }));
    });

    it('matches an aspect-only registry entry with content-addressed counts', () => {
        const documents = OfflineCorpus.fromFixtures([{
            name: 'fixtures/html.txt',
            text: `${CONVERSION_LINE}\n`,
        }], [OfflineSuite.Fixtures]);
        const first = OfflineDifferential.run({
            packageRoot: PACKAGE_ROOT,
            distPath: STUB_DIST,
            documents,
            references: [OfflineReferenceName.V5],
            adapters: [CandidateAdapterName.Ast],
            registry: { [OfflineReferenceName.V5]: emptyRegistry() },
            writeReport: false,
            minimize: false,
            metadata: METADATA,
        });
        const cluster = first.reports[0].report.clusters
            .find((candidate) => candidate.field === 'released.conversion.adg');
        expect(cluster).toBeDefined();
        const registry: KnownDifferenceRegistryData = {
            ...emptyRegistry(),
            entries: [{
                id: 'AGTREE-D010',
                match: {
                    field: cluster!.field,
                    family: cluster!.family,
                    signature: cluster!.signature,
                    input: CONVERSION_LINE,
                    aspect: AdapterAspect.Conversion,
                },
                class: DifferenceClass.AgtreeDefect,
                explanation: 'The released converter emits a different HTML contains form.',
                references: ['CHANGELOG.md#converter'],
                justification: 'Reviewed conversion difference.',
                regressionTest: 'test/differential/offline-aspects.test.ts#aspect-only',
                count: { [documents[0].revision]: 1 },
                owner: 'test-owner',
                review: { before: '7.0.0' },
                example: {
                    input: CONVERSION_LINE,
                    old: ['example.com$$div:contains(example)'],
                    new: ['example.com$$div:contains(/example/i)'],
                },
                changelog: 'CHANGELOG.md#converter',
            }],
        };
        const second = OfflineDifferential.run({
            packageRoot: PACKAGE_ROOT,
            distPath: STUB_DIST,
            documents,
            references: [OfflineReferenceName.V5],
            adapters: [CandidateAdapterName.Ast],
            registry: { [OfflineReferenceName.V5]: registry },
            writeReport: false,
            minimize: false,
            metadata: METADATA,
        });

        expect(second.status).toBe(OperationStatus.Passed);
        expect(second.reports[0].report.lifecycle).toEqual([]);
        expect(second.reports[0].totals.intentionallyDifferent).toBe(1);
    });

    it('produces aspect observations with deterministic normalized facts', () => {
        const released = new AgTreeReleasedAdapter(ReleasedVersion.V5);
        const left = released.toCanonical([CONVERSION_LINE])[0];
        const right = new AgTreeAstAdapter().toCanonical([CONVERSION_LINE])[0];
        const analyzed = DifferenceClusterer.analyze({
            input: CONVERSION_LINE,
            reference: ReferenceKind.Released,
            adapter: CandidateAdapterName.Ast,
            leftRecord: left,
            rightRecord: right,
            comparison: compare(left, right),
            provenance: { file: 'fixtures/html.txt', line: 1, text: CONVERSION_LINE },
            corpusRevision: 'fixtures@test',
            aspect: AdapterAspect.Conversion,
            aspectField: 'released.conversion.adg',
            aspectComparison: {
                left: left.released.conversions.adg,
                right: new AgTreeWorkspaceDetails().toDetails([CONVERSION_LINE])[0].conversions.adg,
                equal: false,
            },
            family: 'cosmetic/html',
        });

        expect(analyzed?.field).toBe('released.conversion.adg');
        expect(analyzed?.aspect).toBe('conversion');
        expect(analyzed?.signature).toContain('status converted->converted');
        expect(analyzed?.signature).toContain('forms 1->1');
    });

    it('reports released aspect differences for both exact references', () => {
        const documents = OfflineCorpus.fromFixtures([{
            name: 'fixtures/html.txt',
            text: `${CONVERSION_LINE}\n`,
        }], [OfflineSuite.Fixtures]);
        for (const reference of [OfflineReferenceName.V5, OfflineReferenceName.V4]) {
            const result = OfflineDifferential.run({
                packageRoot: PACKAGE_ROOT,
                distPath: STUB_DIST,
                documents,
                references: [reference],
                adapters: [CandidateAdapterName.Ast],
                registry: { [reference]: emptyRegistry() },
                writeReport: false,
                minimize: false,
                metadata: METADATA,
            });

            expect(result.status).toBe(OperationStatus.Failed);
            expect(result.reports[0].report.clusters.map((cluster) => cluster.field))
                .toContain('released.conversion.adg');
            expect(result.reports[0].report.meta.refs).toEqual({
                [reference]: reference === OfflineReferenceName.V5 ? '5.0.1' : '4.2.1',
                candidate: 'workspace',
            });
        }
    });

    it.each([
        {
            aspect: AdapterAspect.Verdict,
            field: 'released.verdict',
            input: '! aglint disable seeded-rule',
        },
        {
            aspect: AdapterAspect.Type,
            field: 'released.type',
            input: '! aglint-disable no-invalid-modifiers',
        },
        {
            aspect: AdapterAspect.Syntax,
            field: 'released.syntax',
            input: '!#if adguard',
        },
        {
            aspect: AdapterAspect.Facts,
            field: 'released.facts',
            input: '! aglint-disable no-invalid-modifiers',
        },
        {
            aspect: AdapterAspect.Text,
            field: 'released.text',
            input: '! comment  ',
        },
        {
            aspect: AdapterAspect.Conversion,
            field: 'released.conversion.adg',
            input: 'example.com##^script:has-text(foo)',
        },
        {
            aspect: AdapterAspect.Conversion,
            field: 'released.conversion.ubo',
            input: "example.com#%#//scriptlet('prevent-setInterval', 'clientHeight')",
        },
    ])('surfaces $field through the runner for both references', ({
        aspect, field, input,
    }) => {
        const documents = OfflineCorpus.fromFixtures([{
            name: 'fixtures/aspect.txt',
            text: `${input}\n`,
        }], [OfflineSuite.Fixtures]);
        for (const reference of [OfflineReferenceName.V5, OfflineReferenceName.V4]) {
            const result = OfflineDifferential.run({
                packageRoot: PACKAGE_ROOT,
                distPath: STUB_DIST,
                documents,
                references: [reference],
                adapters: [CandidateAdapterName.Ast],
                registry: { [reference]: emptyRegistry() },
                writeReport: false,
                captureArtifacts: true,
                minimize: false,
                metadata: METADATA,
            });
            const { report } = result.reports[0];
            const rows = result.reports[0].artifacts!.discrepanciesJsonl
                .trim()
                .split('\n')
                .map((row) => JSON.parse(row) as {
                    field: string;
                    aspect: string;
                    differingFields: string[];
                    leftOutput: unknown;
                    rightOutput: unknown;
                });
            const row = rows.find((candidate) => candidate.field === field);

            expect(report.clusters.map((cluster) => cluster.field), reference).toContain(field);
            expect(row, `${reference} ${field}`).toBeDefined();
            expect(row!.aspect).toBe(aspect);
            expect(row!.differingFields).toEqual([]);
            expect(row!.leftOutput).not.toEqual(row!.rightOutput);
            if (field.startsWith('released.conversion.')) {
                expect(row!.leftOutput).toMatchObject({
                    status: expect.any(String),
                    forms: expect.any(Array),
                    formCount: expect.any(Number),
                });
                expect(row!.rightOutput).toMatchObject({
                    status: expect.any(String),
                    forms: expect.any(Array),
                    formCount: expect.any(Number),
                });
            }
            expect(result.reports[0].totals.matching + result.reports[0].totals.mismatching)
                .toBeLessThanOrEqual(result.reports[0].totals.comparableRules);
            expect(result.reports[0].totals.aspectMismatching).toBeGreaterThan(0);
        }
    });
});
