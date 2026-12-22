import { spawnSync } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    realpathSync,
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

import { ReferenceKind } from '../../scripts/differential/explainers';
import { DifferentialReport, type DifferentialReportArtifacts } from '../../scripts/differential/report';
import type { ReportMetadata } from '../../scripts/shared/report-metadata';
import { RuntimeKind } from '../../scripts/shared/runtime-kind';

const FAILPOINT = 'AGTREE_DIFFERENTIAL_FAILPOINT';
const CHILD_ENTRY = fileURLToPath(new URL('./fixtures/report-write-child.ts', import.meta.url));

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
    method: {},
    commandLine: [],
    recordedAt: '2026-12-15T00:00:00.000Z',
    warnings: [],
});

const makeArtifacts = (): DifferentialReportArtifacts => DifferentialReport.create({
    metadata: makeMetadata(),
    observations: [],
    registry: { reference: ReferenceKind.Ubo, lock: 'test.lock.json', entries: [] },
});

const directories: string[] = [];
const runGit = (root: string, args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
const initializeGitRepository = (root: string): void => {
    const result = spawnSync('git', ['init', '--quiet'], { cwd: root, encoding: 'utf8' });
    if (result.status !== 0) {
        throw new Error(`Unable to initialize test Git repository: ${result.stderr}`);
    }
};
const makePackageRoot = (prefix = 'agtree-output-recovery-'): string => {
    const root = mkdtempSync(path.join(tmpdir(), prefix));
    directories.push(root);
    writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
    writeFileSync(path.join(root, '.gitignore'), '.differential/\n.differential-tmp-*/\n');
    initializeGitRepository(root);
    return root;
};

const manifestPath = (packageRoot: string): string => path.join(packageRoot, '.differential', 'current.json');

const currentGeneration = (packageRoot: string): string => {
    const manifest = JSON.parse(readFileSync(manifestPath(packageRoot), 'utf8')) as { generation: string };
    return manifest.generation;
};

const expectCompleteSet = (packageRoot: string, artifacts: DifferentialReportArtifacts): void => {
    const generationDirectory = path.join(packageRoot, '.differential', currentGeneration(packageRoot));
    expect(readFileSync(path.join(generationDirectory, 'report.json'), 'utf8')).toBe(artifacts.reportJson);
    expect(readFileSync(path.join(generationDirectory, 'report.md'), 'utf8')).toBe(artifacts.reportMarkdown);
    expect(readFileSync(path.join(generationDirectory, 'discrepancies.jsonl'), 'utf8'))
        .toBe(artifacts.discrepanciesJsonl);
};

const temporaryPaths = (packageRoot: string): string[] => (
    readdirSync(packageRoot, { recursive: true }) as string[]
).filter((name) => /tmp|backup/i.test(name));

const runChild = (packageRoot: string, mode: 'write' | 'kill') => spawnSync(
    process.execPath,
    ['--import', 'tsx', CHILD_ENTRY, packageRoot, mode],
    { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test' } },
);

afterEach(() => {
    delete process.env[FAILPOINT];
    for (const directory of directories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('package-root validation', () => {
    it('rejects a root without the intended package identity', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-invalid-root-'));
        directories.push(root);
        writeFileSync(path.join(root, '.gitignore'), '.differential/\n');

        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot: root }))
            .toThrow(/package\.json|package identity/i);
    });

    it('rejects the wrong package identity and missing ignore coverage', () => {
        const wrongIdentity = mkdtempSync(path.join(tmpdir(), 'agtree-wrong-root-'));
        directories.push(wrongIdentity);
        writeFileSync(path.join(wrongIdentity, 'package.json'), '{"name":"example-package"}\n');
        writeFileSync(path.join(wrongIdentity, '.gitignore'), '.differential/\n');
        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot: wrongIdentity }))
            .toThrow(/package identity|@adguard\/agtree/i);

        const missingIgnore = mkdtempSync(path.join(tmpdir(), 'agtree-no-ignore-'));
        directories.push(missingIgnore);
        writeFileSync(path.join(missingIgnore, 'package.json'), '{"name":"@adguard/agtree"}\n');
        initializeGitRepository(missingIgnore);
        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot: missingIgnore }))
            .toThrow(/ignore|gitignore/i);
    });

    it('rejects negated ignore coverage', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'agtree-negated-ignore-'));
        directories.push(root);
        writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
        writeFileSync(path.join(root, '.gitignore'), '.differential/\n!.differential/\n');
        initializeGitRepository(root);

        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot: root }))
            .toThrow(/ignore|gitignore/i);

        const wildcardRoot = mkdtempSync(path.join(tmpdir(), 'agtree-wildcard-ignore-'));
        directories.push(wildcardRoot);
        writeFileSync(path.join(wildcardRoot, 'package.json'), '{"name":"@adguard/agtree"}\n');
        writeFileSync(path.join(wildcardRoot, '.gitignore'), '.differential/\n!**/.differential/\n');
        initializeGitRepository(wildcardRoot);
        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot: wildcardRoot }))
            .toThrow(/ignore|gitignore/i);
    });

    it.each([
        {
            name: 'unanchored directory with a global wildcard negation',
            packageDirectory: '.',
            rules: '.differential/\n!**/*\n',
        },
        {
            name: 'anchored directory with an anchored wildcard negation',
            packageDirectory: '.',
            rules: '/.differential/\n!/**/*\n',
        },
        {
            name: 'nested package directory with a package wildcard negation',
            packageDirectory: 'packages/agtree',
            rules: 'packages/agtree/.differential/\n!packages/agtree/**\n',
        },
    ])('rejects $name using real Git evaluation', ({ packageDirectory, rules }) => {
        const repository = mkdtempSync(path.join(tmpdir(), 'agtree-real-git-ignore-'));
        directories.push(repository);
        const packageRoot = path.join(repository, packageDirectory);
        mkdirSync(packageRoot, { recursive: true });
        writeFileSync(path.join(packageRoot, 'package.json'), '{"name":"@adguard/agtree"}\n');
        writeFileSync(path.join(repository, '.gitignore'), rules);
        initializeGitRepository(repository);
        const relativeArtifact = path.join(
            packageDirectory,
            '.differential',
            'generation-probe',
            'report.json',
        ).split(path.sep).join('/');
        const absoluteArtifact = path.join(repository, relativeArtifact);
        mkdirSync(path.dirname(absoluteArtifact), { recursive: true });
        writeFileSync(absoluteArtifact, 'sentinel');
        const checkIgnore = spawnSync(
            'git',
            ['check-ignore', '--no-index', '-q', '--', relativeArtifact],
            { cwd: repository },
        );
        const status = spawnSync('git', ['status', '--short', '--untracked-files=all'], {
            cwd: repository,
            encoding: 'utf8',
        });
        expect(checkIgnore.status).toBe(1);
        expect(status.stdout).toContain(relativeArtifact);

        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot }))
            .toThrow(/ignore|gitignore|check-ignore/i);
        expect(readFileSync(absoluteArtifact, 'utf8')).toBe('sentinel');
    });

    it('does not apply a parent anchored ignore rule to a nested package', () => {
        const parent = mkdtempSync(path.join(tmpdir(), 'agtree-anchored-ignore-'));
        directories.push(parent);
        const root = path.join(parent, 'nested');
        mkdirSync(root);
        writeFileSync(path.join(root, 'package.json'), '{"name":"@adguard/agtree"}\n');
        writeFileSync(path.join(parent, '.gitignore'), '/.differential/\n');
        initializeGitRepository(parent);

        expect(() => DifferentialReport.write(makeArtifacts(), { packageRoot: root }))
            .toThrow(/ignore|gitignore/i);
    });
});

describe('tracked artifact validation', () => {
    const relativePath = (root: string, file: string): string => (
        path.relative(realpathSync(root), file).split(path.sep).join('/')
    );
    const snapshot = (root: string) => ({
        index: runGit(root, ['ls-files', '--stage', '-z']).stdout,
        staged: runGit(root, ['diff', '--cached', '--binary']).stdout,
        status: runGit(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']).stdout,
        output: readdirSync(path.join(root, '.differential'), { recursive: true }).sort(),
    });

    it.each([
        ['staged', ['--force']],
        ['intent-to-add', ['--force', '--intent-to-add']],
    ])('rejects a %s manifest without changing the index or files', (_mode, addOptions) => {
        const packageRoot = makePackageRoot();
        const artifacts = makeArtifacts();
        const paths = DifferentialReport.write(artifacts, { packageRoot });
        const relativeManifest = relativePath(packageRoot, paths.manifest);
        expect(runGit(packageRoot, ['add', ...addOptions, '--', relativeManifest]).status).toBe(0);
        const before = snapshot(packageRoot);
        const manifest = readFileSync(paths.manifest, 'utf8');
        const replacement = {
            ...artifacts,
            reportMarkdown: `${artifacts.reportMarkdown}Tracked replacement.\n`,
        };

        expect(() => DifferentialReport.write(replacement, { packageRoot })).toThrow(/tracked|index|ls-files/i);
        expect(readFileSync(paths.manifest, 'utf8')).toBe(manifest);
        expect(snapshot(packageRoot)).toEqual(before);
    });

    it('rejects a force-added generation file without changing the index or files', () => {
        const packageRoot = makePackageRoot();
        const artifacts = makeArtifacts();
        const paths = DifferentialReport.write(artifacts, { packageRoot });
        const relativeReport = relativePath(packageRoot, paths.json);
        expect(runGit(packageRoot, ['add', '--force', '--', relativeReport]).status).toBe(0);
        const before = snapshot(packageRoot);
        const report = readFileSync(paths.json, 'utf8');

        expect(() => DifferentialReport.write(artifacts, { packageRoot })).toThrow(/tracked|index|ls-files/i);
        expect(readFileSync(paths.json, 'utf8')).toBe(report);
        expect(snapshot(packageRoot)).toEqual(before);
    });

    it('allows valid untracked ignored artifacts without adding them to the index', () => {
        const packageRoot = makePackageRoot();
        const paths = DifferentialReport.write(makeArtifacts(), { packageRoot });
        const relativePaths = Object.values(paths).map((file) => relativePath(packageRoot, file));
        const listed = runGit(packageRoot, ['ls-files', '-z', '--', ...relativePaths]);
        const status = runGit(packageRoot, [
            'status',
            '--porcelain=v1',
            '--untracked-files=all',
            '--',
            '.differential',
        ]);

        expect(listed.status).toBe(0);
        expect(listed.stdout).toBe('');
        for (const relativeArtifact of relativePaths) {
            const ignored = runGit(packageRoot, ['check-ignore', '--no-index', '-q', '--', relativeArtifact]);
            expect(ignored.status, ignored.stderr).toBe(0);
        }
        expect(status.stdout).toBe('');
        for (const file of Object.values(paths)) {
            expect(existsSync(file)).toBe(true);
        }
    });
});

describe('interrupted artifact replacement recovery', () => {
    it('recovers a complete set after SIGKILL and leaves no unignored temporary paths', () => {
        const packageRoot = makePackageRoot();
        const artifacts = makeArtifacts();
        const initial = runChild(packageRoot, 'write');
        expect(initial.status).toBe(0);
        expectCompleteSet(packageRoot, artifacts);

        const killed = runChild(packageRoot, 'kill');
        expect(killed.signal).toBe('SIGKILL');
        expect(existsSync(path.join(packageRoot, '.differential'))).toBe(true);
        expectCompleteSet(packageRoot, artifacts);
        for (const temporary of temporaryPaths(packageRoot)) {
            expect(temporary.startsWith('.differential/')).toBe(true);
        }

        const recovered = runChild(packageRoot, 'write');
        expect(recovered.status).toBe(0);
        expectCompleteSet(packageRoot, artifacts);
        expect(temporaryPaths(packageRoot)).toEqual([]);
    }, 120_000);

    it('keeps ordinary exception rollback and recovers on the next write', () => {
        const packageRoot = makePackageRoot();
        const artifacts = makeArtifacts();
        DifferentialReport.write(artifacts, { packageRoot });
        const replacement = {
            ...artifacts,
            reportMarkdown: `${artifacts.reportMarkdown}Recovered replacement.\n`,
        };
        process.env[FAILPOINT] = 'THROW';

        expect(() => DifferentialReport.write(replacement, { packageRoot })).toThrow(/failpoint/i);
        delete process.env[FAILPOINT];
        expectCompleteSet(packageRoot, artifacts);

        expect(() => DifferentialReport.write(replacement, { packageRoot })).not.toThrow();
        expectCompleteSet(packageRoot, replacement);
        expect(temporaryPaths(packageRoot)).toEqual([]);
    });

    it('recovers and removes ignored legacy staging and backup directories', () => {
        const packageRoot = makePackageRoot();
        const artifacts = makeArtifacts();
        const legacyBackup = path.join(packageRoot, '.differential-tmp-legacy.backup');
        mkdirSync(legacyBackup);
        writeFileSync(path.join(legacyBackup, 'report.json'), artifacts.reportJson);
        writeFileSync(path.join(legacyBackup, 'report.md'), artifacts.reportMarkdown);
        writeFileSync(path.join(legacyBackup, 'discrepancies.jsonl'), artifacts.discrepanciesJsonl);
        const legacyStaging = path.join(packageRoot, '.differential-tmp-legacy');
        mkdirSync(legacyStaging);
        writeFileSync(path.join(legacyStaging, 'report.json'), 'partial');

        expect(() => DifferentialReport.write(artifacts, { packageRoot })).not.toThrow();
        expectCompleteSet(packageRoot, artifacts);
        expect(temporaryPaths(packageRoot)).toEqual([]);
    });
});
