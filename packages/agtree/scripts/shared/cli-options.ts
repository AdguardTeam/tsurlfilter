import { type Command, CommanderError, InvalidArgumentError } from 'commander';

import { CliUsageError } from './cli-usage-error';

/**
 * Strict option parsing shared by the developer commands.
 *
 * Commander prints errors and exits the process by default. These commands print one machine-readable result
 * and choose their own exit code, so parsing only throws and never prints or exits.
 */
export class CliOptions {
    /**
     * Parses arguments with a Commander definition.
     *
     * In addition to the Commander checks, it rejects repeated options, empty option values, option values that
     * look like another option, and extra arguments. A variadic option can be repeated. The built-in help is
     * disabled, because the output must stay machine-readable.
     *
     * @param command Command definition. Read `opts()` and `processedArgs` from it after parsing. Parse each
     * definition only once.
     * @param argv Arguments without the executable and the script path.
     *
     * @throws CliUsageError when the command line is not valid.
     */
    public static parse(command: Command, argv: readonly string[]): void {
        CliOptions.configure(command);
        try {
            command.parse(argv, { from: 'user' });
        } catch (error) {
            if (error instanceof CommanderError) {
                throw new CliUsageError(error.message.replace(/^error: /, ''));
            }
            throw error;
        }
    }

    /**
     * Creates a Commander value parser for positive decimal integers.
     *
     * @param maximum Largest accepted value.
     *
     * @returns Parser for `option()`, `argument()`, or `argParser()`.
     */
    public static positiveInteger(maximum = Number.MAX_SAFE_INTEGER): (value: string) => number {
        return (value) => {
            const parsed = Number(value);
            if (!/^[1-9]\d*$/.test(value) || parsed > maximum) {
                throw new InvalidArgumentError(`Expected a positive integer up to ${maximum}.`);
            }
            return parsed;
        };
    }

    /**
     * Applies the strict settings to a command and its subcommands.
     *
     * @param command Command definition.
     */
    private static configure(command: Command): void {
        command
            .exitOverride()
            .configureOutput({ writeOut: () => {}, writeErr: () => {} })
            .showSuggestionAfterError(false)
            .helpOption(false)
            .allowExcessArguments(false);
        const used = new Set<string>();
        for (const option of command.options) {
            // Commander emits this event for each occurrence of an option.
            command.on(`option:${option.name()}`, (value: string | null) => {
                const name = option.attributeName();
                if (used.has(name) && !option.variadic) {
                    command.error(`error: option '${option.flags}' cannot be repeated`);
                }
                used.add(name);
                if (typeof value === 'string' && (value === '' || value.startsWith('--'))) {
                    command.error(`error: option '${option.flags}' requires a value`);
                }
            });
        }
        command.commands.forEach(CliOptions.configure);
    }
}
