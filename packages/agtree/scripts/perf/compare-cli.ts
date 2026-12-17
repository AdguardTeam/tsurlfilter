import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
        const positional: string[] = [];
        let format = ComparisonFormat.Json;
        let againstMergeBase = false;
        for (let index = 0; index < argv.length; index += 1) {
            const argument = argv[index];
            if (argument === '--merge-base') {
                againstMergeBase = true;
                continue;
            }
            if (argument === '--format') {
                const value = argv[index + 1];
                if (value !== ComparisonFormat.Json && value !== ComparisonFormat.Markdown) {
                    throw new Error('The --format value must be json or md');
                }
                format = value;
                index += 1;
                continue;
            }
            if (argument.startsWith('--')) {
                throw new Error(`Unknown option: ${argument}`);
            }
            positional.push(argument);
        }
        if (positional.length !== 2) {
            throw new Error('Use perf:compare <a> <b> [--format md]');
        }
        return {
            reference: positional[0], head: positional[1], format, againstMergeBase,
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
