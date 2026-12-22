import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { ALLOCATION_NODE_FLAGS } from './node-runtime';
import type { PipelineProcessTransport } from './pipeline-process';
import type { PipelineRunnerConfiguration, PipelineRunResult } from './pipeline-runner';
import type { PipelineWorkerConfiguration } from './pipeline-worker';

const WORKER_PATH = fileURLToPath(new URL('./pipeline-worker.ts', import.meta.url));

/**
 * Spawns independent Node workers with the required allocation heap flags.
 */
export class NodePipelineProcessTransport implements PipelineProcessTransport {
    /**
     * Identical configuration supplied to every worker.
     */
    private readonly configuration: PipelineRunnerConfiguration;

    /**
     * Creates a fresh-process pipeline transport.
     *
     * @param configuration Built artifact and measurement configuration.
     */
    constructor(configuration: PipelineRunnerConfiguration) {
        this.configuration = configuration;
    }

    /**
     * Runs one worker in a newly spawned process.
     *
     * @param processIndex Zero-based process index.
     *
     * @returns Worker cells and corpus metadata.
     */
    public async run(processIndex: number): Promise<PipelineRunResult> {
        const configuration: PipelineWorkerConfiguration = {
            ...this.configuration,
            processIndex,
        };
        const args = [
            ...ALLOCATION_NODE_FLAGS,
            '--import',
            'tsx',
            WORKER_PATH,
            JSON.stringify(configuration),
        ];
        return new Promise((resolve, reject) => {
            const child = spawn(process.execPath, args, {
                cwd: this.configuration.packageRoot,
                env: { ...process.env, NODE_NO_WARNINGS: '1' },
                stdio: ['ignore', 'pipe', 'pipe'],
            });
            let stdout = '';
            let stderr = '';
            child.stdout.setEncoding('utf8');
            child.stderr.setEncoding('utf8');
            child.stdout.on('data', (chunk: string) => {
                stdout += chunk;
            });
            child.stderr.on('data', (chunk: string) => {
                stderr += chunk;
            });
            child.on('error', reject);
            child.on('close', (code) => {
                if (code !== 0) {
                    const detail = stderr.trim() || stdout.trim();
                    reject(new Error(`Pipeline worker ${processIndex} exited ${code}: ${detail}`));
                    return;
                }
                try {
                    resolve(JSON.parse(stdout) as PipelineRunResult);
                } catch (error) {
                    reject(new Error(`Invalid pipeline worker output: ${stdout.trim()}`, { cause: error }));
                }
            });
        });
    }
}
