import path from 'node:path';

import { type BaselineResult, BaselineResults } from './baseline-result';
import { ConfinedFiles } from './confined-files';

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
        const directory = await ConfinedFiles.ensureDirectory(
            path.resolve(packageRoot),
            'test',
            'benchmarks',
            'baselines',
        );
        return {
            path: await ConfinedFiles.write({
                directory,
                basename: result.label,
                content: serialized,
                stagingPrefix: '.baseline-',
                noun: 'Baseline',
                force: dependencies.force,
                rename: dependencies.rename,
            }),
        };
    }

    /**
     * Removes stale label locks and staging directories without deleting baselines.
     *
     * @param packageRoot AGTree package root.
     */
    public static async cleanup(packageRoot: string): Promise<void> {
        const directory = path.join(path.resolve(packageRoot), 'test', 'benchmarks', 'baselines');
        await ConfinedFiles.cleanup(directory, (entry) => (
            /^\.[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.lock$/.test(entry) || entry.startsWith('.baseline-')
        ));
    }
}
