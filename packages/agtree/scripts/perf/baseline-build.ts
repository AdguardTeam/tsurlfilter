import { type BaselineProcessAdapter, NodeBaselineProcessAdapter } from './baseline-process';

/**
 * Dependency installation and package build operation.
 */
export interface BaselineBuildAdapter {
    /**
     * Installs dependencies and builds AGTree in an isolated worktree.
     *
     * @param worktreePath Isolated repository worktree.
     */
    build: (worktreePath: string) => void | Promise<void>;
}

/**
 * Pnpm build adapter scoped to AGTree and its workspace dependencies.
 */
export class NodeBaselineBuildAdapter implements BaselineBuildAdapter {
    /**
     * Process runner.
     */
    private readonly process: BaselineProcessAdapter;

    /**
     * Creates a build adapter.
     *
     * @param processAdapter Injectable process runner.
     */
    constructor(processAdapter: BaselineProcessAdapter = new NodeBaselineProcessAdapter()) {
        this.process = processAdapter;
    }

    /**
     * Installs the locked workspace and builds AGTree with its dependencies.
     *
     * @param worktreePath Isolated repository worktree.
     */
    public build(worktreePath: string): void {
        try {
            this.process.run('pnpm', ['install', '--frozen-lockfile'], worktreePath);
            this.process.run('node', [
                'scripts/inject-package-versions.mjs',
                '--package',
                'agtree',
                '--version',
                '0.0.0-perf.0',
            ], worktreePath);
            this.process.run('pnpm', ['--filter', '@adguard/agtree...', 'build'], worktreePath);
        } finally {
            this.process.run('git', [
                'restore',
                '--worktree',
                '--',
                'packages/*/package.json',
                'pnpm-lock.yaml',
            ], worktreePath);
        }
    }
}
