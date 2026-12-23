import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { PerformanceReport, type PerformanceResult } from './report';

/**
 * Paths to one written result.
 */
export interface WrittenPerformanceResult {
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
 * Writes package-local ignored performance results.
 */
export class PerformanceResultWriter {
    /**
     * Writes JSON and Markdown reports below `.perf/results`.
     *
     * @param packageRoot AGTree package root.
     * @param command Command name used in the file name.
     * @param result Shared performance result.
     *
     * @returns Written JSON and Markdown paths.
     */
    public static async write(
        packageRoot: string,
        command: string,
        result: PerformanceResult,
    ): Promise<WrittenPerformanceResult> {
        const directory = path.join(packageRoot, '.perf', 'results');
        await mkdir(directory, { recursive: true });
        const timestamp = result.meta.recordedAt.replaceAll(/[:.]/g, '-');
        const basename = `${command}-${timestamp}-${result.meta.distSha256.slice(0, 12)}`;
        const json = path.join(directory, `${basename}.json`);
        const markdown = path.join(directory, `${basename}.md`);
        await Promise.all([
            writeFile(json, `${JSON.stringify(result, null, 2)}\n`),
            writeFile(markdown, PerformanceReport.markdownResult(result)),
        ]);
        return { json, markdown };
    }
}
