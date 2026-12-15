import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import type { PerformanceProcessTransport, WorkerProcessResult } from './process';
import type { WorkerConfiguration } from './worker';

const WORKER_PATH = fileURLToPath(new URL('./worker.ts', import.meta.url));

/**
 * Sequential Node child-process transport.
 */
export class NodePerformanceProcessTransport implements PerformanceProcessTransport {
    /**
     * Configuration without the process index.
     */
    private readonly configuration: Omit<WorkerConfiguration, 'processIndex'>;

    /**
     * Creates a child transport for one A/B command.
     *
     * @param configuration Worker configuration without a process index.
     */
    constructor(configuration: Omit<WorkerConfiguration, 'processIndex'>) {
        this.configuration = configuration;
    }

    /**
     * Runs one child and parses its machine-readable result.
     *
     * @param processIndex Independent process index.
     *
     * @returns Worker result cells.
     */
    public async run(processIndex: number): Promise<WorkerProcessResult> {
        const configuration: WorkerConfiguration = { ...this.configuration, processIndex };
        const args = ['--import', 'tsx', WORKER_PATH, JSON.stringify(configuration)];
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
                    reject(new Error(`Benchmark worker exited ${code}: ${stderr.trim() || stdout.trim()}`));
                    return;
                }
                try {
                    resolve(JSON.parse(stdout) as WorkerProcessResult);
                } catch (error) {
                    reject(new Error(`Invalid benchmark worker output: ${stdout.trim()}`, { cause: error }));
                }
            });
        });
    }
}
