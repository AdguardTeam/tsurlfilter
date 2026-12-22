import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OperationStatus } from '../../shared/status';
import { DifferentialCliError } from '../cli-status';

import { DifferentialCommandOptions } from './options';
import { UboDifferential, type UboDifferentialOptions } from './ubo';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Injectable command dependencies for tests and embedded runs.
 */
export interface UboCliDependencies extends Partial<UboDifferentialOptions> {
    /**
     * Summary output writer.
     */
    readonly write?: (text: string) => unknown;
}

/**
 * UBO differential command line interface.
 */
export class UboDifferentialCli {
    /**
     * Runs the uBO differential command and prints one JSON summary line.
     *
     * @param argv Command arguments without the program name.
     * @param overrides Test replacements for run inputs and output.
     *
     * @returns Zero for passed, one for failed, two for unavailable infrastructure, or three for skipped.
     */
    public static async main(
        argv: readonly string[],
        overrides: UboCliDependencies = {},
    ): Promise<number> {
        const { write, ...dependencies } = overrides;
        const output = write ?? ((text: string) => process.stdout.write(text));
        try {
            const parsed = DifferentialCommandOptions.ubo(argv);
            const result = await UboDifferential.run({
                commandLine: ['pnpm', 'test:differential:ubo', ...argv],
                ...parsed,
                ...dependencies,
            });
            const packageRoot = realpathSync(dependencies.packageRoot ?? PACKAGE_ROOT);
            output(`${JSON.stringify({
                status: result.status,
                ...(result.reason ? { reason: result.reason } : {}),
                reports: result.reports.map((report) => ({
                    reference: report.reference,
                    side: report.side,
                    status: report.status,
                    partial: report.partial,
                    ...(report.unregisteredRevisions.length > 0
                        ? { unregisteredRevisions: report.unregisteredRevisions }
                        : {}),
                    totals: report.totals,
                    clusters: report.clusters,
                    lifecycle: report.lifecycle,
                    filterListDefects: report.filterListDefects,
                    ...(report.minimization ? { minimization: report.minimization } : {}),
                    ...(report.paths
                        ? {
                            paths: {
                                json: path.relative(packageRoot, report.paths.json),
                                markdown: path.relative(packageRoot, report.paths.markdown),
                                jsonl: path.relative(packageRoot, report.paths.jsonl),
                            },
                        }
                        : {}),
                    ...(report.candidateLockPath
                        ? { candidateLock: path.relative(packageRoot, report.candidateLockPath) }
                        : {}),
                    ...(report.candidateDiffPath
                        ? { candidateDiff: path.relative(packageRoot, report.candidateDiffPath) }
                        : {}),
                })),
                ...(result.candidateDiff
                    ? {
                        candidateDiff: {
                            baselineOnly: result.candidateDiff.baselineOnly.length,
                            candidateOnly: result.candidateDiff.candidateOnly.length,
                            newUpstreamSyntax: result.candidateDiff.newUpstreamSyntax.map((entry) => entry.key),
                            common: result.candidateDiff.common.length,
                        },
                    }
                    : {}),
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
    process.exitCode = await UboDifferentialCli.main(process.argv.slice(2));
}
