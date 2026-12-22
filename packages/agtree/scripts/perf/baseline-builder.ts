import { createHash } from 'node:crypto';
import {
    copyFileSync,
    lstatSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    renameSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';

import { type BaselineBuildAdapter, NodeBaselineBuildAdapter } from './baseline-build';
import { type BaselineGitAdapter, NodeBaselineGitAdapter } from './baseline-git';
import { BaselineHashes } from './baseline-hashes';
import {
    BaselineArtifactKind,
    PERFORMANCE_REVISION_BUILD_SCHEMA,
    type RevisionBuildManifest,
    RevisionBuilds,
} from './baseline-manifest';
import { BaselineRevisions } from './baseline-revision';

export { type BaselineBuildAdapter, NodeBaselineBuildAdapter } from './baseline-build';
export { type BaselineGitAdapter, NodeBaselineGitAdapter } from './baseline-git';
export { type BaselineProcessAdapter, NodeBaselineProcessAdapter } from './baseline-process';

/**
 * Revision build request.
 */
export interface BaselineBuildOptions {
    /**
     * Caller AGTree package root.
     */
    packageRoot: string;

    /**
     * Explicit Git revision to build.
     */
    revision: string;

    /**
     * Whether an existing verified build can be reused. The default is true.
     */
    reuseBuild?: boolean;
}

/**
 * Injectable revision builder dependencies.
 */
export interface BaselineBuilderDependencies {
    /**
     * Git operations. The default uses the Git executable.
     */
    git?: BaselineGitAdapter;

    /**
     * Build operation. The default uses pnpm in the isolated worktree.
     */
    builder?: BaselineBuildAdapter;
}

/**
 * Verified build copied into the package-local artifact store.
 */
export interface BuiltRevision {
    /**
     * Original explicit revision expression.
     */
    revision: string;

    /**
     * Full resolved commit.
     */
    commit: string;

    /**
     * Parser API family exposed by the build.
     */
    apiKind: BaselineArtifactKind;

    /**
     * Newest source modification time recorded during the build.
     */
    sourceMtimeMs: number;

    /**
     * Temporary isolated repository worktree path.
     */
    worktreePath: string;

    /**
     * Copied build directory.
     */
    buildPath: string;

    /**
     * Built main JavaScript entry point.
     */
    entryPath: string;

    /**
     * SHA-256 of the main JavaScript entry point.
     */
    distSha256: string;

    /**
     * SHA-256 of the sorted JavaScript module graph identities.
     */
    artifactSha256: string;
}

/**
 * Artifact identity that a baseline records.
 */
export type BaselineSource = Pick<BuiltRevision, 'revision' | 'commit' | 'distSha256' | 'artifactSha256'>;

/**
 * Builds explicit revisions without changing the caller worktree.
 */
export class BaselineBuilder {
    /**
     * Builds or reuses one revision in package-local ignored directories.
     *
     * @param options Revision, caller package root, and reuse policy.
     * @param dependencies Injectable Git and build operations.
     *
     * @returns Verified copied revision artifact.
     */
    public static async build(
        options: BaselineBuildOptions,
        dependencies: BaselineBuilderDependencies = {},
    ): Promise<BuiltRevision> {
        BaselineRevisions.validateRevision(options.revision);
        const packageRoot = path.resolve(options.packageRoot);
        const git = dependencies.git ?? new NodeBaselineGitAdapter();
        const builder = dependencies.builder ?? new NodeBaselineBuildAdapter();
        const commit = git.resolveRevision(packageRoot, options.revision);
        BaselineRevisions.validateCommit(commit);
        const perfRoot = BaselineBuilder.ensureDirectory(packageRoot, '.perf');
        const worktreesRoot = BaselineBuilder.ensureDirectory(perfRoot, 'worktrees');
        const buildsRoot = BaselineBuilder.ensureDirectory(perfRoot, 'builds');
        const worktreePath = path.join(worktreesRoot, commit);
        const buildPath = path.join(buildsRoot, commit);
        const lockPath = path.join(worktreesRoot, `${commit}.lock`);
        let lockAcquired = false;
        let stagingPath: string | undefined;
        try {
            BaselineBuilder.acquireLock(lockPath);
            lockAcquired = true;
            if (BaselineBuilder.pathExists(buildPath)) {
                if (options.reuseBuild === false) {
                    throw new Error(`Revision build already exists: ${buildPath}`);
                }
                const manifest = RevisionBuilds.verify(buildPath);
                BaselineBuilder.assertMatchingBuild(manifest, commit);
                return BaselineBuilder.fromManifest(options.revision, worktreePath, buildPath, manifest);
            }
            if (BaselineBuilder.pathExists(worktreePath)) {
                git.removeWorktree(packageRoot, worktreePath);
            } else {
                git.pruneWorktrees(packageRoot);
            }
            git.addWorktree(packageRoot, worktreePath, commit);
            if (git.currentCommit(worktreePath) !== commit) {
                throw new Error(`Isolated worktree commit differs from ${commit}`);
            }
            if (git.isDirty(worktreePath)) {
                throw new Error(`Isolated revision worktree is dirty: ${worktreePath}`);
            }
            const sourcePackageRoot = path.join(worktreePath, 'packages', 'agtree');
            const apiKind = BaselineBuilder.detectApiKind(sourcePackageRoot);
            if (apiKind !== BaselineArtifactKind.Current) {
                throw new Error('Unsupported legacy source API. Use a released v4 or 5.0.1 artifact instead');
            }
            const wikiPath = path.join(sourcePackageRoot, 'src', 'compatibility-tables', 'wiki');
            const sourceMtimeMs = BaselineBuilder.newestMtime(path.join(sourcePackageRoot, 'src'));
            const wikiBefore = BaselineBuilder.treeFingerprint(wikiPath);
            await builder.build(worktreePath);
            if (BaselineBuilder.treeFingerprint(wikiPath) !== wikiBefore) {
                git.restoreGenerated(worktreePath);
                if (BaselineBuilder.treeFingerprint(wikiPath) !== wikiBefore) {
                    throw new Error('Generated compatibility wiki files did not restore to stable bytes');
                }
            }
            if (git.currentCommit(worktreePath) !== commit || git.isDirty(worktreePath)) {
                throw new Error('Isolated revision build changed its commit or left a dirty worktree');
            }

            const sourceDist = path.join(sourcePackageRoot, 'dist');
            const entryPath = path.join(sourceDist, 'index.js');
            RevisionBuilds.assertFile(entryPath);
            if (statSync(entryPath).mtimeMs < sourceMtimeMs) {
                throw new Error('Built revision entry point is stale because a source file is newer');
            }
            const sourceFiles = RevisionBuilds.collect(sourceDist);
            stagingPath = mkdtempSync(path.join(buildsRoot, `.build-${commit}-`));
            BaselineBuilder.copyDirectory(sourceDist, path.join(stagingPath, 'dist'));
            const files = RevisionBuilds.collect(path.join(stagingPath, 'dist'));
            if (JSON.stringify(files) !== JSON.stringify(sourceFiles)) {
                throw new Error('Copied revision artifact hashes differ from the isolated build');
            }
            const entry = files.find((file) => file.path === 'dist/index.js');
            if (!entry) {
                throw new Error('Built revision did not produce dist/index.js');
            }
            const manifest: RevisionBuildManifest = {
                schema: PERFORMANCE_REVISION_BUILD_SCHEMA,
                revision: options.revision,
                commit,
                apiKind,
                sourceMtimeMs,
                distSha256: entry.sha256,
                artifactSha256: BaselineHashes.fileList(files),
                files,
            };
            writeFileSync(path.join(stagingPath, 'build.json'), `${JSON.stringify(manifest, null, 2)}\n`, {
                flag: 'wx',
            });
            renameSync(stagingPath, buildPath);
            return {
                revision: options.revision,
                commit,
                apiKind,
                sourceMtimeMs,
                worktreePath,
                buildPath,
                entryPath: path.join(buildPath, 'dist', 'index.js'),
                distSha256: manifest.distSha256,
                artifactSha256: manifest.artifactSha256,
            };
        } finally {
            if (stagingPath) {
                rmSync(stagingPath, { recursive: true, force: true });
            }
            try {
                if (lockAcquired && BaselineBuilder.pathExists(worktreePath)) {
                    git.removeWorktree(packageRoot, worktreePath);
                }
            } finally {
                if (lockAcquired) {
                    rmSync(lockPath, { force: true });
                }
            }
        }
    }

    /**
     * Removes resources left by an interrupted build while keeping verified builds.
     *
     * @param options Revision whose generated resources should be removed.
     * @param dependencies Injectable Git operations.
     */
    public static async cleanup(
        options: BaselineBuildOptions,
        dependencies: BaselineBuilderDependencies = {},
    ): Promise<void> {
        BaselineRevisions.validateRevision(options.revision);
        const packageRoot = path.resolve(options.packageRoot);
        const git = dependencies.git ?? new NodeBaselineGitAdapter();
        const commit = git.resolveRevision(packageRoot, options.revision);
        BaselineRevisions.validateCommit(commit);
        const perfRoot = BaselineBuilder.ensureDirectory(packageRoot, '.perf');
        const worktreesRoot = BaselineBuilder.ensureDirectory(perfRoot, 'worktrees');
        const buildsRoot = BaselineBuilder.ensureDirectory(perfRoot, 'builds');
        const worktreePath = path.join(worktreesRoot, commit);
        if (BaselineBuilder.pathExists(worktreePath)) {
            git.removeWorktree(packageRoot, worktreePath);
        } else {
            git.pruneWorktrees(packageRoot);
        }
        rmSync(path.join(worktreesRoot, `${commit}.lock`), { force: true });
        for (const entry of readdirSync(buildsRoot)) {
            if (entry.startsWith(`.build-${commit}-`)) {
                rmSync(path.join(buildsRoot, entry), { recursive: true, force: true });
            }
        }
    }

    /**
     * Converts a verified manifest to the public build result.
     *
     * @param revision Requested revision expression.
     * @param worktreePath Temporary worktree path.
     * @param buildPath Verified copied build path.
     * @param manifest Verified build manifest.
     *
     * @returns Reused build result.
     */
    private static fromManifest(
        revision: string,
        worktreePath: string,
        buildPath: string,
        manifest: RevisionBuildManifest,
    ): BuiltRevision {
        return {
            revision,
            commit: manifest.commit,
            apiKind: manifest.apiKind,
            sourceMtimeMs: manifest.sourceMtimeMs,
            worktreePath,
            buildPath,
            entryPath: path.join(buildPath, 'dist', 'index.js'),
            distSha256: manifest.distSha256,
            artifactSha256: manifest.artifactSha256,
        };
    }

    /**
     * Checks manifest identity and parser API before reuse.
     *
     * @param manifest Verified build manifest.
     * @param commit Resolved revision commit.
     */
    private static assertMatchingBuild(manifest: RevisionBuildManifest, commit: string): void {
        if (manifest.commit !== commit) {
            throw new Error(`Existing build commit differs from ${commit}`);
        }
        if (manifest.apiKind !== BaselineArtifactKind.Current) {
            throw new Error('Unsupported legacy build API. Use a released v4 or 5.0.1 artifact instead');
        }
    }

    /**
     * Acquires an inter-process build lock without replacing an active lock.
     *
     * @param lockPath Commit-specific lock path.
     */
    private static acquireLock(lockPath: string): void {
        try {
            writeFileSync(lockPath, `${process.pid}\n`, { flag: 'wx' });
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
                throw new Error(
                    `Build lock exists: ${lockPath}. Stop the build, then run pnpm perf:baseline HEAD --cleanup`,
                );
            }
            throw error;
        }
    }

    /**
     * Detects whether source exports the current parser pipeline API.
     *
     * @param sourcePackageRoot Isolated AGTree package root.
     *
     * @returns Detected parser API family.
     */
    private static detectApiKind(sourcePackageRoot: string): BaselineArtifactKind {
        const indexPath = path.join(sourcePackageRoot, 'src', 'index.ts');
        RevisionBuilds.assertFile(indexPath);
        const source = readFileSync(indexPath, 'utf8');
        const currentExports = [
            /^\s*export\s*\{(?!\s*type\b)[^}]*\bRuleParserPipeline\b[^}]*\}/m,
            /^\s*export\s+(?:class|function|const)\s+RuleParserPipeline\b/m,
        ];
        return currentExports.some((pattern) => pattern.test(source))
            ? BaselineArtifactKind.Current
            : BaselineArtifactKind.Legacy;
    }

    /**
     * Hashes every generated wiki byte to detect and restore tracked changes.
     *
     * @param sourcePath Generated wiki directory.
     *
     * @returns Stable content fingerprint.
     */
    private static treeFingerprint(sourcePath: string): string {
        if (!BaselineBuilder.pathExists(sourcePath)) {
            return 'missing';
        }
        const hash = createHash('sha256');
        const visit = (entryPath: string, relative: string): void => {
            const metadata = lstatSync(entryPath);
            if (metadata.isSymbolicLink()) {
                throw new Error(`Generated source contains a symlink: ${entryPath}`);
            }
            if (metadata.isDirectory()) {
                for (const entry of readdirSync(entryPath).sort()) {
                    visit(path.join(entryPath, entry), `${relative}/${entry}`);
                }
            } else if (metadata.isFile()) {
                hash.update(relative).update(readFileSync(entryPath));
            } else {
                throw new Error(`Generated source is not a regular file or directory: ${entryPath}`);
            }
        };
        visit(sourcePath, '');
        return hash.digest('hex');
    }

    /**
     * Creates a fixed internal directory and rejects symlink substitution.
     *
     * @param parent Verified parent directory.
     * @param name Fixed child directory name.
     *
     * @returns Confined child directory.
     */
    private static ensureDirectory(parent: string, name: string): string {
        const directory = path.join(parent, name);
        if (!BaselineBuilder.pathExists(directory)) {
            mkdirSync(directory);
        }
        RevisionBuilds.assertDirectory(directory);
        return directory;
    }

    /**
     * Tests path existence without following a symbolic link.
     *
     * @param target Path to inspect.
     *
     * @returns Whether the directory entry exists.
     */
    private static pathExists(target: string): boolean {
        try {
            lstatSync(target);
            return true;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
                return false;
            }
            throw error;
        }
    }

    /**
     * Finds the newest source modification time without following symlinks.
     *
     * @param sourcePath Source file or directory.
     *
     * @returns Newest modification time in milliseconds.
     */
    private static newestMtime(sourcePath: string): number {
        const metadata = lstatSync(sourcePath);
        if (metadata.isSymbolicLink()) {
            throw new Error(`Revision source contains a symlink: ${sourcePath}`);
        }
        if (metadata.isFile()) {
            return metadata.mtimeMs;
        }
        if (!metadata.isDirectory()) {
            throw new Error(`Revision source is not a regular file or directory: ${sourcePath}`);
        }
        let newest = 0;
        for (const entry of readdirSync(sourcePath)) {
            newest = Math.max(newest, BaselineBuilder.newestMtime(path.join(sourcePath, entry)));
        }
        return newest;
    }

    /**
     * Copies a build tree while refusing links and special files.
     *
     * @param source Source directory.
     * @param destination New destination directory.
     */
    private static copyDirectory(source: string, destination: string): void {
        RevisionBuilds.assertDirectory(source);
        mkdirSync(destination, { recursive: true });
        for (const entry of readdirSync(source, { withFileTypes: true })) {
            const sourceEntry = path.join(source, entry.name);
            const destinationEntry = path.join(destination, entry.name);
            const metadata = lstatSync(sourceEntry);
            if (metadata.isSymbolicLink()) {
                throw new Error(`Built artifact contains a symlink: ${sourceEntry}`);
            }
            if (metadata.isDirectory()) {
                BaselineBuilder.copyDirectory(sourceEntry, destinationEntry);
            } else if (metadata.isFile()) {
                copyFileSync(sourceEntry, destinationEntry);
            } else {
                throw new Error(`Built artifact is not a regular file or directory: ${sourceEntry}`);
            }
        }
    }
}
