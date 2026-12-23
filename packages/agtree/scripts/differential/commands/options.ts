import { Command, InvalidArgumentError } from 'commander';

import { CliOptions } from '../../shared/cli-options';
import { CliUsageError } from '../../shared/cli-usage-error';
import { UboSuite } from '../../shared/providers';
import { OperationStatus } from '../../shared/status';
import { DifferentialCliError } from '../cli-status';
import { ListReference } from '../lists/types';

import { OfflineSuite } from './corpus';

export { OfflineSuite as CommandSuite } from './corpus';

const ALL_SUITES = 'all';

const MAXIMUM_LIMIT = 100_000;

const MAXIMUM_JOBS = 64;

/**
 * Enabled candidate adapter names accepted by command lines.
 */
export enum CandidateAdapterName {
    Ast = 'ast',
    Validator = 'validator',
}

/**
 * Previous-AGTree reference names accepted by command lines.
 */
export enum OfflineReferenceName {
    V5 = 'agtree-v5',
    V4 = 'agtree-v4',
}

/**
 * Parsed offline previous-AGTree command options.
 */
export interface OfflineCommandOptions {
    /**
     * Selected corpus suites.
     */
    readonly suites: OfflineSuite[];

    /**
     * Selected released references.
     */
    readonly references: OfflineReferenceName[];

    /**
     * Selected candidate adapters.
     */
    readonly adapters: CandidateAdapterName[];

    /**
     * Optional total line limit for smoke runs.
     */
    readonly limit?: number;

    /**
     * Whether the first unexplained example of each cluster is minimized.
     */
    readonly minimize: boolean;
}

/**
 * Parsed uBO command options.
 */
export interface UboCommandOptions {
    /**
     * Whether to resolve and run a candidate HEAD without updating the pinned lock.
     */
    readonly latest: boolean;

    /**
     * Selected uBO corpus suite.
     */
    readonly suite: UboSuite;

    /**
     * Selected candidate adapters.
     */
    readonly adapters: CandidateAdapterName[];

    /**
     * Optional total active-line limit for smoke runs.
     */
    readonly limit?: number;

    /**
     * Whether the first unexplained cluster example is minimized.
     */
    readonly minimize: boolean;
}

/**
 * Parsed CoreLibs command options.
 */
export interface CoreLibsCommandOptions {
    /**
     * Selected offline corpus suites.
     */
    readonly suites: OfflineSuite[];

    /**
     * Whether the uBlock Origin list is compared too.
     */
    readonly uboList: boolean;

    /**
     * Selected candidate adapters.
     */
    readonly adapters: CandidateAdapterName[];

    /**
     * Optional total line limit for smoke runs.
     */
    readonly limit?: number;

    /**
     * Whether the first unexplained example of each cluster is minimized.
     */
    readonly minimize: boolean;
}

/**
 * Parsed options of the list differential command.
 */
export interface ListsCommandOptions {
    /**
     * Selected references.
     */
    readonly references: ListReference[];

    /**
     * Parts of the names of the selected lists.
     */
    readonly lists?: string[];

    /**
     * Selected candidate adapters.
     */
    readonly adapters: CandidateAdapterName[];

    /**
     * Optional limit of the unique lines for smoke runs.
     */
    readonly limit?: number;

    /**
     * Number of parallel child processes.
     */
    readonly jobs?: number;

    /**
     * Whether the unexplained clusters are minimized.
     */
    readonly minimize: boolean;
}

/**
 * Options that every differential command accepts.
 */
interface SharedCommandOptions {
    /**
     * Selected candidate adapters.
     */
    readonly adapters: CandidateAdapterName[];

    /**
     * Optional total line limit.
     */
    readonly limit?: number;

    /**
     * Whether the first unexplained example of each cluster is minimized.
     */
    readonly minimize: boolean;
}

/**
 * Strict command-line option parser that accepts only declared names and safe values.
 */
export class DifferentialCommandOptions {
    /**
     * Parses options for the offline previous-AGTree differential command.
     *
     * @param argv Command arguments without the program name.
     *
     * @returns Validated offline command options.
     */
    public static offline(argv: readonly string[]): OfflineCommandOptions {
        const suites = [
            OfflineSuite.Fixtures,
            OfflineSuite.Mutants,
            OfflineSuite.Padding,
            OfflineSuite.Conversion,
        ];
        const references = Object.values(OfflineReferenceName);
        const command = DifferentialCommandOptions.command()
            .option('--suite <names>', 'Corpus suites', DifferentialCommandOptions.suites(suites), suites)
            .option('--references <names>', 'Released references', DifferentialCommandOptions.list(references), [
                OfflineReferenceName.V5,
                OfflineReferenceName.V4,
            ]);
        const { suite, ...options } = DifferentialCommandOptions.parse<SharedCommandOptions & {
            suite: OfflineSuite[];
            references: OfflineReferenceName[];
        }>(command, argv);
        return { suites: suite, ...options };
    }

    /**
     * Parses options for the uBO differential command.
     *
     * @param argv Command arguments without the program name.
     *
     * @returns Validated uBO command options.
     */
    public static ubo(argv: readonly string[]): UboCommandOptions {
        const command = DifferentialCommandOptions.command()
            .option('--latest', 'Resolve and run a candidate HEAD', false)
            .option('--suite <name>', 'Corpus suite', DifferentialCommandOptions.uboSuite, UboSuite.Small);
        return DifferentialCommandOptions.parse<UboCommandOptions>(command, argv);
    }

    /**
     * Parses options for the CoreLibs differential command.
     *
     * @param argv Command arguments without the program name.
     *
     * @returns Validated CoreLibs command options.
     */
    public static corelibs(argv: readonly string[]): CoreLibsCommandOptions {
        const suites = [OfflineSuite.Fixtures, OfflineSuite.Mutants, OfflineSuite.Padding];
        const command = DifferentialCommandOptions.command()
            .option('--suite <names>', 'Corpus suites', DifferentialCommandOptions.suites(suites), suites)
            .option('--ubo-list', 'Also compare the uBlock Origin list', false);
        const { suite, ...options } = DifferentialCommandOptions.parse<SharedCommandOptions & {
            suite: OfflineSuite[];
            uboList: boolean;
        }>(command, argv);
        return { suites: suite, ...options };
    }

    /**
     * Parses options for the list differential command.
     *
     * @param argv Command arguments without the program name.
     *
     * @returns Validated list command options.
     */
    public static lists(argv: readonly string[]): ListsCommandOptions {
        const references = Object.values(ListReference);
        const command = DifferentialCommandOptions.command()
            .option('--references <names>', 'References', DifferentialCommandOptions.list(references), references)
            .option('--lists <parts>', 'Parts of the list names', DifferentialCommandOptions.nameParts)
            .option('--jobs <count>', 'Parallel processes', CliOptions.positiveInteger(MAXIMUM_JOBS));
        return DifferentialCommandOptions.parse<ListsCommandOptions>(command, argv);
    }

    /**
     * Creates a command definition with the options that every differential command accepts.
     *
     * @returns New command definition.
     */
    private static command(): Command {
        const adapters = Object.values(CandidateAdapterName);
        return new Command()
            .option('--adapters <names>', 'Candidate adapters', DifferentialCommandOptions.list(adapters), adapters)
            .option('--limit <count>', 'Total line limit', CliOptions.positiveInteger(MAXIMUM_LIMIT))
            .option('--minimize', 'Minimize the first unexplained example of each cluster', true)
            .option('--no-minimize', 'Keep the examples unchanged');
    }

    /**
     * Parses arguments and reports invalid ones as a failed command.
     *
     * @param command Command definition.
     * @param argv Command arguments without the program name.
     *
     * @returns Parsed option values.
     *
     * @throws DifferentialCliError when the arguments are not valid.
     */
    private static parse<T extends object>(command: Command, argv: readonly string[]): T {
        const inline = argv.find((argument) => argument.startsWith('--') && argument.includes('='));
        if (inline !== undefined) {
            throw new DifferentialCliError(
                OperationStatus.Failed,
                `Options do not accept inline values: ${inline}`,
            );
        }
        // Both flags set the same Commander attribute, so Commander would report a repeated option.
        if (argv.includes('--minimize') && argv.includes('--no-minimize')) {
            throw new DifferentialCliError(
                OperationStatus.Failed,
                'Options --minimize and --no-minimize are mutually exclusive',
            );
        }
        try {
            CliOptions.parse(command, argv);
        } catch (error) {
            if (error instanceof CliUsageError) {
                throw new DifferentialCliError(OperationStatus.Failed, error.message);
            }
            throw error;
        }
        return command.opts<T>();
    }

    /**
     * Creates a value parser for a comma-separated list of known names.
     *
     * @param allowed Accepted names.
     *
     * @returns Parser that returns the selected unique names in argument order.
     */
    private static list<T extends string>(allowed: readonly T[]): (value: string) => T[] {
        return (value) => {
            const names = value.split(',') as T[];
            if (names.some((name) => !allowed.includes(name))) {
                throw new InvalidArgumentError(`Allowed names are ${allowed.join(', ')}.`);
            }
            return [...new Set(names)];
        };
    }

    /**
     * Parses the parts of the list names.
     *
     * @param value Comma-separated parts.
     *
     * @returns Unique parts in argument order.
     *
     * @throws InvalidArgumentError when a part is empty.
     */
    private static nameParts(value: string): string[] {
        const parts = value.split(',');
        if (parts.includes('')) {
            throw new InvalidArgumentError('Name parts must not be empty.');
        }
        return [...new Set(parts)];
    }

    /**
     * Creates a value parser for corpus suites that also accepts the special name `all`.
     *
     * @param known Suites that the command supports.
     *
     * @returns Parser that returns the selected suites.
     */
    private static suites(known: readonly OfflineSuite[]): (value: string) => OfflineSuite[] {
        const parse = DifferentialCommandOptions.list([ALL_SUITES, ...known]);
        return (value) => {
            const names = parse(value);
            if (!names.includes(ALL_SUITES)) {
                return names as OfflineSuite[];
            }
            if (names.length !== 1) {
                throw new InvalidArgumentError('Suite all cannot combine with other suites.');
            }
            return [...known];
        };
    }

    /**
     * Parses one uBO corpus suite.
     *
     * @param value Raw option value.
     *
     * @returns Selected suite.
     */
    private static uboSuite(value: string): UboSuite {
        const names = DifferentialCommandOptions.list(Object.values(UboSuite))(value);
        if (names.length !== 1) {
            throw new InvalidArgumentError('Expected one suite.');
        }
        return names[0];
    }
}
