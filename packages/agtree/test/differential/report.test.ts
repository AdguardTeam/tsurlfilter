import { spawnSync } from 'node:child_process';
import {
    mkdtempSync,
    readFileSync,
    realpathSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import { AdapterAspect } from '../../scripts/differential/adapter';
import {
    CanonicalClass,
    CanonicalField,
    type CanonicalRecord,
    CanonicalRecords,
    CanonicalSentinel,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import type { DifferenceObservation } from '../../scripts/differential/cluster';
import { compare, type ComparisonResult, ComparisonState } from '../../scripts/differential/compare';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import { type KnownDifferenceRegistryData, RegistryIssueKind } from '../../scripts/differential/known-differences';
import { DifferentialReport } from '../../scripts/differential/report';
import type { ReportMetadata } from '../../scripts/shared/report-metadata';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';
import { OperationStatus } from '../../scripts/shared/status';

const SHA256 = 'a'.repeat(64);
const REVISION = 'test@1';

const makeMetadata = (): ReportMetadata => ({
    agtreeRev: 'b'.repeat(40),
    dirty: false,
    distSha256: SHA256,
    staleSrc: false,
    refs: { ubo: '0dced17d' },
    corpus: [{ name: 'fixture', sha256: SHA256, lines: 2 }],
    runtime: {
        type: RuntimeKind.Node,
        version: 'v22.23.5',
        v8: 'test-v8',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'darwin', release: 'test', arch: 'arm64' },
    cpu: { model: 'Test CPU', cores: 8 },
    memGb: 16,
    load: { before: [1, 1, 1], after: [1, 1, 1] },
    method: { adapters: ['ast', 'cursor'], explainers: 1, dialect: 'ubo' },
    commandLine: ['pnpm', 'test:differential:ubo'],
    recordedAt: '2026-12-15T00:00:00.000Z',
    warnings: [],
});

const networkRecord = (overrides: Partial<CanonicalRecord> = {}): CanonicalRecord => ({
    ...CanonicalRecords.blank(),
    cls: CanonicalClass.Network,
    subtype: CanonicalSubtype.Network,
    accepted: true,
    exception: false,
    [CanonicalField.NetPattern]: '||example.net^',
    [CanonicalField.NetIsRegex]: false,
    ...overrides,
});

const difference = (input: string, line = 1, adapter = 'ast'): DifferenceObservation => {
    const leftRecord = networkRecord();
    const rightRecord = networkRecord({ [CanonicalField.NetPattern]: '||example.org^' });
    return {
        input,
        reference: ReferenceKind.Ubo,
        adapter,
        leftRecord,
        rightRecord,
        leftOutput: { raw: `reference:${input}` },
        rightOutput: { raw: `candidate:${input}` },
        comparison: compare(leftRecord, rightRecord),
        provenance: {
            file: 'filters/test.txt', line, text: input, cond: [{ expr: 'adguard', branch: 'true' }],
        },
        corpusRevision: REVISION,
        dialect: 'ublock,firefox',
    };
};

const matchingNotExposed = (): DifferenceObservation => {
    const leftRecord = networkRecord({ [CanonicalField.NetAnchors]: CanonicalSentinel.NotExposed });
    const rightRecord = networkRecord({ [CanonicalField.NetAnchors]: CanonicalSentinel.NotExposed });
    return {
        input: '||example.net^',
        reference: ReferenceKind.Ubo,
        adapter: 'cursor',
        leftRecord,
        rightRecord,
        comparison: compare(leftRecord, rightRecord),
        provenance: { file: 'filters/test.txt', line: 1, text: '||example.net^' },
        corpusRevision: REVISION,
    };
};

const emptyRegistry = (): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.Ubo,
    lock: 'test.lock.json',
    entries: [],
});

const knownRegistry = (count: number): KnownDifferenceRegistryData => ({
    ...emptyRegistry(),
    entries: [{
        id: 'UBO-D001',
        match: {
            field: CanonicalField.NetPattern,
            family: 'network/network',
            signature: '-a+a',
            inputPattern: '^\\|\\|example\\.',
        },
        class: DifferenceClass.NormalizationDifference,
        explanation: 'The raw domain spelling differs without changing the pattern shape.',
        references: ['https://example.com/reference'],
        justification: 'The intentional normalization retains the raw values.',
        regressionTest: 'test/differential/report.test.ts#known difference',
        count: { [REVISION]: count },
        owner: 'test-owner',
        review: { before: '7.0.0' },
    }],
});

const directories: string[] = [];
afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('differential report totals and lifecycle', () => {
    it('reports not-exposed per field and adapter without counting it as a field match', () => {
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [matchingNotExposed()],
            registry: emptyRegistry(),
        });

        expect(artifacts.report.totals.notExposed.cursor[CanonicalField.NetAnchors]).toBe(1);
        expect(artifacts.report.totals.notExposed.cursor[CanonicalField.NetPattern]).toBe(0);
        expect(artifacts.report.fieldStates.cursor[CanonicalField.NetAnchors][ComparisonState.NotExposed]).toBe(1);
        expect(artifacts.report.fieldStates.cursor[CanonicalField.NetPattern][ComparisonState.Match]).toBe(1);
        expect(artifacts.report.fieldStates.cursor[CanonicalField.NetAnchors][ComparisonState.Match]).toBe(0);
        expect(artifacts.report.totals.matching).toBe(1);
        expect(artifacts.report.status).toBe(OperationStatus.Passed);
    });

    it('keeps match percentage informational when unexplained or stale entries fail', () => {
        const unexplained = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [matchingNotExposed(), difference('||example.net^')],
            registry: emptyRegistry(),
        });
        const stale = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [],
            registry: knownRegistry(1),
        });

        expect(unexplained.report.totals.matchPercentage).toBe(50);
        expect(unexplained.report.status).toBe(OperationStatus.Failed);
        expect(unexplained.report.lifecycle[0].kind).toBe(RegistryIssueKind.Unexplained);
        expect(stale.report.status).toBe(OperationStatus.Failed);
        expect(stale.report.lifecycle[0].kind).toBe(RegistryIssueKind.Stale);
    });

    it('keeps aspect discrepancies separate from canonical totals and field states', () => {
        const matching = matchingNotExposed();
        const matchingCanonical: DifferenceObservation = {
            ...matching,
            adapter: 'ast',
        };
        const canonicalLine = (line: number): DifferenceObservation => ({
            ...difference('||example.net^', line),
            adapter: 'ast',
        });
        const aspectLine = (
            line: number,
            left: DifferenceObservation,
        ): DifferenceObservation => ({
            ...left,
            input: left.input,
            comparison: Object.fromEntries(Object.values(CanonicalField).map((field) => [
                field,
                ComparisonState.NotApplicable,
            ])) as ComparisonResult,
            aspect: AdapterAspect.Facts,
            aspectField: 'released.facts',
            aspectComparison: { left: '{"a":1}', right: '{"a":2}', equal: false },
            provenance: { ...left.provenance, line },
        });
        const first = canonicalLine(2);
        const second = canonicalLine(3);
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [
                matchingCanonical,
                first,
                second,
                aspectLine(2, first),
                aspectLine(3, second),
            ],
            registry: emptyRegistry(),
        });
        const { totals } = artifacts.report;

        expect(totals.lines).toBe(3);
        expect(totals.comparableRules).toBe(3);
        expect(totals.matching).toBe(1);
        expect(totals.mismatching).toBe(2);
        expect(totals.aspectMismatching).toBe(2);
        expect(totals.aspects).toEqual({ [AdapterAspect.Facts]: 2 });
        expect(totals.matching + totals.mismatching).toBeLessThanOrEqual(totals.comparableRules);
        expect(artifacts.report.fieldStates.ast[CanonicalField.Accepted][ComparisonState.Match]).toBe(3);
        expect(artifacts.report.fieldStates.ast[CanonicalField.Accepted][ComparisonState.NotApplicable]).toBe(0);
        expect(artifacts.report.fieldStates.ast[CanonicalField.NetPattern][ComparisonState.Match]).toBe(1);
        expect(artifacts.report.fieldStates.ast[CanonicalField.NetPattern][ComparisonState.Differ]).toBe(2);
    });

    it('passes exact registered counts even when every compared rule differs', () => {
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [difference('||example.net^'), difference('||example.org^', 2)],
            registry: knownRegistry(2),
        });

        expect(artifacts.report.status).toBe(OperationStatus.Passed);
        expect(artifacts.report.totals.mismatching).toBe(2);
        expect(artifacts.report.totals.intentionallyDifferent).toBe(2);
        expect(artifacts.report.totals.matchPercentage).toBe(0);
        expect(artifacts.report.groupings.class[DifferenceClass.NormalizationDifference]).toBe(2);
        expect(artifacts.report.groupings.family['network/network']).toBe(2);
        expect(artifacts.report.groupings.list['filters/test.txt']).toBe(2);
        expect(Object.values(artifacts.report.groupings.cluster)).toEqual([2]);
    });
});

describe('differential report renderers', () => {
    it('limits Markdown examples per cluster and writes every discrepancy to JSONL', () => {
        const inputs: string[] = [];
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [difference('||example.net^'), difference('||example.org^', 2)],
            registry: emptyRegistry(),
            markdownExamplesPerCluster: 1,
            minimize: (analyzed) => {
                inputs.push(analyzed.input);
                return '||e.n^';
            },
        });
        const rows = artifacts.discrepanciesJsonl.trim().split('\n').map((row) => JSON.parse(row));

        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatchObject({
            provenance: { file: 'filters/test.txt', line: 1 },
            leftOutput: { raw: 'reference:||example.net^' },
            rightOutput: { raw: 'candidate:||example.net^' },
            leftRecord: { cls: CanonicalClass.Network },
            rightRecord: { cls: CanonicalClass.Network },
            differingFields: [CanonicalField.NetPattern],
        });
        expect(inputs).toEqual(['||example.net^']);
        expect(rows[0].minimizedInput).toBe('||e.n^');
        expect(artifacts.reportMarkdown).toContain('||e.n^');
        expect(artifacts.reportMarkdown).toContain('reference:||example.net^');
        expect(artifacts.reportMarkdown).not.toContain('reference:||example.org^');
        expect(artifacts.reportMarkdown).toContain('Match percentage is informational only');
    });

    it('renders filter-list defects separately and never adds them to discrepancy JSONL', () => {
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [],
            registry: emptyRegistry(),
            filterListDefects: [{
                text: '||example.com^$csp=scrip-src',
                provenance: { file: 'filters/privacy.txt', line: 10, text: '||example.com^$csp=scrip-src' },
                explanation: 'The CSP directive is misspelled in the source list.',
                references: ['https://example.com/list-issue'],
            }],
        });

        expect(artifacts.reportMarkdown).toContain('## Filter-list defects');
        expect(artifacts.reportMarkdown).toContain('csp=scrip-src');
        expect(artifacts.discrepanciesJsonl).toBe('');
        expect(artifacts.report.filterListDefects).toHaveLength(1);
    });

    it('redacts CoreLibs outputs and metadata values in every output format', () => {
        const metadata = makeMetadata();
        metadata.refs.corelibsRevision = 'private-reference-revision';
        const observed = difference('||example.net^');
        observed.reference = ReferenceKind.CoreLibs;
        observed.leftOutput = { private: 'private-reference-output' };
        const registry = emptyRegistry();
        registry.reference = ReferenceKind.CoreLibs;
        const artifacts = DifferentialReport.create({ metadata, observations: [observed], registry });
        const serialized = `${artifacts.reportJson}${artifacts.reportMarkdown}${artifacts.discrepanciesJsonl}`;

        expect(serialized).not.toContain('private-reference-revision');
        expect(serialized).not.toContain('private-reference-output');
        expect(serialized).toContain('[redacted]');
    });

    it('redacts CoreLibs metadata keys without redacting grouping list counts', () => {
        const metadata = makeMetadata();
        metadata.refs.corelibsRevision = 'private-reference-revision';
        const observed = difference('||example.net^');
        observed.reference = ReferenceKind.CoreLibs;
        observed.provenance.file = 'corelibs-fixtures';
        const registry = emptyRegistry();
        registry.reference = ReferenceKind.CoreLibs;
        const artifacts = DifferentialReport.create({ metadata, observations: [observed], registry });
        const serialized = `${artifacts.reportJson}${artifacts.reportMarkdown}${artifacts.discrepanciesJsonl}`;

        expect(serialized).not.toContain('private-reference-revision');
        expect(artifacts.report.groupings.list['corelibs-fixtures']).toBe(1);
        expect(artifacts.reportJson).toContain('corelibs-fixtures');
    });

    it('is deterministic and writes report.json, report.md, and discrepancies.jsonl', () => {
        const input = {
            metadata: makeMetadata(),
            observations: [difference('||example.net^')],
            registry: emptyRegistry(),
        };
        const first = DifferentialReport.create(input);
        const second = DifferentialReport.create(input);
        expect(first).toEqual(second);

        const directory = mkdtempSync(path.join(tmpdir(), 'agtree-differential-report-'));
        directories.push(directory);
        writeFileSync(path.join(directory, 'package.json'), '{"name":"@adguard/agtree"}\n');
        writeFileSync(path.join(directory, '.gitignore'), '.differential/\n');
        const git = spawnSync('git', ['init', '--quiet'], { cwd: directory, encoding: 'utf8' });
        expect(git.status).toBe(0);
        const paths = DifferentialReport.write(first, { packageRoot: directory });
        const outputDirectory = path.join(realpathSync(directory), '.differential');
        const manifest = JSON.parse(readFileSync(paths.manifest, 'utf8'));

        expect(paths.manifest).toBe(path.join(outputDirectory, 'current.json'));
        expect(paths.json).toBe(path.join(outputDirectory, manifest.generation, 'report.json'));
        expect(paths.markdown).toBe(path.join(outputDirectory, manifest.generation, 'report.md'));
        expect(paths.jsonl).toBe(path.join(outputDirectory, manifest.generation, 'discrepancies.jsonl'));
        expect(readFileSync(paths.json, 'utf8')).toBe(first.reportJson);
        expect(readFileSync(paths.markdown, 'utf8')).toBe(first.reportMarkdown);
        expect(readFileSync(paths.jsonl, 'utf8')).toBe(first.discrepanciesJsonl);
    });
});
