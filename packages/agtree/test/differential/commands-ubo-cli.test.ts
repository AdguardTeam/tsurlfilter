import { spawnSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';

import {
    CorpusFileRole,
    LockFile,
    LockSchema,
    type UboDifferentialLock,
} from '../../scripts/shared/lock';
import { OperationStatus } from '../../scripts/shared/status';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLI_ENTRY = path.join(PACKAGE_ROOT, 'scripts', 'differential', 'commands', 'ubo-cli.ts');
const CLI_FIXTURE = path.join(
    PACKAGE_ROOT,
    'test',
    'differential',
    'fixtures',
    'ubo-cli-fixture.ts',
);
const temporaryDirectories: string[] = [];

const LOCK: UboDifferentialLock = {
    schema: LockSchema.UboDifferential,
    repositories: {
        uBO: {
            url: 'https://github.com/gorhill/uBlock.git',
            rawUrl: 'https://raw.githubusercontent.com/gorhill/uBlock',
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
            rawUrl: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets',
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

/**
 * Creates a temporary package root independent of the repository dist output.
 *
 * @param options Fixture options.
 * @param options.createDist Whether the built entry point exists.
 * @param options.fixtureText Committed fixture contents.
 *
 * @returns Package root path.
 */
const makeFixtureRoot = (options: { createDist?: boolean; fixtureText?: string } = {}): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'agtree-ubo-cli-'));
    temporaryDirectories.push(root);
    writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
    writeFileSync(path.join(root, '.gitignore'), '.differential/\n');
    mkdirSync(path.join(root, 'src'));
    writeFileSync(path.join(root, 'src', 'index.ts'), 'export {};\n');
    if (options.createDist !== false) {
        mkdirSync(path.join(root, 'dist'));
        writeFileSync(path.join(root, 'dist', 'index.js'), 'export {};\n');
    }
    mkdirSync(path.join(root, 'test', 'differential'), { recursive: true });
    writeFileSync(
        path.join(root, 'test', 'differential', 'ubo-differential.lock.json'),
        LockFile.stringify(LOCK),
    );
    mkdirSync(path.join(root, 'test', 'fixtures'), { recursive: true });
    writeFileSync(
        path.join(root, 'test', 'fixtures', 'ubo-filters.txt'),
        options.fixtureText ?? '||fixture.example.com^\nexample.com##.fixture\n',
    );
    const git = spawnSync('git', ['init', '--quiet'], { cwd: root, encoding: 'utf8' });
    if (git.status !== 0) {
        throw new Error(`Unable to initialize fixture Git repository: ${git.stderr}`);
    }
    return root;
};

/**
 * Runs the CLI fixture process against one temporary package root.
 *
 * @param root Temporary package root.
 * @param fixtureCase Fixture case.
 * @param argv Command arguments without the program name.
 *
 * @returns Completed process output.
 */
const runFixtureCli = (root: string, fixtureCase: string, ...argv: string[]) => spawnSync(
    process.execPath,
    ['--no-warnings', '--import', 'tsx', CLI_FIXTURE, ...argv],
    {
        cwd: PACKAGE_ROOT,
        encoding: 'utf8',
        env: {
            ...process.env,
            AGTREE_UBO_FIXTURE_ROOT: root,
            AGTREE_UBO_FIXTURE_CACHE: path.join(root, 'cache'),
            AGTREE_UBO_FIXTURE_CASE: fixtureCase,
        },
        timeout: 120_000,
    },
);

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('uBO differential CLI process', () => {
    it('uses a temporary package root and records the actual CLI arguments', () => {
        const root = makeFixtureRoot();
        const result = runFixtureCli(
            root,
            'pass',
            '--suite',
            'full',
            '--limit',
            '10',
            '--adapters',
            'ast',
            '--no-minimize',
        );

        expect(result.error).toBeUndefined();
        expect(result.signal).toBeNull();
        expect(result.status).toBe(0);
        const summary = JSON.parse(result.stdout);
        expect(summary.status).toBe(OperationStatus.Passed);
        expect(summary.reports[0].side).toBe('pinned');
        expect(summary.reports[0].paths.json).toMatch(/^\.differential\/ubo\//u);
        const report = JSON.parse(readFileSync(path.join(root, summary.reports[0].paths.json), 'utf8'));
        expect(report.meta.commandLine).toEqual([
            'pnpm', 'test:differential:ubo',
            '--suite', 'full', '--limit', '10', '--adapters', 'ast', '--no-minimize',
        ]);
        expect(summary.reports[0].partial).toBe(true);
        expect(summary.reports[0].unregisteredRevisions).toEqual([
            expect.stringMatching(/^ubo:[0-9a-f]{12}:full$/u),
        ]);
        expect(report.meta.method.suite).toBe('full');
        expect(report.meta.method.limit).toBe(10);
        expect(report.meta.method.adapters).toEqual(['ast']);
        expect(report.meta.method.dialect).toBe('ublock,firefox,html_filtering,native_css_has');
    }, 120_000);

    it('exits one for unexplained differences', () => {
        const root = makeFixtureRoot();
        const result = runFixtureCli(root, 'fail', '--no-minimize');

        expect(result.status).toBe(1);
        const summary = JSON.parse(result.stdout);
        expect(summary.status).toBe(OperationStatus.Failed);
        expect(summary.reports[0].status).toBe(OperationStatus.Failed);
        expect(summary.reports[0].lifecycle).toBeGreaterThan(0);
    }, 120_000);

    it('exits three when the selected corpora are empty', () => {
        const root = makeFixtureRoot({ fixtureText: '' });
        const result = runFixtureCli(root, 'skip', '--no-minimize');

        expect(result.status).toBe(3);
        const summary = JSON.parse(result.stdout);
        expect(summary.status).toBe(OperationStatus.Skipped);
        expect(summary.reports).toEqual([]);
    }, 120_000);

    it('exits two for a missing built entry point before starting a sandbox', () => {
        const root = makeFixtureRoot({ createDist: false });
        const result = runFixtureCli(root, 'pass', '--no-minimize');

        expect(result.status).toBe(2);
        const summary = JSON.parse(result.stdout);
        expect(summary.status).toBe(OperationStatus.InfraUnavailable);
        expect(summary.reason).toContain('Build the AGTree package');
        expect(summary.reports).toEqual([]);
    }, 120_000);

    it('runs --latest against a separate candidate lock without replacing the pinned lock', () => {
        const root = makeFixtureRoot();
        const lockPath = path.join(root, 'test', 'differential', 'ubo-differential.lock.json');
        const before = readFileSync(lockPath, 'utf8');
        const result = runFixtureCli(root, 'pass', '--latest', '--no-minimize');
        const after = readFileSync(lockPath, 'utf8');

        expect(result.status).toBe(0);
        expect(after).toBe(before);
        const summary = JSON.parse(result.stdout);
        expect(summary.status).toBe(OperationStatus.Passed);
        expect(summary.reports.map((report: { side: string }) => report.side))
            .toEqual(['pinned', 'candidate']);
        expect(summary.candidateDiff).toMatchObject({
            baselineOnly: 0,
            candidateOnly: 0,
            newUpstreamSyntax: [],
            common: 0,
        });
        const candidateLockPath = path.join(root, summary.reports[1].candidateLock);
        const candidateDiffPath = path.join(root, summary.reports[1].candidateDiff);
        expect(JSON.parse(readFileSync(candidateLockPath, 'utf8')).repositories.uBO.commit)
            .toBe('e'.repeat(40));
        expect(JSON.parse(readFileSync(candidateDiffPath, 'utf8')).schema)
            .toBe('agtree-ubo-candidate-diff/1');
    }, 120_000);

    it.each([
        ['--unknown'],
        ['--adapters', 'ast,../escape'],
        ['--limit', '0'],
    ])('exits one for invalid arguments %j before reading package state', (...argv) => {
        const result = spawnSync(process.execPath, [
            '--no-warnings',
            '--import',
            'tsx',
            CLI_ENTRY,
            ...argv,
        ], {
            cwd: PACKAGE_ROOT,
            encoding: 'utf8',
            timeout: 120_000,
        });

        expect(result.status).toBe(1);
        expect(JSON.parse(result.stdout).status).toBe(OperationStatus.Failed);
    }, 120_000);
});
