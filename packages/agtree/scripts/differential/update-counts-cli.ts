import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';

import { CliOptions } from '../shared/cli-options';
import { OperationStatus } from '../shared/status';

import { KnownDifferenceRegistryCounts } from './known-difference-counts';
import { KnownDifferenceRegistry } from './known-difference-registry';

/**
 * Explicit known-difference count update command.
 */
export class UpdateCountsCli {
    /**
     * Rewrites counts in an existing registry from a JSON object of observed counts.
     *
     * @param argv Registry path and observed-count JSON path.
     * @param write Output writer.
     *
     * @returns Zero for a valid update and one for invalid input.
     */
    public static main(
        argv: readonly string[],
        write: (text: string) => unknown = (text) => process.stdout.write(text),
    ): number {
        try {
            const command = new Command()
                .argument('<registry>', 'Known-difference registry path')
                .argument('<observed-counts>', 'Observed-count JSON path');
            CliOptions.parse(command, argv);
            const [registryPath, countsPath] = command.args;
            const source = readFileSync(registryPath, 'utf8');
            KnownDifferenceRegistry.parse(JSON.parse(source));
            const updates = JSON.parse(readFileSync(countsPath, 'utf8')) as Record<string, Record<string, number>>;
            const updated = KnownDifferenceRegistryCounts.rewrite(source, updates);
            KnownDifferenceRegistry.parse(JSON.parse(updated));
            if (updated !== source) {
                writeFileSync(registryPath, updated, 'utf8');
            }
            write(`${JSON.stringify({ status: OperationStatus.Passed, registry: path.resolve(registryPath) })}\n`);
            return 0;
        } catch (error) {
            write(`${JSON.stringify({
                status: OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = UpdateCountsCli.main(process.argv.slice(2));
}
