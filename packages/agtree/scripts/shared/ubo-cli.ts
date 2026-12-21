import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CorpusAcquisition } from './acquisition';
import { LockFile } from './lock';
import { UboSuite } from './providers';
import { OperationStatus } from './status';
import { UboSandboxRunner } from './ubo-sandbox';

const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_LOCK_PATH = path.join(PACKAGE_ROOT, 'test', 'differential', 'ubo-differential.lock.json');

/**
 * Explicit cached uBO provider command line interface.
 */
class UboCli {
    /**
     * Runs the cached provider or its restriction probe.
     *
     * @param argv Command arguments after the operation.
     * @param environment Process environment.
     *
     * @returns Zero for passed, one for failed, or two for unavailable infrastructure.
     */
    public static async main(argv: string[], environment: NodeJS.ProcessEnv): Promise<number> {
        const [operation, ...flags] = argv;
        try {
            if (operation === 'probe') {
                if (flags.length > 0) {
                    throw new Error('The probe command accepts no options');
                }
                const result = await UboSandboxRunner.probe();
                process.stdout.write(`${JSON.stringify(result)}\n`);
                return UboCli.exitCode(result.status);
            }
            if (operation !== 'run') {
                throw new Error('Use the corpus:ubo or corpus:ubo:probe package command');
            }
            const options = UboCli.parseFlags(flags);
            const lockPath = path.resolve(options.lock ?? DEFAULT_LOCK_PATH);
            const cacheRoot = path.resolve(options['cache-root'] ?? CorpusAcquisition.defaultCacheRoot(environment));
            const lock = await LockFile.readUbo(lockPath);
            const suite = options.suite ?? UboSuite.Small;
            if (!Object.values(UboSuite).includes(suite as UboSuite)) {
                throw new Error(`Unknown uBO suite: ${suite}`);
            }
            const result = await UboSandboxRunner.run({ lock, cacheRoot, suite: suite as UboSuite });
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
     * Parses command flags without starting I/O.
     *
     * @param flags Raw command flags.
     *
     * @returns Parsed flag values.
     */
    private static parseFlags(flags: string[]): Record<string, string> {
        const options: Record<string, string> = {};
        for (let index = 0; index < flags.length; index += 1) {
            const flag = flags[index];
            if (!flag.startsWith('--')) {
                throw new Error(`Unexpected argument: ${flag}`);
            }
            const name = flag.slice(2);
            if (!['lock', 'cache-root', 'suite'].includes(name)) {
                throw new Error(`Unknown option: ${flag}`);
            }
            const value = flags[index + 1];
            if (!value || value.startsWith('--')) {
                throw new Error(`Option requires a value: ${flag}`);
            }
            options[name] = value;
            index += 1;
        }
        return options;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await UboCli.main(process.argv.slice(2), process.env);
}
