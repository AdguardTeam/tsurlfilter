import {
    rename as fsRename,
    lstat,
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rm,
    writeFile,
} from 'node:fs/promises';
import path from 'node:path';

import { type BaselineGitAdapter } from './baseline-git';
import { BaselineCommand, type BaselineInput } from './baseline-result';
import { BaselineRuntimeResults } from './baseline-runtime';

/**
 * Normalized input production request.
 */
export interface BaselineInputProduceOptions {
    /**
     * Caller AGTree package root.
     */
    packageRoot: string;

    /**
     * Measurement command represented by the report.
     */
    command: BaselineCommand;

    /**
     * Existing shared runtime report path.
     */
    reportPath: string;

    /**
     * Whether an existing normalized input may be replaced.
     */
    force?: boolean;
}

/**
 * Injectable producer operations.
 */
export interface BaselineInputProducerDependencies {
    /**
     * Git adapter used to verify the measured revision build.
     */
    git?: BaselineGitAdapter;

    /**
     * Atomic same-filesystem rename operation.
     */
    rename?: (oldPath: string, newPath: string) => Promise<void>;
}

/**
 * Produced normalized input and its output path.
 */
export interface ProducedBaselineInput {
    /**
     * Validated normalized baseline input.
     */
    input: BaselineInput;

    /**
     * Package-local ignored normalized input path.
     */
    path: string;
}

/**
 * Produces normalized inputs from existing shared runtime reports.
 */
export class BaselineInputProducer {
    /**
     * Validates a shared report and writes its normalized input atomically.
     * The rename provides atomic visibility, not power-loss durability.
     *
     * @param options Report selection and overwrite policy.
     * @param dependencies Injectable Git and rename operations.
     *
     * @returns Normalized input and ignored output path.
     */
    public static async produce(
        options: BaselineInputProduceOptions,
        dependencies: BaselineInputProducerDependencies = {},
    ): Promise<ProducedBaselineInput> {
        const reportMetadata = await lstat(options.reportPath);
        if (!reportMetadata.isFile() || reportMetadata.isSymbolicLink()) {
            throw new Error(`Runtime report must be a regular file without symlinks: ${options.reportPath}`);
        }
        const report = JSON.parse(await readFile(options.reportPath, 'utf8'));
        const input = BaselineRuntimeResults.fromReport(report, {
            packageRoot: options.packageRoot,
            command: options.command,
            git: dependencies.git,
        });
        const root = path.resolve(options.packageRoot);
        const perfRoot = await BaselineInputProducer.ensureDirectory(root, '.perf');
        const directory = await BaselineInputProducer.ensureDirectory(perfRoot, 'inputs');
        const basename = `${options.command}-${input.commit}`;
        const outputPath = path.join(directory, `${basename}.json`);
        const lockPath = path.join(directory, `.${basename}.lock`);
        let lockAcquired = false;
        let stagingDirectory: string | undefined;
        try {
            await BaselineInputProducer.acquireLock(lockPath);
            lockAcquired = true;
            if (await BaselineInputProducer.pathExists(outputPath)) {
                if (!options.force) {
                    throw new Error(`Normalized input already exists: ${outputPath}. Use --force to replace it`);
                }
                const outputMetadata = await lstat(outputPath);
                if (!outputMetadata.isFile() || outputMetadata.isSymbolicLink()) {
                    throw new Error(`Expected a regular normalized input without symlinks: ${outputPath}`);
                }
            }
            stagingDirectory = await mkdtemp(path.join(directory, '.input-'));
            const stagingPath = path.join(stagingDirectory, 'result.json');
            await writeFile(stagingPath, `${JSON.stringify(input, null, 2)}\n`, { flag: 'wx' });
            await (dependencies.rename ?? fsRename)(stagingPath, outputPath);
            return { input, path: outputPath };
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
     * Removes stale input locks and staging directories without deleting normalized inputs.
     *
     * @param packageRoot AGTree package root.
     */
    public static async cleanup(packageRoot: string): Promise<void> {
        const directory = path.join(path.resolve(packageRoot), '.perf', 'inputs');
        if (!await BaselineInputProducer.pathExists(directory)) {
            return;
        }
        const metadata = await lstat(directory);
        if (!metadata.isDirectory() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a real input directory without symlinks: ${directory}`);
        }
        const entries = await readdir(directory);
        const lockPattern = new RegExp(`^\\.(?:${Object.values(BaselineCommand).join('|')})-[0-9a-f]{40}\\.lock$`);
        await Promise.all(entries.filter((entry) => (
            lockPattern.test(entry)
            || entry.startsWith('.input-')
        )).map((entry) => rm(path.join(directory, entry), { recursive: true, force: true })));
    }

    /**
     * Acquires an inter-process producer lock.
     *
     * @param lockPath Input-specific lock path.
     */
    private static async acquireLock(lockPath: string): Promise<void> {
        try {
            await writeFile(lockPath, `${process.pid}\n`, { flag: 'wx' });
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
                throw new Error(
                    `Input lock exists: ${lockPath}. Stop the producer, then run pnpm perf:baseline HEAD --cleanup`,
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
        if (!await BaselineInputProducer.pathExists(directory)) {
            await mkdir(directory);
        }
        const metadata = await lstat(directory);
        if (!metadata.isDirectory() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a real input directory without symlinks: ${directory}`);
        }
        return directory;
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
