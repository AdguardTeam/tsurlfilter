import { spawnSync } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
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

import { AgTreeAstAdapter } from '../../scripts/differential/adapters/agtree-ast';
import { type CanonicalRecord, CanonicalRecords } from '../../scripts/differential/canon';
import { CandidateAdapterName } from '../../scripts/differential/commands/options';
import { UboComparisonSide, UboDifferential } from '../../scripts/differential/commands/ubo';
import type { UboMetadataOptions } from '../../scripts/differential/commands/ubo';
import { UboCorpus } from '../../scripts/differential/commands/ubo-corpus';
import { ReferenceKind } from '../../scripts/differential/explainers';
import type { KnownDifferenceRegistryData } from '../../scripts/differential/known-differences';
import type { LatestAcquisitionResult } from '../../scripts/shared/acquisition';
import type { UboDifferentialLock } from '../../scripts/shared/lock';
import { CorpusFileRole, LockFile, LockSchema } from '../../scripts/shared/lock';
import { UboSuite } from '../../scripts/shared/providers';
import { UboRecordKind } from '../../scripts/shared/providers/ubo-provider';
import { OperationStatus } from '../../scripts/shared/status';
import type {
    UboSandboxLineRecord,
    UboSandboxResult,
    UboSandboxSessionOpenResult,
} from '../../scripts/shared/ubo-sandbox';

const LOCK: UboDifferentialLock = {
    schema: LockSchema.UboDifferential,
    repositories: {
        uBO: {
            url: 'https://github.com/gorhill/uBlock.git',
            rawUrl: 'https://raw.githubusercontent.com/gorhill/uBlock/master',
            commit: 'a'.repeat(40),
            entry: 'src/js/static-filtering-parser.js',
            files: [{
                path: 'src/js/static-filtering-parser.js',
                bytes: 1,
                sha256: 'b'.repeat(64),
                role: CorpusFileRole.UboModule,
            }],
        },
        uAssets: {
            url: 'https://github.com/uBlockOrigin/uAssets.git',
            rawUrl: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master',
            commit: 'c'.repeat(40),
            files: [{
                path: 'filters/a.txt',
                bytes: 1,
                sha256: 'd'.repeat(64),
                role: CorpusFileRole.UboList,
            }],
        },
    },
};
const CANDIDATE_LOCK: UboDifferentialLock = {
    ...LOCK,
    repositories: {
        ...LOCK.repositories,
        uBO: { ...LOCK.repositories.uBO, commit: 'e'.repeat(40) },
    },
};

const METADATA: UboMetadataOptions = {
    now: () => new Date('2026-12-15T00:00:00.000Z'),
    git: (args: string[]) => (args[0] === 'rev-parse' ? 'f'.repeat(40) : ''),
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
    reference: ReferenceKind.Ubo,
    lock: 'ubo-differential.lock.json',
    entries: [],
});

const adapter = new AgTreeAstAdapter();
const networkCanonical = (overrides: Partial<CanonicalRecord> = {}): CanonicalRecord => ({
    ...CanonicalRecords.blank(),
    cls: 'network',
    subtype: 'network',
    accepted: true,
    exception: false,
    'net.pattern': '||example.com^',
    'net.isRegex': false,
    'net.anchors': { leftHostname: true, left: false, right: false },
    'net.modifiers': [],
    'net.types': [],
    'net.domainLists': [],
    ...overrides,
} as CanonicalRecord);

const record = (overrides: Partial<UboSandboxLineRecord> = {}): UboSandboxLineRecord => ({
    file: 'filters/a.txt',
    line: 1,
    lineEnd: 1,
    text: '||example.com^',
    cond: [],
    hint: null,
    affinity: null,
    active: true,
    chainActive: true,
    accepted: true,
    exception: false,
    type: 1,
    flavor: 1,
    network: true,
    regex: false,
    error: null,
    unsupported: false,
    thrown: false,
    xpathUnvalidated: false,
    canonical: networkCanonical(),
    ...overrides,
});

const sandbox = (...records: UboSandboxLineRecord[]): UboSandboxResult => ({
    status: OperationStatus.Passed,
    header: {
        kind: UboRecordKind.Header,
        side: 'ubo',
        suite: UboSuite.Small,
        env: ['ublock', 'firefox', 'html_filtering', 'native_css_has'],
        options: {
            trustedSource: true,
            maxTokenLength: 7,
            nativeCssHas: true,
            canFilterResponseBody: true,
            interactive: true,
        },
        includes: [],
        files: [{
            file: 'filters/a.txt',
            bytes: 1,
            sha256: 'e'.repeat(64),
        }],
    },
    footer: {
        kind: UboRecordKind.Footer,
        files: 1,
        lines: records.length,
        records: records.length,
        empty: 0,
        inactive: 0,
        xpathUnvalidated: 0,
        fileCounts: [{
            file: 'filters/a.txt',
            lines: records.length,
            records: records.length,
            empty: 0,
            inactive: 0,
            xpathUnvalidated: 0,
        }],
    },
    records,
});

/**
 * Creates a reference evaluator that mirrors AGTree canon unless a line is overridden.
 *
 * @param overrides Reference canonical records keyed by exact input.
 *
 * @returns Open evaluator result.
 */
const evaluator = (
    overrides: Record<string, CanonicalRecord> = {},
): UboSandboxSessionOpenResult => ({
    status: OperationStatus.Passed,
    evaluator: {
        keptRanges: async (source: string) => ({
            status: OperationStatus.Passed,
            keptRanges: [0, source.length],
        }),
        evaluate: async (lines: readonly string[]) => ({
            status: OperationStatus.Passed,
            records: lines.map((text, index) => ({
                ...record({ text, line: index + 1, lineEnd: index + 1 }),
                canonical: overrides[text]
                    ?? adapter.toCanonical([text])[0],
            })),
        }),
        close: async () => undefined,
    },
});

const directories: string[] = [];
const makePackageRoot = (createDist = true): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-ubo-command-'));
    directories.push(root);
    writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
    writeFileSync(path.join(root, '.gitignore'), '.differential/\n');
    mkdirSync(path.join(root, 'src'));
    writeFileSync(path.join(root, 'src', 'index.ts'), 'export {};\n');
    if (createDist) {
        mkdirSync(path.join(root, 'dist'));
        writeFileSync(path.join(root, 'dist', 'index.js'), 'export {};\n');
    }
    mkdirSync(path.join(root, 'test', 'differential'), { recursive: true });
    writeFileSync(
        path.join(root, 'test', 'differential', 'ubo-differential.lock.json'),
        LockFile.stringify(LOCK),
    );
    const filler = Array.from({ length: 48 }, (_, index) => `||filler${index}.example.com^`);
    const fixture = [
        '! Title: uBO fixture',
        '! Last modified: 2026-12-15',
        '||fixture.example.com^',
        ...filler,
        '||second.example.org^$script',
        'example.com##.fixture',
        'example.org##+js(set, foo, bar)',
        '||third.example.net^$third-party',
        '||fourth.example.io^$domain=example.com|~static.example.org',
        'example.net##.other',
        'example.dev##^script:has-text(ad)',
        '! trailing comment',
    ].join('\n');
    mkdirSync(path.join(root, 'test', 'fixtures'), { recursive: true });
    writeFileSync(path.join(root, 'test', 'fixtures', 'ubo-filters.txt'), fixture);
    const git = spawnSync('git', ['init', '--quiet'], { cwd: root, encoding: 'utf8' });
    if (git.status !== 0) {
        throw new Error(`Unable to initialize test Git repository: ${git.stderr}`);
    }
    return root;
};

const candidateResult = (root: string): LatestAcquisitionResult => {
    const candidateLockPath = path.join(root, 'cache', 'candidate.lock.json');
    return {
        status: OperationStatus.Passed,
        state: 'cold' as never,
        cacheDirectory: path.join(root, 'cache'),
        manifestPath: path.join(root, 'cache', 'manifest.json'),
        manifest: {
            schema: 'agtree-corpus-manifest/1',
            lockSha256: '0'.repeat(64),
            repositories: {},
            files: [],
        },
        candidateLock: CANDIDATE_LOCK,
        candidateLockPath,
        diff: {
            revisions: {
                added: [],
                removed: [],
                changed: [{
                    repository: 'uBO',
                    before: LOCK.repositories.uBO.commit,
                    after: CANDIDATE_LOCK.repositories.uBO.commit,
                }],
            },
            files: { added: [], removed: [], changed: [] },
        },
    };
};

afterEach(() => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('uBO differential command', () => {
    it('uses the pinned cache and fixture corpora offline without resolving a candidate', async () => {
        const root = makePackageRoot();
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            minimize: false,
            limit: 5,
            writeReport: true,
            captureArtifacts: true,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo'],
            runSandbox: async () => sandbox(record()),
            openEvaluator: async () => evaluator(),
            acquireLatest: async () => {
                throw new Error('The pinned run must not resolve a candidate revision');
            },
        });

        expect(result.status, result.reason).toBe(OperationStatus.Passed);
        expect(result.reports).toHaveLength(1);
        expect(result.reports[0].side).toBe(UboComparisonSide.Pinned);
        expect(result.reports[0].paths?.json).toBeDefined();
        expect(existsSync(result.reports[0].paths!.json)).toBe(true);
        expect(result.reports[0].report?.meta.refs.uBO).toBe(LOCK.repositories.uBO.commit);
        expect(result.reports[0].report?.meta.refs.mode).toBe('pinned');
        expect(result.reports[0].report?.meta.method.dialect)
            .toBe('ublock,firefox,html_filtering,native_css_has');
        expect(result.reports[0].report?.meta.method.corpusSuites)
            .toEqual(['uassets', 'fixture', 'mutants']);
        expect(result.reports[0].report?.meta.method.parserOptions).toMatchObject({
            trustedSource: true,
            maxTokenLength: 7,
        });
        expect(result.reports[0].report?.meta.commandLine).toEqual(['pnpm', 'test:differential:ubo']);
        const corpusNames = result.reports[0].report!.meta.corpus.map((entry) => entry.name);
        expect(corpusNames).toContain('fixtures/ubo-filters.txt');
        expect(corpusNames.some((name) => name.startsWith('mutants/'))).toBe(true);
        expect(result.reports[0].totals.lines).toBeGreaterThan(0);
    });

    it('checks the complete fixture for list defects and keeps them out of the registry checks', async () => {
        const root = makePackageRoot();
        const fixturePath = path.join(root, 'test', 'fixtures', 'ubo-filters.txt');
        writeFileSync(fixturePath, `${readFileSync(fixturePath, 'utf8')}\n||192.0.2.10^$network\n`);
        const { reports, status } = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            registry: emptyRegistry(),
            minimize: false,
            limit: 5,
            writeReport: false,
            metadata: METADATA,
            filterListDefects: [{
                text: '||example.com^',
                provenance: { file: 'filters/a.txt', line: 1, text: '||example.com^' },
                explanation: 'example.com is a test domain',
                references: ['https://example.org/issues/1'],
            }],
            runSandbox: async () => sandbox(record()),
            openEvaluator: async () => evaluator(),
        });

        expect(status).toBe(OperationStatus.Passed);
        expect(reports[0].report.filterListDefects.map((defect) => defect.text)).toEqual([
            '||192.0.2.10^$network',
            '||example.com^',
        ]);
        expect(reports[0].report.lifecycle).toEqual([]);
    });

    it('compares and counts only active logical lines of the fixture', async () => {
        const root = makePackageRoot();
        const inactive = '!#if env_other\n||inactive.example.com^\n!#endif\n';
        const fixture = [
            '||first.example.com^',
            '',
            `${inactive}example.com##+js(set, \\`,
            '    foo, bar)',
            '||second.example.com^',
            '',
        ].join('\n');
        writeFileSync(path.join(root, 'test', 'fixtures', 'ubo-filters.txt'), fixture);
        const start = fixture.indexOf(inactive);
        const runWith = async (limit?: number) => {
            const seen: string[][] = [];
            const opened = evaluator();
            const result = await UboDifferential.run({
                packageRoot: root,
                cacheRoot: path.join(root, 'cache'),
                registry: emptyRegistry(),
                minimize: false,
                limit,
                writeReport: false,
                metadata: METADATA,
                runSandbox: async () => sandbox(record()),
                openEvaluator: async () => ({
                    ...opened,
                    evaluator: {
                        ...opened.evaluator!,
                        keptRanges: async () => ({
                            status: OperationStatus.Passed,
                            keptRanges: [0, start, start + inactive.length, fixture.length],
                        }),
                        evaluate: async (lines: readonly string[]) => {
                            seen.push([...lines]);
                            return opened.evaluator!.evaluate(lines);
                        },
                    },
                }),
            });
            return { seen, totals: result.reports[0].totals };
        };

        const { seen } = await runWith();
        expect(seen[0]).toEqual([
            '||first.example.com^',
            'example.com##+js(set,foo, bar)',
            '||second.example.com^',
        ]);
        expect(seen.flat().some((line) => line.includes('inactive'))).toBe(false);
        // One uAssets line, three fixture lines, and two lines for each of the three mutant documents.
        expect((await runWith(10)).totals.lines).toBe(10);
        expect((await runWith(11)).totals.lines).toBe(10);
    });

    it('returns the failure of the uBO preparser', async () => {
        const root = makePackageRoot();
        const opened = evaluator();
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            registry: emptyRegistry(),
            writeReport: false,
            metadata: METADATA,
            runSandbox: async () => sandbox(record()),
            openEvaluator: async () => ({
                ...opened,
                evaluator: {
                    ...opened.evaluator!,
                    keptRanges: async () => ({ status: OperationStatus.Failed, error: 'preparser failed' }),
                },
            }),
        });

        expect(result).toMatchObject({ status: OperationStatus.Failed, reason: 'preparser failed', reports: [] });
    });

    it('reports the revisions that the registry does not cover', async () => {
        const root = makePackageRoot();
        const runWith = async (options: { suite?: UboSuite; candidateLock?: UboDifferentialLock }) => {
            const { suite, candidateLock } = options;
            const { reports } = await UboDifferential.run({
                packageRoot: root,
                cacheRoot: path.join(root, 'cache'),
                suite,
                latest: candidateLock !== undefined,
                registry: emptyRegistry(),
                minimize: false,
                writeReport: false,
                metadata: METADATA,
                runSandbox: async () => sandbox(record()),
                openEvaluator: async () => evaluator(),
                acquireLatest: async () => ({ ...candidateResult(root), candidateLock: candidateLock ?? LOCK }),
            });
            return reports.map(({ partial, unregisteredRevisions, report }) => {
                expect(report.meta.method).toMatchObject({ partial, unregisteredRevisions });
                return { partial, unregisteredRevisions };
            });
        };
        const exact = { partial: false, unregisteredRevisions: [] };
        const unregistered = (lock: UboDifferentialLock, suite: UboSuite) => ({
            partial: true,
            unregisteredRevisions: [UboCorpus.revision(lock, suite)],
        });

        expect(await runWith({ suite: UboSuite.Small })).toEqual([exact]);
        expect(await runWith({ suite: UboSuite.Full })).toEqual([unregistered(LOCK, UboSuite.Full)]);
        expect(await runWith({ candidateLock: LOCK })).toEqual([exact, exact]);
        expect(await runWith({ candidateLock: CANDIDATE_LOCK })).toEqual([
            exact,
            unregistered(CANDIDATE_LOCK, UboSuite.Small),
        ]);
    });

    it.each([10, 40])('allocates the limit %d across suite, fixture, and every mutant kind', async (limit) => {
        const root = makePackageRoot();
        const seen: string[] = [];
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            minimize: false,
            limit,
            writeReport: false,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo', '--limit', String(limit)],
            runSandbox: async () => sandbox(record()),
            openEvaluator: async () => {
                const opened = evaluator();
                return {
                    status: opened.status,
                    evaluator: {
                        ...opened.evaluator!,
                        evaluate: async (lines: readonly string[]) => {
                            seen.push(...lines);
                            return opened.evaluator!.evaluate(lines);
                        },
                        close: async () => undefined,
                    },
                };
            },
        });

        expect(result.status, result.reason).toBe(OperationStatus.Passed);
        expect(result.reports[0].totals.lines).toBe(limit);
        expect(result.reports[0].totals.lists).toBe(5);
        const { corpus } = result.reports[0].report!.meta;
        expect(corpus.map((entry) => entry.name).sort()).toEqual([
            'filters/a.txt',
            'fixtures/ubo-filters.txt',
            'mutants/ubo-filters.txt#domain',
            'mutants/ubo-filters.txt#exception',
            'mutants/ubo-filters.txt#suffix',
        ]);
        expect(corpus.every((entry) => entry.lines > 0)).toBe(true);
        expect(corpus.reduce((total, entry) => total + entry.lines, 0)).toBe(limit);
        expect(seen).toContain('||fixture.example.com^$domain=example.com|~static.example.org');
        expect(seen).toContain('@@||fixture.example.com^');
        expect(seen).toContain('||fixture.example.com^$third-party');
    });

    it.each([1, 2, 4])('derives corpusSuites from observed records at limit %d', async (limit) => {
        const root = makePackageRoot();
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            minimize: false,
            limit,
            writeReport: false,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo', '--limit', String(limit)],
            runSandbox: async () => sandbox(record()),
            openEvaluator: async () => evaluator(),
        });

        expect(result.status, result.reason).toBe(OperationStatus.Passed);
        const report = result.reports[0].report!;
        const corpusNames = report.meta.corpus.map((entry) => entry.name);
        const observedSuites = ['uassets', 'fixture', 'mutants'].filter((suite) => {
            if (suite === 'uassets') {
                return corpusNames.some((name) => !name.startsWith('fixtures/') && !name.startsWith('mutants/'));
            }
            if (suite === 'fixture') {
                return corpusNames.some((name) => name.startsWith('fixtures/'));
            }
            return corpusNames.some((name) => name.startsWith('mutants/'));
        });

        expect(report.totals.lines).toBe(limit);
        expect(report.totals.lists).toBe(corpusNames.length);
        expect(report.meta.corpus.every((entry) => entry.lines > 0)).toBe(true);
        expect(report.meta.corpus.reduce((total, entry) => total + entry.lines, 0)).toBe(limit);
        expect(report.meta.method.corpusSuites).toEqual(observedSuites);
        if (limit === 1) {
            expect(corpusNames).toEqual(['filters/a.txt']);
            expect(report.meta.method.corpusSuites).toEqual(['uassets']);
        }
        if (limit === 2) {
            expect(corpusNames).toEqual(['filters/a.txt', 'fixtures/ubo-filters.txt']);
            expect(report.meta.method.corpusSuites).toEqual(['uassets', 'fixture']);
        }
        if (limit === 4) {
            expect(corpusNames).toEqual([
                'filters/a.txt',
                'fixtures/ubo-filters.txt',
                'mutants/ubo-filters.txt#suffix',
                'mutants/ubo-filters.txt#exception',
            ]);
            expect(report.meta.method.corpusSuites).toEqual(['uassets', 'fixture', 'mutants']);
        }
    });

    it('classifies only unclassified candidate-only clusters as new upstream syntax', async () => {
        const root = makePackageRoot();
        const scriptletInput = 'example.com##+js(acl, foo\\,bar)';
        const patternInput = '||second.example.org^$script';
        const scriptletRight = adapter.toCanonical([scriptletInput])[0];
        const scriptletReference: CanonicalRecord = {
            ...scriptletRight,
            'scr.args': ['acl', 'foo,bar'],
        };
        const patternRight = adapter.toCanonical([patternInput])[0];
        const patternReference: CanonicalRecord = {
            ...patternRight,
            'net.pattern': '||reference.example^',
        };
        const isCandidate = (lock: UboDifferentialLock) => (
            lock.repositories.uBO.commit === CANDIDATE_LOCK.repositories.uBO.commit
        );
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            latest: true,
            minimize: false,
            writeReport: false,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo', '--latest'],
            runSandbox: async (options) => sandbox(
                record({
                    line: 1,
                    text: scriptletInput,
                    canonical: isCandidate(options.lock) ? scriptletReference : scriptletRight,
                }),
                record({
                    line: 2,
                    text: patternInput,
                    canonical: isCandidate(options.lock) ? patternReference : patternRight,
                }),
            ),
            openEvaluator: async () => evaluator(),
            acquireLatest: async () => candidateResult(root),
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.candidateDiff?.candidateOnly).toHaveLength(2);
        expect(result.candidateDiff?.newUpstreamSyntax).toHaveLength(1);
        expect(result.candidateDiff?.newUpstreamSyntax[0].input).toBe(patternInput);
        expect(result.candidateDiff?.newUpstreamSyntax[0].class).toBe('unexplained');
        expect(result.candidateDiff?.candidateOnly.find((entry) => entry.input === scriptletInput)?.class)
            .toBe('normalization-difference');
    });

    it('fails with unexplained differences when the pinned registry is empty', async () => {
        const root = makePackageRoot();
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            minimize: false,
            writeReport: false,
            captureArtifacts: true,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo'],
            runSandbox: async () => sandbox(record({ canonical: networkCanonical({ accepted: false }) })),
            openEvaluator: async () => evaluator(),
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reports[0].report?.lifecycle).toHaveLength(1);
    });

    it('returns infrastructure status without a report when the cache is unavailable', async () => {
        const root = makePackageRoot();
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            minimize: false,
            writeReport: true,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo'],
            runSandbox: async () => ({
                status: OperationStatus.InfraUnavailable,
                error: 'Cached file is unavailable',
                records: [],
            }),
            openEvaluator: async () => evaluator(),
        });

        expect(result.status).toBe(OperationStatus.InfraUnavailable);
        expect(result.reports).toEqual([]);
        expect(existsSync(path.join(root, '.differential'))).toBe(false);
    });

    it('fails before the sandbox when the built entry point is missing', async () => {
        const root = makePackageRoot(false);
        let called = false;
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            registry: emptyRegistry(),
            runSandbox: async () => {
                called = true;
                return sandbox(record());
            },
            openEvaluator: async () => evaluator(),
        });

        expect(result.status).toBe(OperationStatus.InfraUnavailable);
        expect(result.reason).toContain('Build the AGTree package');
        expect(called).toBe(false);
    });

    it('fails with exit-one semantics for an invalid pinned lock schema', async () => {
        const root = makePackageRoot();
        writeFileSync(
            path.join(root, 'test', 'differential', 'ubo-differential.lock.json'),
            '{ "schema": "wrong" }\n',
        );
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            registry: emptyRegistry(),
            runSandbox: async () => sandbox(record()),
            openEvaluator: async () => evaluator(),
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reason).toContain('invalid');
    });

    it('returns infrastructure status for a missing pinned lock file', async () => {
        const root = makePackageRoot();
        rmSync(path.join(root, 'test', 'differential', 'ubo-differential.lock.json'));
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            registry: emptyRegistry(),
            runSandbox: async () => sandbox(record()),
            openEvaluator: async () => evaluator(),
        });

        expect(result.status).toBe(OperationStatus.InfraUnavailable);
        expect(result.reason).toContain('unavailable');
    });

    it('fails with exit-one semantics for an invalid known-difference registry', async () => {
        const root = makePackageRoot();
        mkdirSync(path.join(root, 'test', 'differential', 'known-differences'), { recursive: true });
        writeFileSync(
            path.join(root, 'test', 'differential', 'known-differences', 'ubo.json'),
            '{ "reference": "ubo", "entries": "wrong" }\n',
        );
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            runSandbox: async () => sandbox(record()),
            openEvaluator: async () => evaluator(),
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reason).toContain('registry');
    });

    it('runs the pinned baseline and candidate separately without replacing the pinned lock', async () => {
        const root = makePackageRoot();
        const lockPath = path.join(root, 'test', 'differential', 'ubo-differential.lock.json');
        const pinnedBytes = readFileSync(lockPath, 'utf8');
        const locks: string[] = [];
        const candidateCanonical = networkCanonical({ 'net.pattern': '||candidate.example^' });
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            latest: true,
            minimize: false,
            limit: 5,
            writeReport: true,
            captureArtifacts: true,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo', '--latest'],
            runSandbox: async (options) => {
                locks.push(options.lock.repositories.uBO.commit);
                return sandbox(record({
                    canonical: options.lock.repositories.uBO.commit === CANDIDATE_LOCK.repositories.uBO.commit
                        ? candidateCanonical
                        : networkCanonical(),
                }));
            },
            openEvaluator: async (options) => evaluator(
                options.lock.repositories.uBO.commit === CANDIDATE_LOCK.repositories.uBO.commit
                    ? { '||fixture.example.com^': candidateCanonical }
                    : {},
            ),
            acquireLatest: async () => candidateResult(root),
        });

        expect(locks).toEqual([
            LOCK.repositories.uBO.commit,
            CANDIDATE_LOCK.repositories.uBO.commit,
        ]);
        expect(readFileSync(lockPath, 'utf8')).toBe(pinnedBytes);
        expect(result.reports).toHaveLength(2);
        expect(result.reports.map((report) => report.side)).toEqual([
            UboComparisonSide.Pinned,
            UboComparisonSide.Candidate,
        ]);
        expect(result.reports[1].report?.meta.refs.uBO).toBe(CANDIDATE_LOCK.repositories.uBO.commit);
        expect(result.reports[1].report?.meta.refs.mode).toBe('candidate');
        const candidateLockPath = path.join(root, '.differential', 'ubo-candidate', 'candidate.lock.json');
        const candidateDiffPath = path.join(root, '.differential', 'ubo-candidate', 'candidate.diff.json');
        expect(existsSync(candidateLockPath)).toBe(true);
        expect(existsSync(candidateDiffPath)).toBe(true);
        expect(JSON.parse(readFileSync(candidateLockPath, 'utf8')).repositories.uBO.commit)
            .toBe(CANDIDATE_LOCK.repositories.uBO.commit);
        const candidateDiff = JSON.parse(readFileSync(candidateDiffPath, 'utf8'));
        expect(candidateDiff.schema).toBe('agtree-ubo-candidate-diff/1');
        expect(candidateDiff.revisions.changed).toHaveLength(1);
        expect(result.candidateDiff?.newUpstreamSyntax.length).toBeGreaterThan(0);
        expect(result.candidateDiff?.newUpstreamSyntax[0].input).toBeDefined();
        expect(result.reports[1].candidateLockPath).toBe(candidateLockPath);
        expect(result.reports[1].candidateDiffPath).toBe(candidateDiffPath);
    });

    it('reports a failure if the pinned lock changes during a run', async () => {
        const root = makePackageRoot();
        const lockPath = path.join(root, 'test', 'differential', 'ubo-differential.lock.json');
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            minimize: false,
            writeReport: false,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo'],
            runSandbox: async () => {
                writeFileSync(lockPath, '{ "schema": "changed" }\n');
                return sandbox(record());
            },
            openEvaluator: async () => evaluator(),
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reason).toContain('pinned');
    });

    it('asserts minimized inputs reproduce the cluster and stay shorter', async () => {
        const root = makePackageRoot();
        const original = '||example.com^$third-party';
        const minimized = '||example.com^';
        const reference = networkCanonical({ 'net.pattern': '||other.example^' });
        const originalReference = networkCanonical({
            'net.pattern': '||other.example^',
            'net.modifiers': [['third-party', false, null]],
        });
        const evaluatorResult = evaluator({
            [original]: originalReference,
            [minimized]: reference,
        });
        const { evaluate, keptRanges } = (evaluatorResult.evaluator!);
        let minimizedCalls = 0;
        evaluatorResult.evaluator = {
            keptRanges,
            evaluate: async (lines: readonly string[]) => {
                if (lines.includes(minimized)) {
                    minimizedCalls += 1;
                }
                return evaluate(lines);
            },
            close: async () => undefined,
        };
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            minimize: true,
            writeReport: false,
            captureArtifacts: true,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo'],
            runSandbox: async () => sandbox(record({ text: original, canonical: originalReference })),
            openEvaluator: async () => evaluatorResult,
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(minimizedCalls).toBeGreaterThan(0);
        expect(result.reports[0].minimization?.minimized).toBe(1);
        expect(result.reports[0].minimization?.unavailable).toBe(0);
        const artifact = result.reports[0].artifacts;
        expect(artifact?.discrepanciesJsonl).toContain(minimized);
    });

    it('does not silently fall back to the original input when minimization cannot shorten it', async () => {
        const root = makePackageRoot();
        const reference = networkCanonical({ 'net.pattern': '||other.example^' });
        const result = await UboDifferential.run({
            packageRoot: root,
            cacheRoot: path.join(root, 'cache'),
            suite: UboSuite.Small,
            adapters: [CandidateAdapterName.Ast],
            registry: emptyRegistry(),
            minimize: true,
            writeReport: false,
            captureArtifacts: true,
            metadata: METADATA,
            commandLine: ['pnpm', 'test:differential:ubo'],
            runSandbox: async () => sandbox(record({ canonical: reference })),
            openEvaluator: async () => evaluator({ '||example.com^': reference }),
        });

        expect(result.status).toBe(OperationStatus.Failed);
        expect(result.reports[0].minimization?.unavailable).toBe(1);
        const discrepancies = result.reports[0].artifacts?.discrepanciesJsonl
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line));
        expect(discrepancies).toHaveLength(1);
        expect(discrepancies?.[0].minimizedInput).toBeUndefined();
    });
});
