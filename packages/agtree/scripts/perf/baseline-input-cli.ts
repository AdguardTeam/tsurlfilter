import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command, Option } from 'commander';

import { CliOptions } from '../shared/cli-options';

import { BaselineInputProducer, type BaselineInputProducerDependencies } from './baseline-input-producer';
import { BaselineCommand } from './baseline-result';
import { PerformanceCommandFailure } from './command-failure';
import { PerformanceCommandStatus } from './status';

/**
 * Commands whose reports can be converted. Downstream reports have another cell format.
 */
const REPORT_COMMANDS = Object.values(BaselineCommand).filter((command) => command !== BaselineCommand.Downstream);

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Parsed normalized input producer arguments.
 */
export interface BaselineInputCommandOptions {
    /**
     * Existing shared runtime report path, or null for help.
     */
    reportPath: string | null;

    /**
     * Measurement command represented by the report, or null for help.
     */
    command: BaselineCommand | null;

    /**
     * Whether an existing normalized input may be replaced.
     */
    force: boolean;

    /**
     * Whether help was requested.
     */
    help: boolean;
}

/**
 * Command-line adapter for normalized baseline input production.
 */
export class BaselineInputCli {
    /**
     * Parses producer arguments without reading a report.
     *
     * @param argv Arguments after perf:baseline:input.
     *
     * @returns Validated producer options.
     */
    public static parseArgs(argv: string[]): BaselineInputCommandOptions {
        const parser = new Command()
            .argument('[report]', 'Runtime report path')
            .addOption(new Option('--command <command>', 'Measurement command')
                .choices(REPORT_COMMANDS))
            .option('--force', 'Replace an existing normalized input', false)
            .option('--help', 'Print the help', false);
        CliOptions.parse(parser, argv);
        const { command = null, force, help } = parser.opts<{
            command?: BaselineCommand;
            force: boolean;
            help: boolean;
        }>();
        const [reportPath = null] = parser.args;
        if (help) {
            return {
                reportPath: null, command, force, help,
            };
        }
        if (!reportPath || !command) {
            throw new Error('One report path and --command are required');
        }
        return {
            reportPath, command, force, help,
        };
    }

    /**
     * Produces one normalized input and reports its location.
     *
     * @param argv Arguments after perf:baseline:input.
     * @param packageRoot Caller AGTree package root.
     * @param dependencies Injectable producer operations.
     *
     * @returns Process exit code.
     */
    public static async main(
        argv: string[],
        packageRoot = PACKAGE_ROOT,
        dependencies: BaselineInputProducerDependencies = {},
    ): Promise<number> {
        try {
            const options = BaselineInputCli.parseArgs(argv);
            if (options.help) {
                process.stdout.write([
                    'Usage: pnpm perf:baseline:input <report> --command <command>',
                    `Commands: ${REPORT_COMMANDS.join(', ')}`,
                    'Options: --force, --help',
                    '',
                ].join('\n'));
                return 0;
            }
            if (!options.reportPath || !options.command) {
                throw new Error('One report path and --command are required');
            }
            const produced = await BaselineInputProducer.produce({
                packageRoot,
                reportPath: options.reportPath,
                command: options.command,
                force: options.force,
            }, dependencies);
            process.stdout.write(`${JSON.stringify(produced.input)}\n`);
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Ok,
                path: produced.path,
            })}\n`);
            return 0;
        } catch (error) {
            return PerformanceCommandFailure.report(error);
        }
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await BaselineInputCli.main(process.argv.slice(2));
}
