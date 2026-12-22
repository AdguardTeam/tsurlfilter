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

/**
 * One atomic output below a confined directory.
 */
export interface ConfinedWriteOptions {
    /**
     * Confined output directory.
     */
    directory: string;

    /**
     * Output file name without the `.json` extension. The lock uses the same name.
     */
    basename: string;

    /**
     * Complete file content.
     */
    content: string;

    /**
     * Prefix of the staging directory.
     */
    stagingPrefix: string;

    /**
     * Output name used in error messages, such as `Baseline`.
     */
    noun: string;

    /**
     * Whether an existing regular file may be replaced.
     */
    force?: boolean;

    /**
     * Atomic same-filesystem rename operation.
     */
    rename?: (oldPath: string, newPath: string) => Promise<void>;
}

/**
 * Locks, directories, and atomic outputs of the baseline commands. No operation follows a symbolic link.
 */
export class ConfinedFiles {
    /**
     * Creates nested fixed directories and rejects symlink substitution.
     *
     * @param root Trusted parent directory.
     * @param names Fixed child directory names, outermost first.
     *
     * @returns Innermost directory.
     */
    public static async ensureDirectory(root: string, ...names: readonly string[]): Promise<string> {
        let directory = root;
        for (const name of names) {
            directory = path.join(directory, name);
            // Each directory must be checked before its child is created.
            // eslint-disable-next-line no-await-in-loop
            if (!await ConfinedFiles.pathExists(directory)) {
                // eslint-disable-next-line no-await-in-loop
                await mkdir(directory);
            }
            // eslint-disable-next-line no-await-in-loop
            await ConfinedFiles.assertDirectory(directory);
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
    public static async pathExists(target: string): Promise<boolean> {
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

    /**
     * Acquires an inter-process lock without replacing an active one.
     *
     * @param lockPath Lock file path.
     * @param noun Locked output name used in the error message.
     */
    public static async acquireLock(lockPath: string, noun: string): Promise<void> {
        try {
            await writeFile(lockPath, `${process.pid}\n`, { flag: 'wx' });
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
                throw new Error(
                    // eslint-disable-next-line max-len
                    `${noun} lock exists: ${lockPath}. Stop the other command, then run pnpm perf:baseline HEAD --cleanup`,
                );
            }
            throw error;
        }
    }

    /**
     * Writes one file under a lock without exposing partial content.
     * The rename provides atomic visibility, not power-loss durability.
     *
     * @param options Output location, content, and overwrite policy.
     *
     * @returns Written file path.
     */
    public static async write(options: ConfinedWriteOptions): Promise<string> {
        const { directory, basename, noun } = options;
        const outputPath = path.join(directory, `${basename}.json`);
        const lockPath = path.join(directory, `.${basename}.lock`);
        await ConfinedFiles.acquireLock(lockPath, noun);
        let stagingDirectory: string | undefined;
        try {
            if (await ConfinedFiles.pathExists(outputPath)) {
                await ConfinedFiles.assertRegularFile(outputPath);
                if (!options.force) {
                    throw new Error(`${noun} already exists: ${outputPath}. Use --force to replace it`);
                }
            }
            stagingDirectory = await mkdtemp(path.join(directory, options.stagingPrefix));
            const stagingPath = path.join(stagingDirectory, 'result.json');
            await writeFile(stagingPath, options.content, { flag: 'wx' });
            await (options.rename ?? fsRename)(stagingPath, outputPath);
            return outputPath;
        } finally {
            if (stagingDirectory) {
                await rm(stagingDirectory, { recursive: true, force: true });
            }
            await rm(lockPath, { force: true });
        }
    }

    /**
     * Removes stale entries of one directory. A missing directory has none.
     *
     * @param directory Confined directory.
     * @param isStale Selects locks and staging directories by entry name.
     */
    public static async cleanup(directory: string, isStale: (name: string) => boolean): Promise<void> {
        if (!await ConfinedFiles.pathExists(directory)) {
            return;
        }
        await ConfinedFiles.assertDirectory(directory);
        const entries = await readdir(directory);
        await Promise.all(entries.filter(isStale).map((entry) => (
            rm(path.join(directory, entry), { recursive: true, force: true })
        )));
    }

    /**
     * Requires a directory that is not a symlink.
     *
     * @param directory Directory to inspect.
     */
    private static async assertDirectory(directory: string): Promise<void> {
        const metadata = await lstat(directory);
        if (!metadata.isDirectory() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a real directory without symlinks: ${directory}`);
        }
    }

    /**
     * Requires a regular file that is not a symlink.
     *
     * @param filePath File to inspect.
     */
    private static async assertRegularFile(filePath: string): Promise<void> {
        const metadata = await lstat(filePath);
        if (!metadata.isFile() || metadata.isSymbolicLink()) {
            throw new Error(`Expected a regular file without symlinks: ${filePath}`);
        }
    }
}
