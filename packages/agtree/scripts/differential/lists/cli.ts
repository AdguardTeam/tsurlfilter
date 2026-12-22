import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OperationStatus } from '../../shared/status';
import { DifferentialCliError } from '../cli-status';
import { DifferentialCommandOptions } from '../commands/options';

import { ListDifferential, type ListDifferentialOptions } from './run';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Command line of the list differential.
 */
export class ListDifferentialCli {
    /**
     * Runs the command and prints one JSON summary line. Progress goes to standard error.
     *
     * @param argv Command arguments without the program name.
     * @param overrides Test replacements for run inputs and output.
     *
     * @returns Zero when every difference is explained, one for unexplained differences or an incomplete run, two for
     * unavailable infrastructure, or three when no selected reference is available.
     */
    public static async main(
        argv: readonly string[],
        overrides: ListDifferentialOptions & { write?: (text: string) => unknown } = {},
    ): Promise<number> {
        const { write = (text: string) => process.stdout.write(text), ...dependencies } = overrides;
        try {
            const result = await ListDifferential.run({
                progress: (text) => process.stderr.write(`${text}\n`),
                ...DifferentialCommandOptions.lists(argv),
                ...dependencies,
                commandLine: ['pnpm', 'test:differential:lists', ...argv],
            });
            const packageRoot = dependencies.packageRoot ?? PACKAGE_ROOT;
            write(`${JSON.stringify({
                status: result.status,
                references: result.references.map(({
                    reference, status, message, report, paths,
                }) => ({
                    reference,
                    status,
                    message,
                    ...(report ? {
                        partial: report.partial,
                        lines: report.lines,
                        rules: report.rules,
                        clusters: report.clusterCounts,
                        filterListDefects: report.filterListDefects.length,
                    } : {}),
                    ...(paths ? { report: path.relative(packageRoot, paths.markdown) } : {}),
                })),
                resources: result.resources,
            })}\n`);
            return DifferentialCliError.exitCode(result.status);
        } catch (error) {
            const status = error instanceof DifferentialCliError ? error.status : OperationStatus.Failed;
            write(`${JSON.stringify({
                status,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return DifferentialCliError.exitCode(status);
        }
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await ListDifferentialCli.main(process.argv.slice(2));
}
