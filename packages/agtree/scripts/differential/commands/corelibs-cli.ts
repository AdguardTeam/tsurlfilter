import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OperationStatus } from '../../shared/status';
import { DifferentialCliError } from '../cli-status';

import { CoreLibsDifferential, type CoreLibsDifferentialOptions } from './corelibs';
import { DifferentialCommandOptions } from './options';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Injectable command dependencies for tests and embedded runs.
 */
export interface CoreLibsCliDependencies extends Partial<CoreLibsDifferentialOptions> {
    /**
     * Summary output writer.
     */
    readonly write?: (text: string) => unknown;
}

/**
 * CoreLibs differential command line interface.
 */
export class CoreLibsDifferentialCli {
    /**
     * Runs the optional CoreLibs differential command and prints one JSON summary line.
     *
     * @param argv Command arguments without the program name.
     * @param overrides Test replacements for run inputs and output.
     *
     * @returns Zero for passed, one for failed, two for unavailable infrastructure, or three for skipped.
     */
    public static async main(
        argv: readonly string[],
        overrides: CoreLibsCliDependencies = {},
    ): Promise<number> {
        const { write, ...dependencies } = overrides;
        const output = write ?? ((text: string) => process.stdout.write(text));
        try {
            const parsed = DifferentialCommandOptions.corelibs(argv);
            const result = await CoreLibsDifferential.run({
                ...parsed,
                ...dependencies,
                environment: dependencies.environment ?? process.env,
                commandLine: dependencies.commandLine ?? CoreLibsDifferentialCli.commandLine(argv),
            });
            const packageRoot = dependencies.packageRoot ?? PACKAGE_ROOT;
            output(`${JSON.stringify({
                status: result.status,
                ...(result.reason ? { reason: result.reason } : {}),
                reports: result.reports.map((report) => ({
                    reference: report.reference,
                    status: report.status,
                    partial: report.partial,
                    ...(report.unregisteredRevisions.length > 0
                        ? { unregisteredRevisions: report.unregisteredRevisions }
                        : {}),
                    excludedLines: report.excludedLines,
                    totals: report.totals,
                    clusters: report.clusters,
                    lifecycle: report.lifecycle,
                    ...(report.paths
                        ? {
                            paths: {
                                json: path.relative(packageRoot, report.paths.json),
                                markdown: path.relative(packageRoot, report.paths.markdown),
                                jsonl: path.relative(packageRoot, report.paths.jsonl),
                            },
                        }
                        : {}),
                })),
            })}\n`);
            return DifferentialCliError.exitCode(result.status);
        } catch (error) {
            const status = error instanceof DifferentialCliError
                ? error.status
                : OperationStatus.Failed;
            output(`${JSON.stringify({
                status,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return DifferentialCliError.exitCode(status);
        }
    }

    /**
     * Builds the public command line recorded in report metadata.
     *
     * The stable script path replaces machine-specific interpreter and absolute
     * bootstrap paths, while the selected options remain exact.
     *
     * @param argv Command arguments without the program name.
     *
     * @returns Stable command line with the actual arguments.
     */
    public static commandLine(argv: readonly string[]): string[] {
        return ['tsx', 'scripts/differential/commands/corelibs-cli.ts', ...argv];
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await CoreLibsDifferentialCli.main(process.argv.slice(2));
}
