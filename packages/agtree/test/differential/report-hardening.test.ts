import { spawnSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    realpathSync,
    rmSync,
    symlinkSync,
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

import {
    CanonicalClass,
    CanonicalField,
    type CanonicalRecord,
    CanonicalRecords,
    CanonicalSentinel,
    CanonicalSubtype,
} from '../../scripts/differential/canon';
import { DifferentialCliError } from '../../scripts/differential/cli-status';
import type { DifferenceObservation } from '../../scripts/differential/cluster';
import { compare } from '../../scripts/differential/compare';
import { DifferenceClass, ReferenceKind } from '../../scripts/differential/explainers';
import {
    type KnownDifferenceEntry,
    type KnownDifferenceMatch,
    type KnownDifferenceRegistryData,
    RegistryIssueKind,
} from '../../scripts/differential/known-differences';
import { DifferentialReport } from '../../scripts/differential/report';
import type { ReportMetadata } from '../../scripts/shared/report-metadata';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';
import { OperationStatus } from '../../scripts/shared/status';

const SHA256 = 'a'.repeat(64);
const FIRST_REVISION = 'test@1';
const SECOND_REVISION = 'test@2';
const PRIVATE_DIAGNOSTIC = 'SyntaxError: /Volumes/private/parser.js:1:2';

const makeMetadata = (): ReportMetadata => ({
    agtreeRev: 'b'.repeat(40),
    dirty: false,
    distSha256: SHA256,
    staleSrc: false,
    refs: { ubo: 'reference-revision' },
    corpus: [{ name: 'fixture', sha256: SHA256, lines: 2 }],
    runtime: {
        type: RuntimeKind.Node,
        version: 'v22.23.5',
        browser: null,
        playwrightRevision: null,
    },
    os: { platform: 'darwin', release: 'test', arch: 'arm64' },
    cpu: { model: 'Test CPU', cores: 8 },
    memGb: 16,
    load: { before: [1, 1, 1], after: [1, 1, 1] },
    method: { adapters: ['ast'] },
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

const makeDifference = (input: string, corpusRevision = FIRST_REVISION): DifferenceObservation => {
    const leftRecord = networkRecord();
    const rightRecord = networkRecord({ [CanonicalField.NetPattern]: '||example.org^' });
    return {
        input,
        reference: ReferenceKind.Ubo,
        adapter: 'ast',
        leftRecord,
        rightRecord,
        leftOutput: { raw: `reference:${input}` },
        rightOutput: { raw: `candidate:${input}` },
        comparison: compare(leftRecord, rightRecord),
        provenance: { file: 'filters/test.txt', line: 1, text: input },
        corpusRevision,
    };
};

const makeEntry = (
    id: string,
    input: string,
    count: Record<string, number>,
    differenceClass = DifferenceClass.NormalizationDifference,
): KnownDifferenceEntry => ({
    id,
    match: {
        field: CanonicalField.NetPattern,
        family: 'network/network',
        signature: '-a+a',
        input,
    },
    class: differenceClass,
    explanation: 'The raw values differ within one narrow input.',
    references: ['https://example.com/reference'],
    justification: 'The intentional difference retains the raw values.',
    regressionTest: 'test/differential/report-hardening.test.ts#observation identity',
    count,
    owner: 'test-owner',
    review: { before: '7.0.0' },
});

const makeRegistry = (entries: KnownDifferenceEntry[] = []): KnownDifferenceRegistryData => ({
    reference: ReferenceKind.Ubo,
    lock: 'test.lock.json',
    entries,
});

const makeArtifacts = () => DifferentialReport.create({
    metadata: makeMetadata(),
    observations: [makeDifference('||example.net^')],
    registry: makeRegistry(),
});

const makeValidPackageRoot = (root: string): string => {
    writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
    writeFileSync(path.join(root, '.gitignore'), '.differential/\n');
    const git = spawnSync('git', ['init', '--quiet'], { cwd: root, encoding: 'utf8' });
    if (git.status !== 0) {
        throw new Error(`Unable to initialize test Git repository: ${git.stderr}`);
    }
    return root;
};

const directories: string[] = [];
const makeDirectory = (prefix: string): string => {
    const directory = mkdtempSync(path.join(tmpdir(), prefix));
    directories.push(directory);
    return directory;
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('report output fallbacks', () => {
    it('uses a stable unavailable value for both omitted outputs in JSON, Markdown, and JSONL', () => {
        const observation = makeDifference('||example.net^');
        delete observation.leftOutput;
        delete observation.rightOutput;

        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [observation],
            registry: makeRegistry(),
        });
        const row = JSON.parse(artifacts.discrepanciesJsonl.trim());

        expect(() => JSON.parse(artifacts.reportJson)).not.toThrow();
        expect(row.leftOutput).toBe('unavailable');
        expect(row.rightOutput).toBe('unavailable');
        expect(artifacts.reportMarkdown).toContain('- Reference output: "unavailable"');
        expect(artifacts.reportMarkdown).toContain('- Candidate output: "unavailable"');
    });
});

describe('observation identity during registry evaluation', () => {
    it('aggregates one cluster across multiple corpus revisions after matching', () => {
        const entry = makeEntry('UBO-D001', '||example.net^', {
            [FIRST_REVISION]: 1,
            [SECOND_REVISION]: 1,
        });
        const match = entry.match as KnownDifferenceMatch;
        match.inputPattern = '^\\|\\|example\\.';
        delete match.input;

        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [
                makeDifference('||example.net^', FIRST_REVISION),
                makeDifference('||example.org^', SECOND_REVISION),
            ],
            registry: makeRegistry([entry]),
        });

        expect(artifacts.report.status).toBe(OperationStatus.Passed);
        expect(artifacts.report.lifecycle).toEqual([]);
        expect(artifacts.report.totals.intentionallyDifferent).toBe(2);
    });

    it('assigns multiple input-specific entries within one cluster to the correct inputs', () => {
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [makeDifference('||example.net^'), makeDifference('||example.org^')],
            registry: makeRegistry([
                makeEntry('UBO-D001', '||example.net^', { [FIRST_REVISION]: 1 }),
                makeEntry('UBO-D002', '||example.org^', { [FIRST_REVISION]: 1 }, DifferenceClass.UboSpecific),
            ]),
        });
        const rows = artifacts.discrepanciesJsonl.trim().split('\n').map((line) => JSON.parse(line));
        const byInput = new Map(rows.map((row) => [row.input, row]));

        expect(artifacts.report.status).toBe(OperationStatus.Passed);
        expect(byInput.get('||example.net^')).toMatchObject({
            registryEntry: 'UBO-D001',
            class: DifferenceClass.NormalizationDifference,
        });
        expect(byInput.get('||example.org^')).toMatchObject({
            registryEntry: 'UBO-D002',
            class: DifferenceClass.UboSpecific,
        });
    });

    it('minimizes only the nonmatching input within a partially explained cluster', () => {
        const minimized: string[] = [];
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [makeDifference('||example.net^'), makeDifference('||example.org^')],
            registry: makeRegistry([makeEntry('UBO-D001', '||example.net^', { [FIRST_REVISION]: 1 })]),
            minimize: (difference) => {
                minimized.push(difference.input);
                return '||e.o^';
            },
        });
        const rows = artifacts.discrepanciesJsonl.trim().split('\n').map((line) => JSON.parse(line));
        const byInput = new Map(rows.map((row) => [row.input, row]));

        expect(artifacts.report.status).toBe(OperationStatus.Failed);
        expect(artifacts.report.lifecycle.filter((issue) => issue.kind === RegistryIssueKind.Unexplained))
            .toHaveLength(1);
        expect(artifacts.report.lifecycle.filter((issue) => issue.kind === RegistryIssueKind.Stale))
            .toHaveLength(0);
        expect(byInput.get('||example.net^').registryEntry).toBe('UBO-D001');
        expect(byInput.get('||example.org^').registryEntry).toBeUndefined();
        expect(minimized).toEqual(['||example.org^']);
        expect(byInput.get('||example.org^').minimizedInput).toBe('||e.o^');
    });
});

describe('sensitive rejection diagnostics', () => {
    it('does not expose an unquoted private diagnostic through derived fields in any artifact', () => {
        const observation = makeDifference('||example.net^');
        observation.reference = ReferenceKind.CoreLibs;
        observation.leftRecord = networkRecord({
            cls: CanonicalSentinel.NotExposed,
            accepted: false,
            error: PRIVATE_DIAGNOSTIC,
        });
        observation.leftOutput = { diagnostic: PRIVATE_DIAGNOSTIC };
        observation.comparison = compare(observation.leftRecord, observation.rightRecord);
        const registry = makeRegistry();
        registry.reference = ReferenceKind.CoreLibs;

        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [observation],
            registry,
        });
        const serialized = `${artifacts.reportJson}${artifacts.reportMarkdown}${artifacts.discrepanciesJsonl}`;
        const row = JSON.parse(artifacts.discrepanciesJsonl.trim());

        expect(serialized).not.toContain(PRIVATE_DIAGNOSTIC);
        expect(serialized).not.toContain('/Volumes/private/parser.js');
        expect(serialized).not.toContain('SyntaxError');
        expect(row.leftOutput).toBe('[redacted]');
        expect(row.signature).not.toContain('SyntaxError');
        expect(row.key).not.toContain('SyntaxError');
        expect(artifacts.reportMarkdown).toContain('[redacted]');
    });
});

describe('failure details', () => {
    const minimizeWith = (reference: ReferenceKind, error: Error): string => {
        const observation = makeDifference('||example.net^');
        observation.reference = reference;
        const registry = makeRegistry();
        registry.reference = reference;
        const artifacts = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [observation],
            registry,
            minimize: () => {
                throw error;
            },
        });
        return `${artifacts.reportJson}${artifacts.reportMarkdown}${artifacts.discrepanciesJsonl}`;
    };

    it('redacts an unexpected minimization error of a sensitive reference', () => {
        const serialized = minimizeWith(ReferenceKind.CoreLibs, new Error(PRIVATE_DIAGNOSTIC));

        expect(serialized).not.toContain('/Volumes/private');
        expect(serialized).not.toContain('SyntaxError');
        expect(serialized).toContain('[redacted]');
    });

    it('keeps neutral command errors and errors of public references', () => {
        const neutral = new DifferentialCliError(OperationStatus.Failed, 'The adapter stopped');

        expect(minimizeWith(ReferenceKind.CoreLibs, neutral)).toContain('The adapter stopped');
        expect(minimizeWith(ReferenceKind.Ubo, new Error('minimizer exploded'))).toContain('minimizer exploded');
    });

    it('lists every lifecycle issue in Markdown', () => {
        const markdown = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [makeDifference('||example.net^')],
            registry: makeRegistry([
                makeEntry('UBO-D001', '||example.net^', { [FIRST_REVISION]: 2 }),
                makeEntry('UBO-D002', '||unused.example.net^', { [FIRST_REVISION]: 1 }),
            ]),
        }).reportMarkdown;
        const section = markdown.slice(markdown.indexOf('## Lifecycle issues'), markdown.indexOf('## Clusters'));

        expect(section).toMatch(/\| 1 \| drift \| UBO-D001 \|.*2.*1/);
        expect(section).toMatch(/\| 1 \| stale \| UBO-D002 \|/);
    });

    it('states that a passed report has no lifecycle issues', () => {
        const markdown = DifferentialReport.create({
            metadata: makeMetadata(),
            observations: [],
            registry: makeRegistry(),
        }).reportMarkdown;

        expect(markdown).toContain('## Lifecycle issues\n\nNone.\n');
    });
});

describe('safe artifact output', () => {
    it('writes deterministic complete sets below an injected package .differential directory', () => {
        const packageRoot = makeValidPackageRoot(makeDirectory('agtree-report-output-'));
        const artifacts = makeArtifacts();
        const paths = DifferentialReport.write(artifacts, { packageRoot });
        const outputDirectory = path.join(realpathSync(packageRoot), '.differential');
        const firstManifest = JSON.parse(readFileSync(paths.manifest, 'utf8'));

        expect(paths.manifest).toBe(path.join(outputDirectory, 'current.json'));
        expect(paths.json).toBe(path.join(outputDirectory, firstManifest.generation, 'report.json'));
        expect(paths.markdown).toBe(path.join(outputDirectory, firstManifest.generation, 'report.md'));
        expect(paths.jsonl).toBe(path.join(outputDirectory, firstManifest.generation, 'discrepancies.jsonl'));
        expect(readFileSync(paths.json, 'utf8')).toBe(artifacts.reportJson);
        expect(readFileSync(paths.markdown, 'utf8')).toBe(artifacts.reportMarkdown);
        expect(readFileSync(paths.jsonl, 'utf8')).toBe(artifacts.discrepanciesJsonl);
        writeFileSync(path.join(path.dirname(paths.json), 'stale.txt'), 'stale');

        const secondPaths = DifferentialReport.write(artifacts, { packageRoot });

        expect(secondPaths.manifest).toBe(paths.manifest);
        expect(readFileSync(secondPaths.json, 'utf8')).toBe(artifacts.reportJson);
        expect(readFileSync(secondPaths.markdown, 'utf8')).toBe(artifacts.reportMarkdown);
        expect(readFileSync(secondPaths.jsonl, 'utf8')).toBe(artifacts.discrepanciesJsonl);
        expect(readdirSync(path.dirname(secondPaths.json)).sort())
            .toEqual(['discrepancies.jsonl', 'report.json', 'report.md']);
        expect(readdirSync(packageRoot, { recursive: true }).filter((name) => (
            /tmp|backup/i.test(String(name))
        ))).toEqual([]);
    });

    it('rejects a .differential symlink that escapes the injected package root', () => {
        const packageRoot = makeValidPackageRoot(makeDirectory('agtree-report-root-'));
        const outside = makeDirectory('agtree-report-outside-');
        symlinkSync(outside, path.join(packageRoot, '.differential'), 'dir');

        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot })).toThrow(/escape|symlink/i);
        expect(readdirSync(outside)).toEqual([]);
    });

    it('creates no broad output path when the package root is absent', () => {
        const packageRoot = makeDirectory('agtree-report-root-');
        const missingRoot = path.join(packageRoot, 'missing');

        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot: missingRoot })).toThrow(/root|path/i);
        expect(readdirSync(packageRoot)).toEqual([]);
    });

    it('supports an explicitly created nested temporary package root', () => {
        const packageRoot = makeDirectory('agtree-report-root-');
        mkdirSync(path.join(packageRoot, 'nested'));
        makeValidPackageRoot(path.join(packageRoot, 'nested'));

        expect(() => DifferentialReport.write(makeArtifacts(), {
            packageRoot: path.join(packageRoot, 'nested'),
        })).not.toThrow();
    });
});
