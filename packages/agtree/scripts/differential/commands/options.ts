import { UboSuite } from '../../shared/providers';
import { OperationStatus } from '../../shared/status';
import { DifferentialCliError } from '../cli-status';

import { OfflineSuite } from './corpus';

export { OfflineSuite as CommandSuite } from './corpus';

const ALL_SUITES = 'all';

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
        const parsed = DifferentialCommandOptions.parse(
            argv,
            ['suite', 'references', 'adapters', 'limit', 'minimize', 'no-minimize'],
            ['minimize', 'no-minimize'],
        );
        return {
            suites: DifferentialCommandOptions.suites(parsed, [
                OfflineSuite.Fixtures,
                OfflineSuite.Mutants,
                OfflineSuite.Padding,
                OfflineSuite.Conversion,
            ]),
            references: DifferentialCommandOptions.list(
                parsed,
                'references',
                Object.values(OfflineReferenceName),
                [OfflineReferenceName.V5, OfflineReferenceName.V4],
            ),
            adapters: DifferentialCommandOptions.adapters(parsed),
            limit: DifferentialCommandOptions.limit(parsed),
            minimize: DifferentialCommandOptions.minimize(parsed, true),
        };
    }

    /**
     * Parses options for the uBO differential command.
     *
     * @param argv Command arguments without the program name.
     *
     * @returns Validated uBO command options.
     */
    public static ubo(argv: readonly string[]): UboCommandOptions {
        const parsed = DifferentialCommandOptions.parse(
            argv,
            ['latest', 'suite', 'adapters', 'limit', 'minimize', 'no-minimize'],
            ['latest', 'minimize', 'no-minimize'],
        );
        const suiteValues = Object.values(UboSuite);
        const suite = DifferentialCommandOptions.single(parsed, 'suite', suiteValues, UboSuite.Small);
        return {
            latest: parsed.has('latest'),
            suite,
            adapters: DifferentialCommandOptions.adapters(parsed),
            limit: DifferentialCommandOptions.limit(parsed),
            minimize: DifferentialCommandOptions.minimize(parsed, true),
        };
    }

    /**
     * Parses options for the CoreLibs differential command.
     *
     * @param argv Command arguments without the program name.
     *
     * @returns Validated CoreLibs command options.
     */
    public static corelibs(argv: readonly string[]): CoreLibsCommandOptions {
        const parsed = DifferentialCommandOptions.parse(
            argv,
            ['suite', 'adapters', 'limit', 'minimize', 'no-minimize'],
            ['minimize', 'no-minimize'],
        );
        return {
            suites: DifferentialCommandOptions.suites(parsed, [
                OfflineSuite.Fixtures,
                OfflineSuite.Mutants,
                OfflineSuite.Padding,
            ]),
            adapters: DifferentialCommandOptions.adapters(parsed),
            limit: DifferentialCommandOptions.limit(parsed),
            minimize: DifferentialCommandOptions.minimize(parsed, true),
        };
    }

    /**
     * Creates a failed command error.
     *
     * @param message Neutral error message.
     *
     * @returns Differential command error.
     */
    private static failure(message: string): DifferentialCliError {
        return new DifferentialCliError(OperationStatus.Failed, message);
    }

    /**
     * Parses flags with strict names and separate values.
     *
     * @param argv Raw command arguments.
     * @param allowed Declared option names without leading dashes.
     * @param booleans Declared boolean option names without leading dashes.
     *
     * @returns Option names mapped to zero or one raw values.
     */
    private static parse(
        argv: readonly string[],
        allowed: readonly string[],
        booleans: readonly string[],
    ): Map<string, string[]> {
        const parsed = new Map<string, string[]>();
        for (let index = 0; index < argv.length; index += 1) {
            const argument = argv[index];
            if (!argument.startsWith('--') || argument === '--') {
                throw DifferentialCommandOptions.failure(`Unexpected argument: ${argument}`);
            }
            if (argument.includes('=')) {
                throw DifferentialCommandOptions.failure(`Options do not accept inline values: ${argument}`);
            }
            const name = argument.slice(2);
            if (!allowed.includes(name)) {
                throw DifferentialCommandOptions.failure(`Unknown option: ${argument}`);
            }
            if (parsed.has(name)) {
                throw DifferentialCommandOptions.failure(`Duplicate option: ${argument}`);
            }
            if (booleans.includes(name)) {
                parsed.set(name, []);
                continue;
            }
            const value = argv[index + 1];
            if (value === undefined || value.startsWith('--')) {
                throw DifferentialCommandOptions.failure(`Option requires a value: ${argument}`);
            }
            if (value.length === 0 || value.length > 512 || /[\0\r\n]/.test(value)) {
                throw DifferentialCommandOptions.failure(`Invalid option value: ${argument}`);
            }
            parsed.set(name, [value]);
            index += 1;
        }
        return parsed;
    }

    /**
     * Parses one comma-separated enum list.
     *
     * @param parsed Parsed flags.
     * @param name Option name.
     * @param allowedValues Allowed enum values.
     * @param fallback Values used when the option is absent.
     *
     * @returns Selected unique values in declaration order.
     */
    private static list<T extends string>(
        parsed: Map<string, string[]>,
        name: string,
        allowedValues: readonly T[],
        fallback: readonly T[],
    ): T[] {
        const raw = parsed.get(name)?.[0];
        if (raw === undefined) {
            return [...fallback];
        }
        if (!/^[a-z0-9-]+(?:,[a-z0-9-]+)*$/.test(raw)) {
            throw DifferentialCommandOptions.failure(`Invalid ${name} value: ${raw}`);
        }
        const values = raw.split(',');
        if (values.some((value) => !allowedValues.includes(value as T))) {
            throw DifferentialCommandOptions.failure(`Unknown ${name} value: ${raw}`);
        }
        return [...new Set(values)] as T[];
    }

    /**
     * Parses one comma-separated enum value.
     *
     * @param parsed Parsed flags.
     * @param name Option name.
     * @param allowedValues Allowed values.
     * @param fallback Value used when the option is absent.
     *
     * @returns Selected value.
     */
    private static single<T extends string>(
        parsed: Map<string, string[]>,
        name: string,
        allowedValues: readonly T[],
        fallback: T,
    ): T {
        const selected = DifferentialCommandOptions.list(parsed, name, allowedValues, [fallback]);
        if (selected.length !== 1) {
            throw DifferentialCommandOptions.failure(`Option ${name} accepts one value`);
        }
        return selected[0];
    }

    /**
     * Parses corpus suite selection and expands the special all value.
     *
     * @param parsed Parsed flags.
     * @param known Concrete suite values.
     *
     * @returns Concrete suite list.
     */
    private static suites(
        parsed: Map<string, string[]>,
        known: readonly OfflineSuite[],
    ): OfflineSuite[] {
        const values = DifferentialCommandOptions.list(
            parsed,
            'suite',
            [ALL_SUITES, ...known],
            [ALL_SUITES],
        );
        if (values.includes(ALL_SUITES)) {
            if (values.length !== 1) {
                throw DifferentialCommandOptions.failure('Suite all cannot combine with other suites');
            }
            return [...known];
        }
        return values as OfflineSuite[];
    }

    /**
     * Parses candidate adapter selection.
     *
     * @param parsed Parsed flags.
     *
     * @returns Selected candidate adapters in declaration order.
     */
    private static adapters(parsed: Map<string, string[]>): CandidateAdapterName[] {
        return DifferentialCommandOptions.list(
            parsed,
            'adapters',
            Object.values(CandidateAdapterName),
            [CandidateAdapterName.Ast, CandidateAdapterName.Validator],
        );
    }

    /**
     * Parses the optional bounded line limit.
     *
     * @param parsed Parsed flags.
     *
     * @returns Positive integer limit or undefined.
     */
    private static limit(parsed: Map<string, string[]>): number | undefined {
        const raw = parsed.get('limit')?.[0];
        if (raw === undefined) {
            return undefined;
        }
        if (!/^[1-9]\d{0,5}$/.test(raw) || Number(raw) > 100_000) {
            throw DifferentialCommandOptions.failure('Option limit must be an integer from 1 to 100000');
        }
        return Number(raw);
    }

    /**
     * Parses enable and disable flags with a declared default.
     *
     * @param parsed Parsed flags.
     * @param fallback Value used when both flags are absent.
     *
     * @returns Whether minimization is enabled.
     */
    private static minimize(parsed: Map<string, string[]>, fallback: boolean): boolean {
        const enabled = parsed.has('minimize');
        const disabled = parsed.has('no-minimize');
        if (enabled && disabled) {
            throw DifferentialCommandOptions.failure('Options minimize and no-minimize are mutually exclusive');
        }
        if (enabled) {
            return true;
        }
        return disabled ? false : fallback;
    }
}
