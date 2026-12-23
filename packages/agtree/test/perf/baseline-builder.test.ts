import { createHash } from 'node:crypto';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    symlinkSync,
    utimesSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    type BaselineBuildAdapter,
    BaselineBuilder,
    type BaselineGitAdapter,
    type BaselineProcessAdapter,
    NodeBaselineBuildAdapter,
    NodeBaselineGitAdapter,
} from '../../scripts/perf/baseline-builder';
import { BaselineArtifactKind, PERFORMANCE_REVISION_BUILD_SCHEMA } from '../../scripts/perf/baseline-manifest';

const COMMIT = 'a'.repeat(40);
const temporaryDirectories: string[] = [];
const OLD = new Date('2026-01-01T00:00:00.000Z');
const NEW = new Date('2026-01-02T00:00:00.000Z');

const worktreePathFor = (packageRoot: string): string => path.join(packageRoot, '.perf', 'worktrees', COMMIT);

const makePackageRoot = (): string => {
    const directory = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-builder-'));
    temporaryDirectories.push(directory);
    mkdirSync(path.join(directory, 'src'));
    writeFileSync(path.join(directory, 'caller.txt'), 'caller must not change\n');
    return directory;
};

const makeGit = (overrides: Partial<BaselineGitAdapter> = {}): BaselineGitAdapter => ({
    resolveRevision: vi.fn(() => COMMIT),
    currentCommit: vi.fn(() => COMMIT),
    isDirty: vi.fn(() => false),
    describe: vi.fn(() => 'agtree-v6.0.0-1-gdeadbeef'),
    pruneWorktrees: vi.fn(),
    addWorktree: vi.fn((_packageRoot, worktreePath) => {
        const source = path.join(worktreePath, 'packages', 'agtree', 'src');
        const wiki = path.join(source, 'compatibility-tables', 'wiki');
        mkdirSync(wiki, { recursive: true });
        writeFileSync(path.join(source, 'index.ts'), "export { RuleParserPipeline } from './filter-list/pipeline';\n");
        writeFileSync(path.join(wiki, 'table.md'), 'stable\n');
        utimesSync(path.join(source, 'index.ts'), OLD, OLD);
        utimesSync(path.join(wiki, 'table.md'), OLD, OLD);
    }),
    removeWorktree: vi.fn((_packageRoot, worktreePath) => {
        rmSync(worktreePath, { recursive: true, force: true });
    }),
    restoreGenerated: vi.fn(),
    ...overrides,
});

const makeBuilder = (overrides: Partial<BaselineBuildAdapter> = {}): BaselineBuildAdapter => ({
    build: vi.fn((worktreePath: string) => {
        const packageRoot = path.join(worktreePath, 'packages', 'agtree');
        const dist = path.join(packageRoot, 'dist');
        mkdirSync(dist, { recursive: true });
        writeFileSync(path.join(dist, 'index.js'), 'export const value = 1;\n');
        writeFileSync(path.join(dist, 'other.js'), 'export const other = 2;\n');
        utimesSync(path.join(dist, 'index.js'), NEW, NEW);
        utimesSync(path.join(dist, 'other.js'), NEW, NEW);
    }),
    ...overrides,
});

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('performance revision baseline builder', () => {
    it('builds an exact revision outside the caller and records artifact hashes', async () => {
        const packageRoot = makePackageRoot();
        const callerBody = readFileSync(path.join(packageRoot, 'caller.txt'), 'utf8');
        // The fake reports dirt only for the caller. The isolated source worktree stays clean.
        const dirtyCallerGit = makeGit({
            isDirty: vi.fn((worktreePath: string) => worktreePath === packageRoot
                || !worktreePath.includes('.perf')),
        });
        const builder = makeBuilder();

        const built = await BaselineBuilder.build({ packageRoot, revision: 'HEAD~1' }, {
            git: dirtyCallerGit,
            builder,
        });

        expect(built).toMatchObject({
            revision: 'HEAD~1',
            commit: COMMIT,
            worktreePath: path.join(packageRoot, '.perf', 'worktrees', COMMIT),
            buildPath: path.join(packageRoot, '.perf', 'builds', COMMIT),
            entryPath: path.join(packageRoot, '.perf', 'builds', COMMIT, 'dist', 'index.js'),
        });
        expect(built.distSha256).toBe(createHash('sha256').update('export const value = 1;\n').digest('hex'));
        expect(built.artifactSha256).toMatch(/^[0-9a-f]{64}$/);
        expect(readFileSync(path.join(packageRoot, 'caller.txt'), 'utf8')).toBe(callerBody);
        expect(dirtyCallerGit.addWorktree).toHaveBeenCalledWith(
            packageRoot,
            path.join(packageRoot, '.perf', 'worktrees', COMMIT),
            COMMIT,
        );
        expect(builder.build).toHaveBeenCalledWith(path.join(packageRoot, '.perf', 'worktrees', COMMIT));
        const manifest = JSON.parse(readFileSync(path.join(built.buildPath, 'build.json'), 'utf8'));
        expect(manifest).toMatchObject({
            schema: PERFORMANCE_REVISION_BUILD_SCHEMA,
            revision: 'HEAD~1',
            commit: COMMIT,
            apiKind: BaselineArtifactKind.Current,
            sourceMtimeMs: OLD.getTime(),
            distSha256: built.distSha256,
            artifactSha256: built.artifactSha256,
        });
        expect(manifest.files.map((file: { path: string }) => file.path)).toEqual([
            'dist/index.js',
            'dist/other.js',
        ]);
        expect(dirtyCallerGit.removeWorktree).toHaveBeenCalledWith(packageRoot, built.worktreePath);
        expect(existsSync(built.worktreePath)).toBe(false);
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
    });

    it.each(['', '-HEAD', '../outside', 'HEAD..main', 'bad revision', '/tmp/outside'])(
        'rejects unsafe revision %j before Git runs',
        async (revision) => {
            const packageRoot = makePackageRoot();
            const git = makeGit();

            await expect(BaselineBuilder.build({ packageRoot, revision }, { git, builder: makeBuilder() }))
                .rejects.toThrow(/revision/i);
            expect(git.resolveRevision).not.toHaveBeenCalled();
            expect(git.addWorktree).not.toHaveBeenCalled();
        },
    );

    it.each(['worktrees', 'builds'])('refuses a symlinked %s directory', async (name) => {
        const packageRoot = makePackageRoot();
        const external = path.join(packageRoot, 'external');
        mkdirSync(external);
        mkdirSync(path.join(packageRoot, '.perf'));
        symlinkSync(external, path.join(packageRoot, '.perf', name), 'dir');
        const git = makeGit();

        await expect(BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder: makeBuilder() }))
            .rejects.toThrow(/symlink/i);
        expect(git.addWorktree).not.toHaveBeenCalled();
    });

    it('rejects a dirty isolated worktree without invoking the build', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit({ isDirty: vi.fn(() => true) });
        const builder = makeBuilder();

        await expect(BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder }))
            .rejects.toThrow(/dirty|uncommitted/i);
        expect(builder.build).not.toHaveBeenCalled();
        expect(existsSync(path.join(packageRoot, '.perf', 'builds', COMMIT))).toBe(false);
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
    });

    it('keeps a failed build out of the final artifact location', async () => {
        const packageRoot = makePackageRoot();
        const builder = makeBuilder({
            build: vi.fn(() => {
                throw new Error('injected build failure');
            }),
        });

        await expect(BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git: makeGit(), builder }))
            .rejects.toThrow('injected build failure');
        expect(existsSync(path.join(packageRoot, '.perf', 'builds', COMMIT))).toBe(false);
        expect(readdirSync(path.join(packageRoot, '.perf', 'builds'))).toEqual([]);
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
    });

    it('rejects a build whose entry point is older than its source', async () => {
        const packageRoot = makePackageRoot();
        const builder = makeBuilder({
            build: vi.fn((worktreePath: string) => {
                const dist = path.join(worktreePath, 'packages', 'agtree', 'dist');
                mkdirSync(dist, { recursive: true });
                writeFileSync(path.join(dist, 'index.js'), 'export const stale = true;\n');
                utimesSync(path.join(dist, 'index.js'), OLD, new Date('2025-12-31T00:00:00.000Z'));
            }),
        });

        await expect(BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git: makeGit(), builder }))
            .rejects.toThrow(/stale|older|newer/i);
        expect(existsSync(path.join(packageRoot, '.perf', 'builds', COMMIT))).toBe(false);
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
    });

    it('refuses a symlinked built entry point', async () => {
        const packageRoot = makePackageRoot();
        const builder = makeBuilder({
            build: vi.fn((worktreePath: string) => {
                const packagePath = path.join(worktreePath, 'packages', 'agtree');
                const dist = path.join(packagePath, 'dist');
                mkdirSync(dist, { recursive: true });
                writeFileSync(path.join(packagePath, 'outside.js'), 'export const value = 1;\n');
                symlinkSync(path.join(packagePath, 'outside.js'), path.join(dist, 'index.js'));
            }),
        });

        await expect(BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git: makeGit(), builder }))
            .rejects.toThrow(/symlink|regular file/i);
        expect(existsSync(path.join(packageRoot, '.perf', 'builds', COMMIT))).toBe(false);
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
    });

    it('reuses a verified fresh build without adding another worktree', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit();
        await BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder: makeBuilder() });
        const secondBuilder = makeBuilder({
            build: vi.fn(() => {
                throw new Error('A reused build must not run again');
            }),
        });

        const reused = await BaselineBuilder.build(
            { packageRoot, revision: 'HEAD', reuseBuild: true },
            { git, builder: secondBuilder },
        );

        expect(reused.commit).toBe(COMMIT);
        expect(secondBuilder.build).not.toHaveBeenCalled();
        expect(git.addWorktree).toHaveBeenCalledTimes(1);
        expect(existsSync(reused.worktreePath)).toBe(false);
    });

    it('refuses an existing build when reuse is disabled', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit();
        await BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder: makeBuilder() });

        await expect(BaselineBuilder.build(
            { packageRoot, revision: 'HEAD', reuseBuild: false },
            { git, builder: makeBuilder() },
        )).rejects.toThrow(/already exists|reuse/i);
    });

    it('refuses a reused build whose copied entry is stale', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit();
        const built = await BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder: makeBuilder() });
        utimesSync(built.entryPath, OLD, new Date('2020-01-01T00:00:00.000Z'));

        await expect(BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder: makeBuilder() }))
            .rejects.toThrow(/stale|fresh/i);
    });

    it('locks a running build and releases the lock after completion', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit();
        let finish = (): void => {
            throw new Error('Build did not start');
        };
        const builder = makeBuilder({
            build: vi.fn((worktreePath: string) => new Promise<void>((resolve) => {
                finish = () => {
                    makeBuilder().build(worktreePath);
                    resolve();
                };
            })),
        });
        const first = BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder });
        await vi.waitFor(() => expect(builder.build).toHaveBeenCalled());

        await expect(BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder: makeBuilder() }))
            .rejects.toThrow(/in progress|lock/i);
        expect(git.addWorktree).toHaveBeenCalledTimes(1);
        finish();
        await first;
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
    });

    it('names the interrupted build lock and recovery command', async () => {
        const packageRoot = makePackageRoot();
        const worktrees = path.join(packageRoot, '.perf', 'worktrees');
        mkdirSync(worktrees, { recursive: true });
        const lockPath = path.join(worktrees, `${COMMIT}.lock`);
        writeFileSync(lockPath, 'stale\n');

        await expect(BaselineBuilder.build(
            { packageRoot, revision: 'HEAD' },
            { git: makeGit(), builder: makeBuilder() },
        )).rejects.toThrow(lockPath);
        await expect(BaselineBuilder.build(
            { packageRoot, revision: 'HEAD' },
            { git: makeGit(), builder: makeBuilder() },
        )).rejects.toThrow(/--cleanup/);
    });

    it('recovers interrupted files of every revision and keeps verified builds', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit();
        const worktreePath = path.join(packageRoot, '.perf', 'worktrees', COMMIT);
        git.addWorktree(packageRoot, worktreePath, COMMIT);
        const worktrees = path.dirname(worktreePath);
        const builds = path.join(packageRoot, '.perf', 'builds');
        mkdirSync(builds, { recursive: true });
        writeFileSync(path.join(worktrees, `${COMMIT}.lock`), 'interrupted');
        mkdirSync(path.join(builds, `.build-${COMMIT}-interrupted`));
        const otherCommit = 'c'.repeat(40);
        const otherWorktreePath = path.join(worktrees, otherCommit);
        git.addWorktree(packageRoot, otherWorktreePath, otherCommit);
        writeFileSync(path.join(worktrees, `${otherCommit}.lock`), 'interrupted');
        mkdirSync(path.join(builds, `.build-${otherCommit}-interrupted`));
        mkdirSync(path.join(builds, otherCommit));

        await BaselineBuilder.cleanup(packageRoot, { git });

        expect(git.removeWorktree).toHaveBeenCalledWith(packageRoot, worktreePath);
        expect(git.removeWorktree).toHaveBeenCalledWith(packageRoot, otherWorktreePath);
        expect(readdirSync(worktrees)).toEqual([]);
        expect(readdirSync(builds)).toEqual([otherCommit]);
    });

    it('restores generated wiki files and proves their bytes are stable', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit({
            restoreGenerated: vi.fn((worktreePath: string) => {
                writeFileSync(path.join(
                    worktreePath,
                    'packages',
                    'agtree',
                    'src',
                    'compatibility-tables',
                    'wiki',
                    'table.md',
                ), 'stable\n');
            }),
        });
        const defaultBuild = makeBuilder().build;
        const builder = makeBuilder({
            build: vi.fn(async (worktreePath: string) => {
                await defaultBuild(worktreePath);
                writeFileSync(path.join(
                    worktreePath,
                    'packages',
                    'agtree',
                    'src',
                    'compatibility-tables',
                    'wiki',
                    'table.md',
                ), 'changed\n');
            }),
        });

        await BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder });

        expect(git.restoreGenerated).toHaveBeenCalledWith(worktreePathFor(packageRoot));
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
    });

    it('refuses an unsupported legacy source API before publishing its build', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit({
            addWorktree: vi.fn((_packageRoot, worktreePath) => {
                const source = path.join(worktreePath, 'packages', 'agtree', 'src');
                mkdirSync(source, { recursive: true });
                writeFileSync(path.join(source, 'index.ts'), 'export class RuleParser {}\n');
                utimesSync(path.join(source, 'index.ts'), OLD, OLD);
            }),
        });

        await expect(BaselineBuilder.build({ packageRoot, revision: 'v5.0.1' }, { git, builder: makeBuilder() }))
            .rejects.toThrow(/legacy|old API|unsupported/i);
        expect(existsSync(path.join(packageRoot, '.perf', 'builds', COMMIT))).toBe(false);
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
    });

    it('rejects a deprecated API comment without a current export', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit({
            addWorktree: vi.fn((_packageRoot, worktreePath) => {
                const source = path.join(worktreePath, 'packages', 'agtree', 'src');
                mkdirSync(source, { recursive: true });
                writeFileSync(path.join(source, 'index.ts'), [
                    '/** @deprecated RuleParserPipeline replaces this legacy parser. */',
                    'export class RuleParser {}',
                    '',
                ].join('\n'));
                utimesSync(path.join(source, 'index.ts'), OLD, OLD);
            }),
        });

        await expect(BaselineBuilder.build({ packageRoot, revision: 'v5.0.1' }, { git, builder: makeBuilder() }))
            .rejects.toThrow(/legacy|old API|unsupported/i);
        expect(existsSync(path.join(packageRoot, '.perf', 'builds', COMMIT))).toBe(false);
    });

    it('prunes missing worktree registrations during build and cleanup', async () => {
        const packageRoot = makePackageRoot();
        const git = makeGit();

        await BaselineBuilder.cleanup(packageRoot, { git });
        await BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git, builder: makeBuilder() });

        expect(git.pruneWorktrees).toHaveBeenCalledTimes(2);
        expect(git.pruneWorktrees).toHaveBeenCalledWith(packageRoot);
    });

    it('describes only AGTree tags without a caller dirty marker', () => {
        const process: BaselineProcessAdapter = {
            run: vi.fn(() => 'agtree-v6.0.0-1-gdeadbeef\n'),
        };
        const git = new NodeBaselineGitAdapter(process);
        const packageRoot = path.join('tmp', 'package');

        expect(git.describe(packageRoot)).toBe('agtree-v6.0.0-1-gdeadbeef');
        expect(process.run).toHaveBeenCalledWith('git', [
            'describe',
            '--always',
            '--tags',
            '--match',
            'agtree-v*',
        ], packageRoot);
    });

    it('uses injectable process commands for Git and isolated builds', () => {
        const process: BaselineProcessAdapter = { run: vi.fn(() => `${COMMIT}\n`) };
        const git = new NodeBaselineGitAdapter(process);
        const packageRoot = path.join('tmp', 'package');
        const worktreePath = path.join('tmp', 'worktree');

        expect(git.resolveRevision(packageRoot, 'HEAD')).toBe(COMMIT);
        git.addWorktree(packageRoot, worktreePath, COMMIT);
        const builder = new NodeBaselineBuildAdapter(process);
        builder.build(worktreePath);

        expect(process.run).toHaveBeenNthCalledWith(1, 'git', [
            'rev-parse',
            '--verify',
            '--end-of-options',
            'HEAD^{commit}',
        ], packageRoot);
        expect(process.run).toHaveBeenNthCalledWith(2, 'git', [
            'worktree',
            'add',
            '--detach',
            worktreePath,
            COMMIT,
        ], packageRoot);
        expect(process.run).toHaveBeenNthCalledWith(3, 'pnpm', ['install', '--frozen-lockfile'], worktreePath);
        expect(process.run).toHaveBeenNthCalledWith(4, 'node', [
            'scripts/inject-package-versions.mjs',
            '--package',
            'agtree',
            '--version',
            '0.0.0-perf.0',
        ], worktreePath);
        expect(process.run).toHaveBeenNthCalledWith(5, 'pnpm', [
            '--filter',
            '@adguard/agtree...',
            'build',
        ], worktreePath);
        expect(process.run).toHaveBeenNthCalledWith(6, 'git', [
            'restore',
            '--worktree',
            '--',
            'packages/*/package.json',
            'pnpm-lock.yaml',
        ], worktreePath);
    });

    it('restores injected package manifests after a failed isolated build', () => {
        const process: BaselineProcessAdapter = {
            run: vi.fn((command, args) => {
                if (command === 'pnpm' && args.includes('build')) {
                    throw new Error('injected Rollup failure');
                }
                return '';
            }),
        };
        const builder = new NodeBaselineBuildAdapter(process);
        const worktreePath = path.join('tmp', 'worktree');

        expect(() => builder.build(worktreePath)).toThrow('injected Rollup failure');
        expect(process.run).toHaveBeenLastCalledWith('git', [
            'restore',
            '--worktree',
            '--',
            'packages/*/package.json',
            'pnpm-lock.yaml',
        ], worktreePath);
    });
});
