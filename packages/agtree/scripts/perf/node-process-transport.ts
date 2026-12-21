/* eslint-disable max-classes-per-file -- The executor and A/B transport share one child contract. */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import type { PerformanceProcessTransport, WorkerProcessResult } from './process';
import type { WorkerConfiguration } from './worker';

/**
 * Bounded Node child execution options.
 */
export interface NodeProcessExecutionOptions {
    /**
     * Child working directory.
     */
    cwd: string;

    /**
     * Node arguments, including the worker entry and serialized configuration.
     */
    args: string[];

    /**
     * Maximum child lifetime in milliseconds.
     */
    timeoutMs: number;

    /**
     * Maximum buffered standard output bytes.
     */
    maxStdoutBytes: number;

    /**
     * Maximum buffered standard error bytes.
     */
    maxStderrBytes: number;

    /**
     * Independent process index included in failure messages.
     */
    processIndex?: number;
}

/**
 * Bounded output from a successful Node child.
 */
export interface NodeProcessExecutionResult {
    /**
     * Standard output text.
     */
    stdout: string;

    /**
     * Standard error text.
     */
    stderr: string;
}

/**
 * Executes Node children with shared timeout and stream limits.
 */
export class NodeProcessExecutor {
    /**
     * Default child timeout.
     */
    public static readonly timeoutMs = 120_000;

    /**
     * Default standard output limit.
     */
    public static readonly maxStdoutBytes = 16 * 1024 * 1024;

    /**
     * Default diagnostic limit.
     */
    public static readonly maxStderrBytes = 1024 * 1024;

    /**
     * Runs one Node child and buffers only bounded streams.
     *
     * @param options Child arguments and resource limits.
     *
     * @returns Bounded child streams.
     */
    public static async execute(options: NodeProcessExecutionOptions): Promise<NodeProcessExecutionResult> {
        const label = options.processIndex === undefined
            ? 'Node process'
            : `Node process ${options.processIndex}`;
        return new Promise((resolve, reject) => {
            const child = spawn(process.execPath, options.args, {
                cwd: options.cwd,
                env: { ...process.env, NODE_NO_WARNINGS: '1' },
                stdio: ['ignore', 'pipe', 'pipe'],
            });
            let stdout = '';
            let stderr = '';
            let stdoutBytes = 0;
            let stderrBytes = 0;
            let settled = false;
            let timer: NodeJS.Timeout;
            const stop = (error: Error): void => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    child.kill('SIGKILL');
                    reject(error);
                }
            };
            const withOutput = (message: string): Error => {
                const output = stderr.trim() || stdout.trim();
                return new Error(output ? `${message}: ${output}` : message);
            };
            timer = setTimeout(() => {
                stop(withOutput(`${label} timed out after ${options.timeoutMs} ms`));
            }, options.timeoutMs);
            child.stdout.setEncoding('utf8');
            child.stderr.setEncoding('utf8');
            child.stdout.on('data', (chunk: string) => {
                stdout += chunk;
                stdoutBytes += Buffer.byteLength(chunk);
                if (stdoutBytes > options.maxStdoutBytes) {
                    stop(new Error(`${label} stdout limit exceeded: ${options.maxStdoutBytes} bytes`));
                }
            });
            child.stderr.on('data', (chunk: string) => {
                stderr += chunk;
                stderrBytes += Buffer.byteLength(chunk);
                if (stderrBytes > options.maxStderrBytes) {
                    stop(new Error(`${label} stderr limit exceeded: ${options.maxStderrBytes} bytes`));
                }
            });
            child.on('error', (error) => stop(error));
            child.on('close', (code, signal) => {
                if (settled) {
                    return;
                }
                settled = true;
                clearTimeout(timer);
                if (code !== 0 || signal !== null) {
                    const reason = signal === null ? `exited ${code}` : `terminated by signal ${signal}`;
                    reject(withOutput(`${label} ${reason}`));
                    return;
                }
                resolve({ stdout, stderr });
            });
        });
    }
}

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
        const { stdout } = await NodeProcessExecutor.execute({
            cwd: this.configuration.packageRoot,
            args,
            timeoutMs: NodeProcessExecutor.timeoutMs,
            maxStdoutBytes: NodeProcessExecutor.maxStdoutBytes,
            maxStderrBytes: NodeProcessExecutor.maxStderrBytes,
            processIndex,
        });
        try {
            return JSON.parse(stdout) as WorkerProcessResult;
        } catch (error) {
            throw new Error(`Invalid benchmark worker output for process ${processIndex}: ${stdout.trim()}`, {
                cause: error,
            });
        }
    }
}
