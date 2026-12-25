import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Argument, Command, Option } from 'commander';

import { CorpusAcquisition } from './acquisition';
import { CliOptions } from './cli-options';
import { LockFile } from './lock';
import { UboSuite } from './providers/ubo-provider';
import { OperationStatus } from './status';
import { UboSandboxRunner } from './ubo-sandbox';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_LOCK_PATH = path.join(PACKAGE_ROOT, 'test', 'differential', 'ubo-differential.lock.json');

/**
 * Cached uBO provider operations.
 */
enum UboOperation {
    Run = 'run',
    Probe = 'probe',
}

/**
 * Parsed options of the run operation.
 */
interface UboRunOptions {
    /**
     * Source lock path override.
     */
    lock?: string;

    /**
     * Shared cache root override.
     */
    cacheRoot?: string;

    /**
     * Corpus suite. The default is the small suite.
     */
    suite?: UboSuite;
}

/**
 * Explicit cached uBO provider command line interface.
 */
class UboCli {
    /**
     * Runs the cached provider or its restriction probe.
     *
     * @param argv Operation and its options.
     * @param environment Process environment.
     *
     * @returns Zero for passed, one for failed, or two for unavailable infrastructure.
     */
    public static async main(argv: string[], environment: NodeJS.ProcessEnv): Promise<number> {
        try {
            const { operation, options } = UboCli.parseArgs(argv);
            if (operation === UboOperation.Probe) {
                const result = await UboSandboxRunner.probe();
                process.stdout.write(`${JSON.stringify(result)}\n`);
                return UboCli.exitCode(result.status);
            }
            const lockPath = path.resolve(options.lock ?? DEFAULT_LOCK_PATH);
            const cacheRoot = path.resolve(options.cacheRoot ?? CorpusAcquisition.defaultCacheRoot(environment));
            const lock = await LockFile.readUbo(lockPath);
            const suite = options.suite ?? UboSuite.Small;
            const result = await UboSandboxRunner.run({ lock, cacheRoot, suite });
            process.stdout.write(`${JSON.stringify({
                status: result.status,
                error: result.error,
                suite,
                header: result.header,
                footer: result.footer,
            })}\n`);
            return UboCli.exitCode(result.status);
        } catch (error) {
            process.stdout.write(`${JSON.stringify({
                status: OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }

    /**
     * Converts a public status to an exit code.
     *
     * @param status Public status.
     *
     * @returns Process exit code.
     */
    private static exitCode(status: OperationStatus): number {
        if (status === OperationStatus.Passed) {
            return 0;
        }
        return status === OperationStatus.InfraUnavailable ? 2 : 1;
    }

    /**
     * Parses the operation and its options without starting I/O.
     *
     * @param argv Operation and its options.
     *
     * @returns Selected operation and option values.
     *
     * @throws If the arguments are not valid for the operation.
     */
    private static parseArgs(argv: string[]): { operation: UboOperation; options: UboRunOptions } {
        const command = new Command()
            .addArgument(new Argument('<operation>', 'Provider operation').choices(Object.values(UboOperation)))
            .option('--lock <path>', 'Source lock path')
            .option('--cache-root <directory>', 'Shared cache root')
            .addOption(new Option('--suite <suite>', 'Corpus suite').choices(Object.values(UboSuite)));
        CliOptions.parse(command, argv);
        const operation = command.args[0] as UboOperation;
        const options = command.opts<UboRunOptions>();
        if (operation === UboOperation.Probe && Object.keys(options).length > 0) {
            throw new Error('The probe command accepts no options');
        }
        return { operation, options };
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await UboCli.main(process.argv.slice(2), process.env);
}
