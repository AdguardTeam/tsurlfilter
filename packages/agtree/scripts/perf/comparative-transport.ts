import { fileURLToPath } from 'node:url';

import type { ComparativeProcessResult } from './comparative';
import type { ComparativeWorkerConfiguration } from './comparative-worker';
import { NodeProcessExecutor } from './node-process-transport';

const WORKER_PATH = fileURLToPath(new URL('./comparative-worker.ts', import.meta.url));

/**
 * Sequential Node transport for JavaScript and native comparative workers.
 */
export class NodeComparativeProcessTransport {
    /**
     * Shared worker configuration.
     */
    private readonly configuration: Omit<ComparativeWorkerConfiguration, 'kind' | 'processIndex'>;

    /**
     * Creates a comparative process transport.
     *
     * @param configuration Shared worker configuration.
     */
    constructor(configuration: Omit<ComparativeWorkerConfiguration, 'kind' | 'processIndex'>) {
        this.configuration = configuration;
    }

    /**
     * Runs one JavaScript or native process.
     *
     * @param kind Runtime category.
     * @param processIndex Alternation index.
     *
     * @returns Parsed process result.
     */
    public async run(
        kind: 'javascript' | 'native',
        processIndex: number,
    ): Promise<ComparativeProcessResult> {
        const configuration: ComparativeWorkerConfiguration = {
            ...this.configuration,
            kind,
            processIndex,
        };
        const args = ['--import', 'tsx', WORKER_PATH, JSON.stringify(configuration)];
        const { stdout } = await NodeProcessExecutor.execute({
            cwd: configuration.packageRoot,
            args,
            timeoutMs: NodeProcessExecutor.timeoutMs,
            maxStdoutBytes: NodeProcessExecutor.maxStdoutBytes,
            maxStderrBytes: NodeProcessExecutor.maxStderrBytes,
        });
        try {
            return JSON.parse(stdout) as ComparativeProcessResult;
        } catch (error) {
            throw new Error(`Invalid comparative worker output: ${stdout.trim()}`, { cause: error });
        }
    }
}
