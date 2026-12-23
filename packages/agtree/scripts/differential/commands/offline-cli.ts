import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OperationStatus } from '../../shared/status';
import { DifferentialCliError } from '../cli-status';

import { OfflineDifferential, type OfflineRunOptions } from './offline';
import { DifferentialCommandOptions } from './options';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Injectable command dependencies for tests and embedded runs.
 */
export interface OfflineCliDependencies extends Partial<OfflineRunOptions> {
    /**
     * Summary output writer.
     */
    readonly write?: (text: string) => unknown;
}

/**
 * Offline previous-AGTree differential command line interface.
 */
export class OfflineCli {
    /**
     * Runs the differential command and prints one JSON summary line.
     *
     * @param argv Command arguments without the program name.
     * @param overrides Test replacements for run inputs and output.
     *
     * @returns Zero for passed, one for failed, two for unavailable infrastructure, or three for skipped.
     */
    public static main(argv: readonly string[], overrides: OfflineCliDependencies = {}): number {
        const { write, commandLine, ...dependencies } = overrides;
        const output = write ?? ((text: string) => process.stdout.write(text));
        try {
            const parsed = DifferentialCommandOptions.offline(argv);
            const result = OfflineDifferential.run({
                ...parsed,
                ...dependencies,
                commandLine: commandLine ?? ['pnpm', 'test:differential', ...argv],
            });
            const packageRoot = dependencies.packageRoot ?? PACKAGE_ROOT;
            output(`${JSON.stringify({
                status: result.status,
                ...(result.reason ? { reason: result.reason } : {}),
                reports: result.reports.map((report) => ({
                    reference: report.reference,
                    status: report.status,
                    partial: report.partial,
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
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = OfflineCli.main(process.argv.slice(2));
}
