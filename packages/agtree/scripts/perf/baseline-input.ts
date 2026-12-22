import { lstat, readFile } from 'node:fs/promises';

import { type BaselineCommand, type BaselineInput, baselineInputSchema } from './baseline-result';

/**
 * Reads normalized measurement files without importing their producers.
 */
export class BaselineInputLoader {
    /**
     * Loads and validates selected input files.
     *
     * @param paths Explicit normalized input paths.
     *
     * @returns Inputs in selected path order.
     */
    public static async load(paths: string[]): Promise<BaselineInput[]> {
        const inputs: BaselineInput[] = [];
        const commands = new Set<BaselineCommand>();
        for (const inputPath of paths) {
            // Sequential reads keep the first reported input error deterministic.
            // eslint-disable-next-line no-await-in-loop
            const metadata = await lstat(inputPath);
            if (!metadata.isFile() || metadata.isSymbolicLink()) {
                throw new Error(`Baseline input must be a regular file without symlinks: ${inputPath}`);
            }
            // eslint-disable-next-line no-await-in-loop
            const body = await readFile(inputPath, 'utf8');
            const input = baselineInputSchema.parse(JSON.parse(body));
            if (commands.has(input.command)) {
                throw new Error(`Duplicate baseline input command: ${input.command}`);
            }
            commands.add(input.command);
            inputs.push(input);
        }
        return inputs;
    }
}
