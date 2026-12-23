import {
    mkdir,
    mkdtemp,
    rename,
    rm,
    stat,
    writeFile,
} from 'node:fs/promises';
import path from 'node:path';

import { ExternalPerformanceReport, type ExternalPerformanceResult } from './external-report';

/**
 * Paths written for one external benchmark report.
 */
export interface ExternalPerformanceOutputPaths {
    /**
     * JSON report path.
     */
    json: string;

    /**
     * Markdown report path.
     */
    markdown: string;
}

/**
 * Writes external benchmark results below the ignored package-local directory.
 */
export class ExternalPerformanceOutput {
    /**
     * Writes matching JSON and Markdown reports.
     *
     * @param packageRoot AGTree package root.
     * @param command Short command identifier.
     * @param result Validated external result.
     *
     * @returns Written report paths.
     */
    public static async write(
        packageRoot: string,
        command: string,
        result: ExternalPerformanceResult,
    ): Promise<ExternalPerformanceOutputPaths> {
        if (!/^[a-z][a-z0-9-]*$/.test(command)) {
            throw new Error('External output command must be a safe lowercase identifier');
        }
        const resultsDirectory = path.join(packageRoot, '.perf', 'results');
        await mkdir(resultsDirectory, { recursive: true });
        const timestamp = result.meta.recordedAt.replaceAll(/[:.]/g, '-');
        const basename = `${command}-${timestamp}-${result.meta.distSha256.slice(0, 12)}`;
        const finalDirectory = path.join(resultsDirectory, basename);
        const stagingPrefix = `${finalDirectory}.partial-`;
        try {
            await stat(finalDirectory);
            throw new Error(`Output run directory already exists: ${finalDirectory}`);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
                throw error;
            }
        }
        const stagingDirectory = await mkdtemp(stagingPrefix);
        const json = path.join(finalDirectory, 'report.json');
        const markdown = path.join(finalDirectory, 'report.md');
        try {
            await Promise.all([
                writeFile(path.join(stagingDirectory, 'report.json'), `${JSON.stringify(result, null, 2)}\n`),
                writeFile(path.join(stagingDirectory, 'report.md'), ExternalPerformanceReport.markdown(result)),
            ]);
            await rename(stagingDirectory, finalDirectory);
        } catch (error) {
            await rm(stagingDirectory, { recursive: true, force: true });
            throw error;
        }
        return { json, markdown };
    }
}
