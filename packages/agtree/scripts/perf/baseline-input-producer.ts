import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';

import { type BaselineGitAdapter } from './baseline-git';
import { BaselineCommand, type BaselineInput } from './baseline-result';
import { BaselineRuntimeResults } from './baseline-runtime';
import { ConfinedFiles } from './confined-files';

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
        const directory = await ConfinedFiles.ensureDirectory(path.resolve(options.packageRoot), '.perf', 'inputs');
        const outputPath = await ConfinedFiles.write({
            directory,
            basename: `${options.command}-${input.commit}`,
            content: `${JSON.stringify(input, null, 2)}\n`,
            stagingPrefix: '.input-',
            noun: 'Normalized input',
            force: options.force,
            rename: dependencies.rename,
        });
        return { input, path: outputPath };
    }

    /**
     * Removes stale input locks and staging directories without deleting normalized inputs.
     *
     * @param packageRoot AGTree package root.
     */
    public static async cleanup(packageRoot: string): Promise<void> {
        const directory = path.join(path.resolve(packageRoot), '.perf', 'inputs');
        const lockPattern = new RegExp(`^\\.(?:${Object.values(BaselineCommand).join('|')})-[0-9a-f]{40}\\.lock$`);
        await ConfinedFiles.cleanup(directory, (entry) => lockPattern.test(entry) || entry.startsWith('.input-'));
    }
}
