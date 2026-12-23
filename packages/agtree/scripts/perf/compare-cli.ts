import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command, Option } from 'commander';

import { CliOptions } from '../shared/cli-options';

import { PerformanceReport } from './report';
import { PerformanceCommandStatus } from './status';

/**
 * Comparison output format.
 */
export enum ComparisonFormat {
    Json = 'json',
    Markdown = 'md',
}

/**
 * Parsed comparison command options.
 */
export interface CompareCommandOptions {
    /**
     * Reference report path.
     */
    reference: string;

    /**
     * Head report path.
     */
    head: string;

    /**
     * Output format.
     */
    format: ComparisonFormat;

    /**
     * Whether the reference is the merge base.
     */
    againstMergeBase: boolean;
}

/**
 * Shared-schema performance comparison command.
 */
export class CompareCli {
    /**
     * Parses comparison arguments without starting I/O.
     *
     * @param argv Arguments after perf:compare.
     *
     * @returns Validated comparison options.
     */
    public static parseArgs(argv: string[]): CompareCommandOptions {
        const command = new Command()
            .argument('<reference>', 'Reference report path')
            .argument('<head>', 'Head report path')
            .addOption(new Option('--format <format>', 'Output format')
                .choices(Object.values(ComparisonFormat))
                .default(ComparisonFormat.Json))
            .option('--merge-base', 'The reference is the merge base', false);
        CliOptions.parse(command, argv);
        const [reference, head] = command.args;
        const { format, mergeBase } = command.opts<{ format: ComparisonFormat; mergeBase: boolean }>();
        return {
            reference, head, format, againstMergeBase: mergeBase,
        };
    }

    /**
     * Compares two reports and writes JSON or Markdown to standard output.
     *
     * @param argv Arguments after perf:compare.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const options = CompareCli.parseArgs(argv);
            const [referenceBody, headBody] = await Promise.all([
                readFile(path.resolve(options.reference), 'utf8'),
                readFile(path.resolve(options.head), 'utf8'),
            ]);
            const comparison = PerformanceReport.compare(
                JSON.parse(referenceBody),
                JSON.parse(headBody),
                {
                    againstMergeBase: options.againstMergeBase,
                    commandLine: ['perf:compare', ...argv],
                },
            );
            const output = options.format === ComparisonFormat.Markdown
                ? PerformanceReport.markdown(comparison)
                : `${JSON.stringify(comparison, null, 2)}\n`;
            process.stdout.write(output);
            return 0;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Refused,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await CompareCli.main(process.argv.slice(2));
}
