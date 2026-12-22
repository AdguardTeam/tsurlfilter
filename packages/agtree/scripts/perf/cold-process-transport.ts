import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import type { ColdProcessTransport, ColdSampleResult, ColdWorkload } from './cold';
import type { ColdWorkerConfiguration } from './cold-worker';

const WORKER_PATH = fileURLToPath(new URL('./cold-worker.ts', import.meta.url));

/**
 * Spawns one new Node process for every cold sample.
 */
export class NodeColdProcessTransport implements ColdProcessTransport {
    /**
     * Configuration without sample and workload identity.
     */
    private readonly configuration: Omit<ColdWorkerConfiguration, 'sampleIndex' | 'workload'>;

    /**
     * Creates a cold process transport.
     *
     * @param configuration Built artifact and package root.
     */
    constructor(configuration: Omit<ColdWorkerConfiguration, 'sampleIndex' | 'workload'>) {
        this.configuration = configuration;
    }

    /**
     * Runs one workload in a newly spawned process.
     *
     * @param sampleIndex Zero-based sample index.
     * @param workload Cold workload.
     *
     * @returns Cold process result.
     */
    public async run(sampleIndex: number, workload: ColdWorkload): Promise<ColdSampleResult> {
        const configuration: ColdWorkerConfiguration = {
            ...this.configuration,
            sampleIndex,
            workload,
        };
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
                    reject(new Error(`Cold worker exited ${code}: ${stderr.trim() || stdout.trim()}`));
                    return;
                }
                try {
                    resolve(JSON.parse(stdout) as ColdSampleResult);
                } catch (error) {
                    reject(new Error(`Invalid cold worker output: ${stdout.trim()}`, { cause: error }));
                }
            });
        });
    }
}
