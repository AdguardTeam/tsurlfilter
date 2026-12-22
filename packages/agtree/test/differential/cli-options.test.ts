import { Command } from 'commander';
import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { CliOptions } from '../../scripts/shared/cli-options';
import { CliUsageError } from '../../scripts/shared/cli-usage-error';

const parse = (argv: string[]): { options: Record<string, unknown>; args: unknown[] } => {
    const command = new Command()
        .argument('[input]')
        .option('--name <text>', 'Text value', 'default')
        .option('--limit <count>', 'Number value', CliOptions.positiveInteger(100))
        .option('--tag <text...>', 'Repeatable value')
        .option('--verify', 'Flag');
    CliOptions.parse(command, argv);
    return { options: command.opts(), args: command.processedArgs };
};

describe('strict command line options', () => {
    it('returns defaults, converted values, repeated variadic values, and arguments', () => {
        expect(parse([])).toEqual({ options: { name: 'default' }, args: [undefined] });
        expect(parse(['--limit', '12', '--tag', 'a', '--tag', 'b', '--verify', '--name=x', 'input'])).toEqual({
            options: {
                name: 'x', limit: 12, tag: ['a', 'b'], verify: true,
            },
            args: ['input'],
        });
    });

    it.each([
        ['an unknown option', ['--unknown'], /unknown option '--unknown'/],
        ['an abbreviated option', ['--nam', 'x'], /unknown option '--nam'/],
        ['a missing value', ['--name'], /argument missing/],
        ['an empty value', ['--name', ''], /requires a value/],
        ['an empty inline value', ['--name='], /requires a value/],
        ['another option as the value', ['--name', '--verify'], /requires a value/],
        ['a repeated option', ['--name', 'a', '--name', 'b'], /cannot be repeated/],
        ['a repeated flag', ['--verify', '--verify'], /cannot be repeated/],
        ['an extra argument', ['a', 'b'], /too many arguments/],
        ['the built-in help option', ['--help'], /unknown option/],
    ])('rejects %s without output', (_name, argv, message) => {
        const stdout = vi.spyOn(process.stdout, 'write');
        const stderr = vi.spyOn(process.stderr, 'write');
        try {
            expect(() => parse(argv)).toThrow(CliUsageError);
            expect(() => parse(argv)).toThrow(message);
            expect(stdout).not.toHaveBeenCalled();
            expect(stderr).not.toHaveBeenCalled();
        } finally {
            stdout.mockRestore();
            stderr.mockRestore();
        }
    });

    it.each(['0', '-1', '+1', '1.5', '1e1', '01', ' 1', 'x', '101'])('rejects the integer value "%s"', (value) => {
        expect(() => parse([`--limit=${value}`])).toThrow(/positive integer up to 100/);
    });

    describe('repeatable single-value options', () => {
        const parseInputs = (argv: string[]): { inputs: string[]; args: string[] } => {
            const command = new Command()
                .argument('<revision>')
                .addOption(CliOptions.repeatable('--input <file>', 'Input file'))
                .option('--force', 'Flag');
            CliOptions.parse(command, argv);
            return { inputs: command.opts<{ input: string[] }>().input, args: command.args };
        };

        it.each([
            [['HEAD'], []],
            [['HEAD', '--input', 'a', '--input=b', '--force'], ['a', 'b']],
            [['--input', 'a', 'HEAD'], ['a']],
            [['--input', 'a', 'HEAD', '--input', 'b'], ['a', 'b']],
        ])('takes one value per occurrence in %j', (argv, inputs) => {
            expect(parseInputs(argv)).toEqual({ inputs, args: ['HEAD'] });
        });

        it.each([
            ['a second value', ['HEAD', '--input', 'a', 'b'], /too many arguments/],
            ['a missing value', ['HEAD', '--input', 'a', '--input'], /argument missing/],
            ['an empty value', ['HEAD', '--input', 'a', '--input', ''], /requires a value/],
            ['an empty inline value', ['HEAD', '--input', 'a', '--input='], /requires a value/],
            ['another option as the value', ['HEAD', '--input', 'a', '--input', '--force'], /requires a value/],
            ['another repeated option', ['HEAD', '--force', '--force'], /cannot be repeated/],
        ])('rejects %s', (_name, argv, message) => {
            expect(() => parseInputs(argv)).toThrow(CliUsageError);
            expect(() => parseInputs(argv)).toThrow(message);
        });
    });

    it('applies the same rules to subcommands', () => {
        const run = (argv: string[]): void => {
            const command = new Command();
            command.command('acquire').option('--name <text>').action(() => {});
            CliOptions.parse(command, argv);
        };

        expect(() => run(['acquire', '--name', 'a'])).not.toThrow();
        expect(() => run(['acquire', '--name', 'a', '--name', 'b'])).toThrow(/cannot be repeated/);
        expect(() => run(['acquire', 'extra'])).toThrow(CliUsageError);
    });
});
