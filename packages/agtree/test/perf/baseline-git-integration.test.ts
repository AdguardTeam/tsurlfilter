import { execFileSync } from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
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

import { BaselineBuilder } from '../../scripts/perf/baseline-builder';
import { NodeBaselineGitAdapter } from '../../scripts/perf/baseline-git';
import { NodeBaselineProcessAdapter } from '../../scripts/perf/baseline-process';

const temporaryDirectories: string[] = [];

const git = (cwd: string, args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8' });

const makeRepository = (): { packageRoot: string; commit: string } => {
    const repository = mkdtempSync(path.join(tmpdir(), 'agtree-baseline-real-git-'));
    temporaryDirectories.push(repository);
    const packageRoot = path.join(repository, 'packages', 'agtree');
    const source = path.join(packageRoot, 'src');
    mkdirSync(path.join(source, 'compatibility-tables', 'wiki'), { recursive: true });
    writeFileSync(path.join(source, 'index.ts'), "export { RuleParserPipeline } from './filter-list/pipeline';\n");
    writeFileSync(path.join(source, 'compatibility-tables', 'wiki', 'table.md'), 'stable\n');
    writeFileSync(path.join(repository, '.gitignore'), 'packages/agtree/.perf/\npackages/agtree/dist/\n');
    git(repository, ['init', '--quiet']);
    git(repository, ['config', 'user.email', 'baseline@example.com']);
    git(repository, ['config', 'user.name', 'Baseline Test']);
    git(repository, ['add', '.']);
    git(repository, ['commit', '--quiet', '-m', 'Initial revision']);
    const commit = git(repository, ['rev-parse', 'HEAD']).trim();
    return { packageRoot, commit };
};

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true });
    }
});

describe('real Git revision build integration', () => {
    it('builds, reuses, and cleans worktrees without leaving repository state', async () => {
        const { packageRoot, commit } = makeRepository();
        const repository = path.dirname(path.dirname(packageRoot));
        const process = new NodeBaselineProcessAdapter();
        const gitAdapter = new NodeBaselineGitAdapter(process);
        const worktreePath = path.join(packageRoot, '.perf', 'worktrees', commit);
        const builder = {
            build: (isolatedRoot: string): void => {
                const dist = path.join(isolatedRoot, 'packages', 'agtree', 'dist');
                mkdirSync(dist, { recursive: true });
                writeFileSync(path.join(dist, 'index.js'), 'export const value = 1;\n');
                writeFileSync(path.join(dist, 'other.js'), 'export const other = 2;\n');
            },
        };

        const built = await BaselineBuilder.build(
            { packageRoot, revision: 'HEAD' },
            { git: gitAdapter, builder },
        );

        expect(built.commit).toBe(commit);
        expect(existsSync(worktreePath)).toBe(false);
        expect(git(repository, ['worktree', 'list', '--porcelain'])).not.toContain(worktreePath);
        const reused = await BaselineBuilder.build(
            { packageRoot, revision: 'HEAD', reuseBuild: true },
            {
                git: gitAdapter,
                builder: {
                    build: (): void => {
                        throw new Error('A reused build must not run');
                    },
                },
            },
        );
        expect(reused.distSha256).toBe(built.distSha256);

        gitAdapter.addWorktree(packageRoot, worktreePath, commit);
        writeFileSync(path.join(packageRoot, '.perf', 'worktrees', `${commit}.lock`), 'interrupted');
        mkdirSync(path.join(packageRoot, '.perf', 'builds', `.build-${commit}-interrupted`));
        await BaselineBuilder.cleanup({ packageRoot, revision: 'HEAD' }, { git: gitAdapter });

        expect(existsSync(worktreePath)).toBe(false);
        expect(readdirSync(path.join(packageRoot, '.perf', 'worktrees'))).toEqual([]);
        expect(readdirSync(path.join(packageRoot, '.perf', 'builds'))).toEqual([commit]);
        expect(git(repository, ['status', '--porcelain'])).toBe('');
    });

    it('uses only AGTree tags and excludes caller dirt from the default label', () => {
        const { packageRoot } = makeRepository();
        const repository = path.dirname(path.dirname(packageRoot));
        git(repository, ['tag', 'other-package-v9.0.0']);
        git(repository, ['tag', 'agtree-v6.0.0']);
        writeFileSync(path.join(packageRoot, 'src', 'index.ts'), '// tracked caller change\n');

        expect(new NodeBaselineGitAdapter().describe(packageRoot)).toBe('agtree-v6.0.0');
    });

    it('prunes stale registrations and retries a scratch repository build', async () => {
        const { packageRoot, commit } = makeRepository();
        const repository = path.dirname(path.dirname(packageRoot));
        const gitAdapter = new NodeBaselineGitAdapter();
        const worktreePath = path.join(packageRoot, '.perf', 'worktrees', commit);
        const builder = {
            build: (isolatedRoot: string): void => {
                const dist = path.join(isolatedRoot, 'packages', 'agtree', 'dist');
                mkdirSync(dist, { recursive: true });
                writeFileSync(path.join(dist, 'index.js'), 'export const value = 1;\n');
            },
        };
        mkdirSync(path.dirname(worktreePath), { recursive: true });
        gitAdapter.addWorktree(packageRoot, worktreePath, commit);
        rmSync(worktreePath, { recursive: true, force: true });
        expect(git(repository, ['worktree', 'list', '--porcelain'])).toContain(worktreePath);

        await BaselineBuilder.build({ packageRoot, revision: 'HEAD' }, { git: gitAdapter, builder });

        expect(existsSync(worktreePath)).toBe(false);
        expect(git(repository, ['worktree', 'list', '--porcelain'])).not.toContain(worktreePath);
        gitAdapter.addWorktree(packageRoot, worktreePath, commit);
        rmSync(worktreePath, { recursive: true, force: true });
        await BaselineBuilder.cleanup({ packageRoot, revision: 'HEAD' }, { git: gitAdapter });
        expect(git(repository, ['worktree', 'list', '--porcelain'])).not.toContain(worktreePath);
    });
});
