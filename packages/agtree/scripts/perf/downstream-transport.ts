import { fileURLToPath } from 'node:url';

import type { DownstreamProcessResult } from './downstream';
import {
    type DownstreamMemoryWorkerOutput,
    type DownstreamTimingWorkerOutput,
    type DownstreamWorkerConfiguration,
    DownstreamWorkerMode,
} from './downstream-worker';
import { type ImplementationRole } from './method';
import { NodeProcessExecutor } from './node-process-transport';

const WORKER_PATH = fileURLToPath(new URL('./downstream-worker.ts', import.meta.url));

/**
 * Child timeout. One timing process measures five stages of both engines over the complete list, which takes
 * several minutes.
 */
const DOWNSTREAM_TIMEOUT_MS = 15 * 60_000;

/**
 * Node child transport for downstream timing and fresh memory processes.
 */
export class NodeDownstreamProcessTransport {
    /**
     * Shared configuration without process or mode fields.
     */
    private readonly configuration: Omit<DownstreamWorkerConfiguration, 'processIndex' | 'mode' | 'memoryRole'>;

    /**
     * Creates a downstream process transport.
     *
     * @param configuration Shared worker configuration.
     */
    constructor(configuration: Omit<DownstreamWorkerConfiguration, 'processIndex' | 'mode' | 'memoryRole'>) {
        this.configuration = configuration;
    }

    /**
     * Parses the final worker mode record after optional trace-gc output.
     *
     * @param stdout Complete worker standard output.
     *
     * @returns Parsed worker output.
     */
    public static parseOutput(stdout: string): DownstreamTimingWorkerOutput | DownstreamMemoryWorkerOutput {
        const records = stdout.split(/\r?\n/).filter((line) => line.startsWith('{"mode":"'));
        const lastRecord = records[records.length - 1];
        if (!lastRecord) {
            throw new Error('Invalid downstream worker output: missing worker mode record');
        }
        try {
            return JSON.parse(lastRecord) as DownstreamTimingWorkerOutput | DownstreamMemoryWorkerOutput;
        } catch (error) {
            throw new Error('Invalid downstream worker output: malformed worker mode record', { cause: error });
        }
    }

    /**
     * Runs one timing process.
     *
     * @param processIndex Independent process index.
     *
     * @returns Timing and parser count output.
     */
    public async runTiming(processIndex: number): Promise<DownstreamProcessResult> {
        const output = await NodeDownstreamProcessTransport.execute({
            ...this.configuration,
            processIndex,
            mode: DownstreamWorkerMode.Timing,
        });
        if (output.mode !== DownstreamWorkerMode.Timing) {
            throw new Error('Downstream worker returned the wrong mode');
        }
        return output.result;
    }

    /**
     * Runs one dedicated memory process for one implementation.
     *
     * @param processIndex Independent process index.
     * @param memoryRole Base or head implementation.
     *
     * @returns Memory sample or unavailable note.
     */
    public async runMemory(
        processIndex: number,
        memoryRole: ImplementationRole,
    ): Promise<DownstreamMemoryWorkerOutput> {
        const output = await NodeDownstreamProcessTransport.execute({
            ...this.configuration,
            processIndex,
            mode: DownstreamWorkerMode.Memory,
            memoryRole,
        });
        if (output.mode !== DownstreamWorkerMode.Memory) {
            throw new Error('Downstream worker returned the wrong mode');
        }
        return output;
    }

    /**
     * Spawns and parses one worker process.
     *
     * @param configuration Complete worker configuration.
     *
     * @returns Parsed worker output.
     */
    private static async execute(
        configuration: DownstreamWorkerConfiguration,
    ): Promise<DownstreamTimingWorkerOutput | DownstreamMemoryWorkerOutput> {
        const memoryFlags = configuration.mode === DownstreamWorkerMode.Memory ? ['--expose-gc'] : [];
        const args = [...memoryFlags, '--import', 'tsx', WORKER_PATH, JSON.stringify(configuration)];
        const { stdout } = await NodeProcessExecutor.execute({
            cwd: configuration.packageRoot,
            args,
            timeoutMs: DOWNSTREAM_TIMEOUT_MS,
            maxStdoutBytes: NodeProcessExecutor.maxStdoutBytes,
            maxStderrBytes: NodeProcessExecutor.maxStderrBytes,
        });
        return NodeDownstreamProcessTransport.parseOutput(stdout);
    }
}
