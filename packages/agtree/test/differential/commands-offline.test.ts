import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import { AgTreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import { AgTreeReleasedAdapter, ReleasedVersion } from '../../scripts/differential/adapters/agtree-released';
import { CanonicalField } from '../../scripts/differential/canon';
import { DifferenceClusterer } from '../../scripts/differential/cluster';
import { OfflineCorpus, OfflineSuite } from '../../scripts/differential/commands/corpus';
import {
    OfflineDifferential,
    type OfflineMetadataOptions,
    type OfflineRunOptions,
} from '../../scripts/differential/commands/offline';
import { OfflineCli } from '../../scripts/differential/commands/offline-cli';
import { CandidateAdapterName, OfflineReferenceName } from '../../scripts/differential/commands/options';
import { compare } from '../../scripts/differential/compare';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import {
    type KnownDifferenceEntry,
    type KnownDifferenceMatch,
    type KnownDifferenceRegistryData,
    RegistryBaseline,
    RegistryIssueKind,
} from '../../scripts/differential/known-differences';
import { OperationStatus } from '../../scripts/shared/status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Entry point for the report metadata. The commands compare the sources, so the tests need no build.
 */
const STUB_DIST = fileURLToPath(new URL('./fixtures/stub-dist.js', import.meta.url));
const REFERENCE = OfflineReferenceName.V5;
const INPUT = '! aglint disable seeded-rule-0123abcd';
const FIXTURE_TEXT = `${INPUT}\n${INPUT}\n||example.com^\n`;

const documents = OfflineCorpus.fromFixtures([{
    name: 'fixtures/aglint.txt',
    text: FIXTURE_TEXT,
}], [OfflineSuite.Fixtures]);
const REVISION = documents[0].revision;

const METADATA: OfflineMetadataOptions = {
    now: () => new Date('2026-12-15T00:00:00.000Z'),
    git: (args: string[]) => (args[0] === 'rev-parse' ? 'a'.repeat(40) : ''),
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

const analyzeInput = (input: string, aspect?: AdapterAspect) => {
    const left = new AgTreeReleasedAdapter(ReleasedVersion.V5).toCanonical([input])[0];
    const right = new AgTreeAstAdapter().toCanonical([input])[0];
    return DifferenceClusterer.analyze({
        input,
        reference: ReferenceKind.Released,
        adapter: CandidateAdapterName.Ast,
        leftRecord: left,
        rightRecord: right,
        comparison: compare(left, right),
        provenance: { file: 'fixtures/aglint.txt', line: 1, text: input },
        corpusRevision: REVISION,
        aspect: aspect ?? AdapterAspect.Canonical,
    });
};

const TARGET = analyzeInput(INPUT);
if (!TARGET) {
    throw new Error('The fixture must reproduce a released canonical difference');
}

const VERDICT_FIELD = 'released.verdict';
const VERDICT_FAMILY = 'comment/comment';
const VERDICT_SIGNATURE = 'rejected->accepted';

const emptyRegistry = (): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.Released,
    baseline: RegistryBaseline.V5,
    lock: 'corpus.lock.json',
    entries: [],
});

const entry = (
    count: Record<string, number>,
    overrides: Partial<KnownDifferenceEntry> = {},
): KnownDifferenceEntry => ({
    id: 'AGTREE-D001',
    match: {
        field: TARGET.field,
        family: TARGET.family,
        signature: TARGET.signature,
        input: INPUT,
        aspect: AdapterAspect.Canonical,
    },
    class: DifferenceClass.AgtreeDefect,
    explanation: 'The released parser rejects the AGLint hint configuration.',
    references: ['https://example.com/aglint'],
    justification: 'The intentional check keeps the hint syntax explicit.',
    regressionTest: 'test/differential/commands-offline.test.ts#offline differential command',
    count,
    owner: 'test-owner',
    review: { before: '7.0.0' },
    example: {
        input: INPUT,
        old: { accepted: false },
        new: { accepted: true },
    },
    changelog: 'CHANGELOG.md#intentional AGLint hint classification',
    ...overrides,
});

const verdictEntry = (
    count: Record<string, number>,
    overrides: Partial<KnownDifferenceEntry> = {},
): KnownDifferenceEntry => entry(count, {
    id: 'AGTREE-D003',
    match: {
        field: VERDICT_FIELD,
        family: VERDICT_FAMILY,
        signature: VERDICT_SIGNATURE,
        input: INPUT,
        aspect: AdapterAspect.Verdict,
    },
    explanation: 'The released parser rejects the AGLint hint configuration before classification.',
    example: {
        input: INPUT,
        old: 'rejected',
        new: 'accepted',
    },
    ...overrides,
});

const registry = (...entries: KnownDifferenceEntry[]): KnownDifferenceRegistryData => ({
    ...emptyRegistry(),
    entries,
});

const run = (options: Partial<OfflineRunOptions> = {}) => OfflineDifferential.run({
    packageRoot: PACKAGE_ROOT,
    distPath: STUB_DIST,
    documents,
    references: [REFERENCE],
    adapters: [CandidateAdapterName.Ast],
    suites: [OfflineSuite.Fixtures],
    registry: { [REFERENCE]: emptyRegistry() },
    writeReport: false,
    metadata: METADATA,
    commandLine: ['pnpm', 'test:differential'],
    ...options,
});

const completeRegistry = () => registry(
    entry({ [REVISION]: 2 }),
    verdictEntry({ [REVISION]: 2 }),
);

describe('offline differential command', () => {
    it('compares the validator adapter with the released validator of the same product', () => {
        const acceptedClusters = (name: string) => run({
            documents: OfflineCorpus.fromFixtures([{
                name,
                text: '||example.com^$popunder\n||example.com^$app=com.example\n||example.com^$redirect=noopjs\n',
            }], [OfflineSuite.Fixtures]),
            adapters: [CandidateAdapterName.Validator],
            minimize: false,
        }).reports[0].report.clusters
            .filter((cluster) => cluster.field === CanonicalField.Accepted)
            .map((cluster) => cluster.signature);

        // The released table does not know that AdGuard apps support $popunder.
        expect(acceptedClusters('fixtures/adguard-filters.txt')).toEqual([
            'reference-rejects(err=validator: popunder: AdGuard App for Windows does not support the modifier)',
        ]);
        // The redirect data differs between the versions for uBlock Origin, so the difference stays visible.
        expect(acceptedClusters('fixtures/ubo-filters.txt')).toEqual([
            "reference-rejects(err=validator: redirect: Value is invalid for the modifier: '…')",
        ]);
    });

    it('passes when exact registry counts cover every canonical and released difference', () => {
        const result = run({ registry: { [REFERENCE]: completeRegistry() } });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.reports).toHaveLength(1);
        expect(result.reports[0].status).toBe(OperationStatus.Passed);
        expect(result.reports[0].totals.mismatching).toBe(2);
        expect(result.reports[0].totals.aspectMismatching).toBe(2);
        expect(result.reports[0].totals.aspects).toEqual({ [AdapterAspect.Verdict]: 2 });
        expect(result.reports[0].totals.notExposed.ast).toBeDefined();
        expect(result.reports[0].report?.lifecycle).toEqual([]);
    });

    it('fails with unexplained canonical and aspect differences when the registry is empty', () => {
        const result = run();

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reports[0].report?.lifecycle.map((issue) => issue.kind)).toEqual([
            RegistryIssueKind.Unexplained,
            RegistryIssueKind.Unexplained,
            RegistryIssueKind.Unexplained,
            RegistryIssueKind.Unexplained,
        ]);
        expect(result.reports[0].clusters).toBe(2);
        expect(result.reports[0].report?.clusters.map((cluster) => cluster.field).sort()).toEqual([
            TARGET.field,
            VERDICT_FIELD,
        ]);
    });

    it('fails with drift when registered counts differ from observed exact counts', () => {
        const result = run({
            registry: {
                [REFERENCE]: registry(entry({ [REVISION]: 1 }), verdictEntry({ [REVISION]: 2 })),
            },
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reports[0].report?.lifecycle).toEqual(expect.arrayContaining([
            expect.objectContaining({
                kind: RegistryIssueKind.Drift,
                entryId: 'AGTREE-D001',
                expected: { [REVISION]: 1 },
                observed: { [REVISION]: 2 },
            }),
        ]));
    });

    it('fails with stale entries that match no observed cluster', () => {
        const stale = entry({ [REVISION]: 1 }, { id: 'AGTREE-D002' });
        (stale.match as KnownDifferenceMatch).input = '||example.org^';
        const result = run({
            registry: { [REFERENCE]: registry(entry({ [REVISION]: 2 }), verdictEntry({ [REVISION]: 2 }), stale) },
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reports[0].report?.lifecycle).toEqual(expect.arrayContaining([
            expect.objectContaining({
                kind: RegistryIssueKind.Stale,
                entryId: 'AGTREE-D002',
            }),
        ]));
    });

    it('minimizes only the first unexplained example of each cluster and reproduces it', () => {
        const result = run({ captureArtifacts: true });
        const rows = result.reports[0].artifacts!.discrepanciesJsonl
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as {
                input: string;
                field: string;
                minimizedInput?: string;
                minimizationError?: string;
            });

        expect(rows).toHaveLength(4);
        const minimized = rows.filter((row) => row.minimizedInput !== undefined);
        expect(minimized).toHaveLength(2);
        expect(new Set(minimized.map((row) => row.field))).toEqual(new Set([TARGET.field, VERDICT_FIELD]));
        expect(minimized.every((row) => row.minimizedInput!.length < row.input.length)).toBe(true);
        expect(rows.every((row) => row.minimizationError === undefined)).toBe(true);
    });

    it('keeps source-list defects outside registry lifecycle', () => {
        const result = run({
            captureArtifacts: true,
            registry: { [REFERENCE]: completeRegistry() },
            filterListDefects: [{
                text: '||example.com^',
                provenance: { file: 'fixtures/aglint.txt', line: 3, text: '||example.com^' },
                explanation: 'The source list repeats a rule without effect.',
                references: ['https://example.com/list-issue'],
            }],
        });

        expect(result.status).toBe(OperationStatus.Passed);
        expect(result.reports[0].report?.filterListDefects).toHaveLength(1);
        expect(result.reports[0].report?.lifecycle).toEqual([]);
    });

    it('produces byte-identical reports for two deterministic runs', () => {
        const first = run({ captureArtifacts: true, registry: { [REFERENCE]: emptyRegistry() } });
        const second = run({ captureArtifacts: true, registry: { [REFERENCE]: emptyRegistry() } });

        expect(second.reports[0].artifacts!.reportJson).toBe(first.reports[0].artifacts!.reportJson);
        expect(second.reports[0].artifacts!.reportMarkdown).toBe(first.reports[0].artifacts!.reportMarkdown);
        expect(second.reports[0].artifacts!.discrepanciesJsonl)
            .toBe(first.reports[0].artifacts!.discrepanciesJsonl);
    });

    it('returns infrastructure failure before reading a missing build', () => {
        const result = run({ distPath: path.join(PACKAGE_ROOT, 'missing', 'index.js') });

        expect(result.status).toBe(OperationStatus.InfraUnavailable);
        expect(result.reports).toEqual([]);
    });

    it('returns skipped for an empty corpus selection', () => {
        const result = run({ documents: [] });

        expect(result.status).toBe(OperationStatus.Skipped);
        expect(result.reason).toContain('empty');
    });
});

describe('offline differential command exit codes', () => {
    const main = (argv: string[], overrides: Partial<OfflineRunOptions> = {}) => {
        let output = '';
        const code = OfflineCli.main(argv, {
            packageRoot: PACKAGE_ROOT,
            distPath: STUB_DIST,
            documents,
            references: [REFERENCE],
            adapters: [CandidateAdapterName.Ast],
            registry: { [REFERENCE]: emptyRegistry() },
            writeReport: false,
            metadata: METADATA,
            write: (text: string) => {
                output += text;
            },
            ...overrides,
        });
        return { code, output };
    };

    it('uses zero for passed runs', () => {
        const { code, output } = main([], {
            registry: { [REFERENCE]: completeRegistry() },
        });

        expect(code).toBe(0);
        expect(JSON.parse(output).status).toBe(OperationStatus.Passed);
    });

    it('uses one for failed runs', () => {
        const { code, output } = main([]);

        expect(code).toBe(1);
        expect(JSON.parse(output).status).toBe(OperationStatus.Failed);
    });

    it('uses two for unavailable infrastructure', () => {
        const { code, output } = main([], {
            distPath: path.join(PACKAGE_ROOT, 'missing', 'index.js'),
        });

        expect(code).toBe(2);
        expect(JSON.parse(output).status).toBe(OperationStatus.InfraUnavailable);
    });

    it('uses three for skipped runs', () => {
        const { code, output } = main([], { documents: [] });

        expect(code).toBe(3);
        expect(JSON.parse(output).status).toBe(OperationStatus.Skipped);
    });

    it('returns one and a neutral message for invalid options', () => {
        const { code, output } = main(['--suite', '../escape']);

        expect(code).toBe(1);
        expect(JSON.parse(output).status).toBe(OperationStatus.Failed);
        expect(JSON.parse(output).error).not.toContain('/Volumes');
    });
});
