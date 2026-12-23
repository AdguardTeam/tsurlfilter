import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ConsumerRunner, type ConsumerRunnerConfiguration } from './consumer-runner';
import { PerformanceCommandStatus } from './status';

/**
 * One fresh consumer measurement process.
 */
export class ConsumerWorker {
    /**
     * Runs one configuration and writes its result to standard output.
     *
     * @param argv Serialized runner configuration.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const configuration = JSON.parse(argv[0]) as ConsumerRunnerConfiguration;
            process.stdout.write(`${JSON.stringify(await ConsumerRunner.run(configuration))}\n`);
            return 0;
        } catch (error) {
            process.stderr.write(`${JSON.stringify({
                status: PerformanceCommandStatus.Failed,
                error: error instanceof Error ? error.message : String(error),
            })}\n`);
            return 1;
        }
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await ConsumerWorker.main(process.argv.slice(2));
}
