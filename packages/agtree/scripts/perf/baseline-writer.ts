import {
    rename as fsRename,
    lstat,
    mkdir,
    mkdtemp,
    readdir,
    rm,
    writeFile,
} from 'node:fs/promises';
import path from 'node:path';

import { type BaselineResult, BaselineResults } from './baseline-result';

/**
 * Written condensed baseline location.
 */
export interface WrittenBaseline {
    /**
     * Baseline JSON output path.
     */
    path: string;
}

/**
 * Output policy and injectable file operations for atomic writer tests.
 */
export interface BaselineResultWriterDependencies {
    /**
     * Whether an existing regular baseline may be replaced.
     */
    force?: boolean;

    /**
     * Atomic same-filesystem rename operation.
     */
    rename?: (oldPath: string, newPath: string) => Promise<void>;
}

/**
 * Writes condensed baselines atomically below the baseline directory.
 */
export class BaselineResultWriter {
    /**
     * Writes one validated baseline without exposing partial JSON or replacing it by default.
     * The rename provides atomic visibility, not power-loss durability.
     *
     * @param packageRoot AGTree package root.
     * @param result Condensed baseline result.
     * @param dependencies Overwrite policy and injectable atomic rename operation.
     *
     * @returns Written baseline path.
     */
    public static async write(
        packageRoot: string,
        result: BaselineResult,
        dependencies: BaselineResultWriterDependencies = {},
    ): Promise<WrittenBaseline> {
        const serialized = BaselineResults.serialize(result);
        const root = path.resolve(packageRoot);
        const testRoot = await BaselineResultWriter.ensureDirectory(root, 'test');
        const benchmarksRoot = await BaselineResultWriter.ensureDirectory(testRoot, 'benchmarks');
        const directory = await BaselineResultWriter.ensureDirectory(benchmarksRoot, 'baselines');
        const outputPath = path.join(directory, `${result.label}.json`);
        const lockPath = path.join(directory, `.${result.label}.lock`);
        let lockAcquired = false;
        let stagingDirectory: string | undefined;
        try {
            await BaselineResultWriter.acquireLock(lockPath);
            lockAcquired = true;
            if (await BaselineResultWriter.pathExists(outputPath)) {
                await BaselineResultWriter.assertRegularFile(outputPath);
                if (!dependencies.force) {
                    throw new Error(`Baseline already exists: ${outputPath}. Use --force to replace it`);
                }
            }
            stagingDirectory = await mkdtemp(path.join(directory, '.baseline-'));
            const stagingPath = path.join(stagingDirectory, 'result.json');
            await writeFile(stagingPath, serialized, { flag: 'wx' });
            await (dependencies.rename ?? fsRename)(stagingPath, outputPath);
            return { path: outputPath };
        } finally {
            if (stagingDirectory) {
                await rm(stagingDirectory, { recursive: true, force: true });
            }
            if (lockAcquired) {
                await rm(lockPath, { force: true });
            }
        }
    }

    /**
     * Removes stale label locks and staging directories without deleting baselines.
     *
     * @param packageRoot AGTree package root.
     */
    public static async cleanup(packageRoot: string): Promise<void> {
        const directory = path.join(path.resolve(packageRoot), 'test', 'benchmarks', 'baselines');
        if (!await BaselineResultWriter.pathExists(directory)) {
            return;
        }
        const metadata = await lstat(directory);
        if (!metadata.isDirectory() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a real baseline directory without symlinks: ${directory}`);
        }
        const entries = await readdir(directory);
        await Promise.all(entries.filter((entry) => (
            /^\.[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.lock$/.test(entry) || entry.startsWith('.baseline-')
        )).map((entry) => rm(path.join(directory, entry), { recursive: true, force: true })));
    }

    /**
     * Acquires an inter-process lock for one output label.
     *
     * @param lockPath Label-specific lock path.
     */
    private static async acquireLock(lockPath: string): Promise<void> {
        try {
            await writeFile(lockPath, `${process.pid}\n`, { flag: 'wx' });
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
                throw new Error(
                    `Baseline lock exists: ${lockPath}. Stop the writer, then run pnpm perf:baseline HEAD --cleanup`,
                );
            }
            throw error;
        }
    }

    /**
     * Creates a fixed internal directory and rejects symlink substitution.
     *
     * @param parent Verified parent directory.
     * @param name Fixed child directory name.
     *
     * @returns Confined child directory.
     */
    private static async ensureDirectory(parent: string, name: string): Promise<string> {
        const directory = path.join(parent, name);
        if (!await BaselineResultWriter.pathExists(directory)) {
            await mkdir(directory);
        }
        const metadata = await lstat(directory);
        if (!metadata.isDirectory() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a real baseline directory without symlinks: ${directory}`);
        }
        return directory;
    }

    /**
     * Requires a regular output file and refuses to follow a symlink.
     *
     * @param filePath Output file to inspect.
     */
    private static async assertRegularFile(filePath: string): Promise<void> {
        const metadata = await lstat(filePath);
        if (!metadata.isFile() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a regular baseline file without symlinks: ${filePath}`);
        }
    }

    /**
     * Tests path existence without following a symbolic link.
     *
     * @param target Path to inspect.
     *
     * @returns Whether the directory entry exists.
     */
    private static async pathExists(target: string): Promise<boolean> {
        try {
            await lstat(target);
            return true;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
                return false;
            }
            throw error;
        }
    }
}
