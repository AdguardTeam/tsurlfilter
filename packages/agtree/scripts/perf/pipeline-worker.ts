import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PipelineRunner, type PipelineRunnerConfiguration } from './pipeline-runner';
import { PerformanceCommandStatus } from './status';

/**
 * Serializable independent pipeline worker configuration.
 */
export interface PipelineWorkerConfiguration extends PipelineRunnerConfiguration {
    /**
     * Zero-based independent process index.
     */
    processIndex: number;
}

/**
 * One fresh pipeline measurement process.
 */
export class PipelineWorker {
    /**
     * Runs one identically prepared worker and writes its result.
     *
     * @param argv Serialized worker configuration.
     *
     * @returns Process exit code.
     */
    public static async main(argv: string[]): Promise<number> {
        try {
            const configuration = JSON.parse(argv[0]) as PipelineWorkerConfiguration;
            const result = await PipelineRunner.run(configuration);
            process.stdout.write(`${JSON.stringify(result)}\n`);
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
    process.exitCode = await PipelineWorker.main(process.argv.slice(2));
}
