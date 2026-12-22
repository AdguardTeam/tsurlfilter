import { type BaselineProcessAdapter, NodeBaselineProcessAdapter } from './baseline-process';
import { BaselineRevisions } from './baseline-revision';

/**
 * Git operations required for an isolated revision build.
 */
export interface BaselineGitAdapter {
    /**
     * Resolves an explicit revision to a full commit.
     *
     * @param packageRoot Caller package root.
     * @param revision Explicit revision expression.
     *
     * @returns Full commit identifier.
     */
    resolveRevision: (packageRoot: string, revision: string) => string;

    /**
     * Describes the caller revision from AGTree tags without a dirty marker.
     *
     * @param packageRoot Caller package root.
     *
     * @returns Git describe output.
     */
    describe: (packageRoot: string) => string;

    /**
     * Reads the commit checked out in an isolated worktree.
     *
     * @param worktreePath Isolated repository worktree.
     *
     * @returns Full commit identifier.
     */
    currentCommit: (worktreePath: string) => string;

    /**
     * Tests whether an isolated worktree contains tracked or untracked changes.
     *
     * @param worktreePath Isolated repository worktree.
     *
     * @returns Whether the worktree is dirty.
     */
    isDirty: (worktreePath: string) => boolean;

    /**
     * Prunes registered worktrees whose directories no longer exist.
     *
     * @param packageRoot Caller package root.
     */
    pruneWorktrees: (packageRoot: string) => void;

    /**
     * Adds a detached worktree for an exact commit.
     *
     * @param packageRoot Caller package root.
     * @param worktreePath New isolated worktree path.
     * @param commit Exact commit to check out.
     */
    addWorktree: (packageRoot: string, worktreePath: string, commit: string) => void;

    /**
     * Removes an isolated worktree and all generated dependencies.
     *
     * @param packageRoot Caller package root.
     * @param worktreePath Isolated repository worktree.
     */
    removeWorktree: (packageRoot: string, worktreePath: string) => void;

    /**
     * Restores generated compatibility wiki files to their checked-out bytes.
     *
     * @param worktreePath Isolated repository worktree.
     */
    restoreGenerated: (worktreePath: string) => void;
}

/**
 * Git adapter for exact detached revision worktrees.
 */
export class NodeBaselineGitAdapter implements BaselineGitAdapter {
    /**
     * Process runner.
     */
    private readonly process: BaselineProcessAdapter;

    /**
     * Creates a Git adapter.
     *
     * @param processAdapter Injectable process runner.
     */
    constructor(processAdapter: BaselineProcessAdapter = new NodeBaselineProcessAdapter()) {
        this.process = processAdapter;
    }

    /**
     * Resolves only commit-shaped revision expressions.
     *
     * @param packageRoot Caller package root.
     * @param revision Explicit revision expression.
     *
     * @returns Full commit identifier.
     */
    public resolveRevision(packageRoot: string, revision: string): string {
        BaselineRevisions.validateRevision(revision);
        const commit = this.process.run('git', [
            'rev-parse',
            '--verify',
            '--end-of-options',
            `${revision}^{commit}`,
        ], packageRoot).trim();
        BaselineRevisions.validateCommit(commit);
        return commit;
    }

    /**
     * Describes the caller revision from AGTree tags without caller dirt.
     *
     * @param packageRoot Caller package root.
     *
     * @returns Git describe output.
     */
    public describe(packageRoot: string): string {
        const description = this.process.run('git', [
            'describe',
            '--always',
            '--tags',
            '--match',
            'agtree-v*',
        ], packageRoot).trim();
        if (description.length === 0) {
            throw new Error('Git describe returned an empty label');
        }
        return description;
    }

    /**
     * Reads the exact isolated worktree commit.
     *
     * @param worktreePath Isolated repository worktree.
     *
     * @returns Full commit identifier.
     */
    public currentCommit(worktreePath: string): string {
        const commit = this.process.run('git', ['rev-parse', 'HEAD'], worktreePath).trim();
        BaselineRevisions.validateCommit(commit);
        return commit;
    }

    /**
     * Checks the isolated repository rather than the caller worktree.
     *
     * @param worktreePath Isolated repository worktree.
     *
     * @returns Whether Git reports any changes.
     */
    public isDirty(worktreePath: string): boolean {
        const unstaged = this.process.run('git', [
            'diff',
            '--name-only',
            '--ignore-space-at-eol',
            '--',
            '.',
        ], worktreePath);
        const staged = this.process.run('git', [
            'diff',
            '--cached',
            '--name-only',
            '--ignore-space-at-eol',
            '--',
            '.',
        ], worktreePath);
        const untracked = this.process.run('git', ['ls-files', '--others', '--exclude-standard'], worktreePath);
        return unstaged.trim().length > 0 || staged.trim().length > 0 || untracked.trim().length > 0;
    }

    /**
     * Prunes stale administrative entries for missing worktree directories.
     *
     * @param packageRoot Caller package root.
     */
    public pruneWorktrees(packageRoot: string): void {
        this.process.run('git', ['worktree', 'prune'], packageRoot);
    }

    /**
     * Adds a detached worktree at a generated commit path.
     *
     * @param packageRoot Caller package root.
     * @param worktreePath New isolated worktree path.
     * @param commit Exact commit to check out.
     */
    public addWorktree(packageRoot: string, worktreePath: string, commit: string): void {
        BaselineRevisions.validateCommit(commit);
        this.process.run('git', ['worktree', 'add', '--detach', worktreePath, commit], packageRoot);
    }

    /**
     * Removes only the generated isolated worktree.
     *
     * @param packageRoot Caller package root.
     * @param worktreePath Isolated repository worktree.
     */
    public removeWorktree(packageRoot: string, worktreePath: string): void {
        this.process.run('git', ['worktree', 'remove', '--force', worktreePath], packageRoot);
    }

    /**
     * Restores generated compatibility wiki files.
     *
     * @param worktreePath Isolated repository worktree.
     */
    public restoreGenerated(worktreePath: string): void {
        this.process.run('git', [
            'restore',
            '--worktree',
            '--',
            'packages/agtree/src/compatibility-tables/wiki',
        ], worktreePath);
    }
}
