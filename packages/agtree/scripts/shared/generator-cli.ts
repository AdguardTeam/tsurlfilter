import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { GeneratedCorpusCache, type GeneratedCorpusCacheResult, type GeneratedCorpusSource } from './generator-cache';
import {
    DEFAULT_GENERATOR_SEED,
    GENERATOR_SOURCE,
    GeneratorSuite,
    SeededGenerators,
} from './generators';
import { OperationStatus } from './status';

/**
 * Parsed explicit generator command options.
 */
interface GeneratorCliOptions {
    /**
     * Exact generation seed.
     */
    seed: string;

    /**
     * Small synthetic-only suite or full worst-case suite.
     */
    suite: GeneratorSuite;

    /**
     * Optional cache root override.
     */
    cacheRoot?: string;

    /**
     * Whether to verify existing bytes instead of generating them.
     */
    verify: boolean;
}

/**
 * Explicit offline generation and cache verification command.
 */
export class GeneratorCli {
    /**
     * Runs generation or verification without writing process output.
     *
     * @param argv Command arguments.
     * @param environment Process environment.
     *
     * @returns Generated or verified cache result.
     */
    public static async run(argv: string[], environment: NodeJS.ProcessEnv): Promise<GeneratedCorpusCacheResult> {
        const options = GeneratorCli.parseFlags(argv);
        const sources = GeneratorCli.sources(options.suite);
        const cacheOptions = {
            cacheRoot: path.resolve(options.cacheRoot ?? GeneratedCorpusCache.defaultCacheRoot(environment)),
            seed: options.seed,
            sources,
            catalog: SeededGenerators.catalog(options),
        };
        if (options.verify) {
            return GeneratedCorpusCache.verifyResult(cacheOptions);
        }
        return GeneratedCorpusCache.write({
            ...cacheOptions,
            documents: SeededGenerators.generate(options),
        });
    }

    /**
     * Runs the command and returns a process exit code.
     *
     * @param argv Command arguments.
     * @param environment Process environment.
     *
     * @returns Zero for success or one for failure.
     */
    public static async main(argv: string[], environment: NodeJS.ProcessEnv): Promise<number> {
        try {
            const result = await GeneratorCli.run(argv, environment);
            GeneratorCli.print({
                status: OperationStatus.Passed,
                state: result.state,
                cacheDirectory: result.cacheDirectory,
                manifestPath: result.manifestPath,
                seed: result.manifest.seed,
                sources: result.manifest.sources,
                files: result.manifest.files.length,
                lines: result.manifest.files.reduce((total, file) => total + file.lines, 0),
                bytes: result.manifest.files.reduce((total, file) => total + file.bytes, 0),
                offline: true,
            });
            return 0;
        } catch (error) {
            GeneratorCli.print({
                status: OperationStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
                offline: true,
            });
            return 1;
        }
    }

    /**
     * Returns suite-specific source identities for cache isolation.
     *
     * @param suite Selected generator suite.
     *
     * @returns Local source identity.
     */
    private static sources(suite: GeneratorSuite): GeneratedCorpusSource[] {
        return [{ id: `${GENERATOR_SOURCE}/${suite}`, revision: SeededGenerators.revision() }];
    }

    /**
     * Parses flags without starting generation or file access.
     *
     * @param flags Raw command arguments.
     *
     * @returns Validated command options.
     */
    private static parseFlags(flags: string[]): GeneratorCliOptions {
        const options: GeneratorCliOptions = {
            seed: DEFAULT_GENERATOR_SEED,
            suite: GeneratorSuite.Small,
            verify: false,
        };
        for (let index = 0; index < flags.length; index += 1) {
            const flag = flags[index];
            if (flag === '--verify') {
                options.verify = true;
                continue;
            }
            if (!['--seed', '--suite', '--cache-root'].includes(flag)) {
                throw new Error(`Unknown option: ${flag}`);
            }
            const value = flags[index + 1];
            if (!value || value.startsWith('--')) {
                throw new Error(`Option requires a value: ${flag}`);
            }
            if (flag === '--seed') {
                options.seed = value;
            } else if (flag === '--suite') {
                if (!Object.values(GeneratorSuite).includes(value as GeneratorSuite)) {
                    throw new Error(`Unknown generator suite: ${value}`);
                }
                options.suite = value as GeneratorSuite;
            } else {
                options.cacheRoot = value;
            }
            index += 1;
        }
        return options;
    }

    /**
     * Prints one machine-readable result line.
     *
     * @param result Result data.
     */
    private static print(result: object): void {
        process.stdout.write(`${JSON.stringify(result)}\n`);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await GeneratorCli.main(process.argv.slice(2), process.env);
}
