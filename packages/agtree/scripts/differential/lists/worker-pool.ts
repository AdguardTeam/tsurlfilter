/* eslint-disable no-await-in-loop -- Every lane of the pool runs one job at a time. */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OperationStatus } from '../../shared/status';
import { DifferentialCliError } from '../cli-status';
import { ReferenceRedaction } from '../redaction';

import type { ListJob, ListJobOutput, ListJobResult } from './types';

const WORKER_ENTRY = fileURLToPath(new URL('./worker.ts', import.meta.url));
const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * Longest time of one job.
 */
const JOB_TIMEOUT_MS = 20 * 60_000;

/**
 * Longest standard error text kept for a failed child process.
 */
const MAX_DIAGNOSTIC_LENGTH = 2000;

/**
 * Function that runs one job.
 */
export type ListJobExecutor = (job: ListJob, signal: AbortSignal) => Promise<ListJobOutput>;

/**
 * Limited pool of child processes. Each job has its own process, so its memory is returned when the job ends.
 */
export class ListWorkerPool {
    /**
     * Largest resident set size of a child process in bytes.
     */
    public peakRssBytes = 0;

    /**
     * Number of parallel jobs.
     */
    private readonly size: number;

    /**
     * Job executor.
     */
    private readonly execute: ListJobExecutor;

    /**
     * Controller that stops the child processes of the current run.
     */
    private controller = new AbortController();

    /**
     * Creates a pool.
     *
     * @param size Number of parallel jobs.
     * @param execute Job executor.
     */
    constructor(size: number, execute: ListJobExecutor) {
        this.size = size;
        this.execute = execute;
    }

    /**
     * Runs all jobs. The first failed job stops the others.
     *
     * @param jobs Jobs.
     * @param onDone Called after every completed job.
     *
     * @returns Exactly one result per job, in the order of the jobs.
     *
     * @throws DifferentialCliError when a job does not complete.
     */
    public async run(jobs: readonly ListJob[], onDone: () => void = () => {}): Promise<ListJobResult[]> {
        const results = new Array<ListJobResult | undefined>(jobs.length).fill(undefined);
        const controller = new AbortController();
        this.controller = controller;
        let firstError: Error | undefined;
        let next = 0;
        const lane = async (): Promise<void> => {
            while (next < jobs.length && !controller.signal.aborted) {
                const index = next;
                next += 1;
                const { result, failure, peakRssBytes } = await this.execute(jobs[index], controller.signal);
                this.peakRssBytes = Math.max(this.peakRssBytes, peakRssBytes);
                if (failure || result?.kind !== jobs[index].kind) {
                    throw new DifferentialCliError(
                        failure?.status ?? OperationStatus.Failed,
                        `${jobs[index].reference}: ${failure?.message ?? 'a child process returned no result'}`,
                    );
                }
                results[index] = result;
                onDone();
            }
        };
        const lanes = Array.from({ length: Math.min(this.size, jobs.length) }, () => lane().catch((error: unknown) => {
            // The abort makes the other lanes fail too, so only the first error names the cause.
            firstError ??= error instanceof Error ? error : new Error(String(error));
            controller.abort();
        }));
        await Promise.all(lanes);
        if (firstError) {
            throw firstError;
        }
        const completed = results.filter((result) => result !== undefined);
        if (completed.length !== jobs.length) {
            throw new DifferentialCliError(OperationStatus.Failed, 'Some jobs of the list differential did not run');
        }
        return completed;
    }

    /**
     * Stops the running child processes.
     */
    public stop(): void {
        this.controller.abort();
    }

    /**
     * Creates an executor that starts one Node.js process with the default heap for every job.
     *
     * @param directory Existing private directory for the job files.
     *
     * @returns Job executor.
     */
    public static processExecutor(directory: string): ListJobExecutor {
        let nextId = 0;
        return (job, signal) => {
            const jobPath = path.join(directory, `job-${nextId}.json`);
            const outputPath = path.join(directory, `output-${nextId}.json`);
            nextId += 1;
            writeFileSync(jobPath, JSON.stringify(job), { flag: 'wx' });
            return new Promise((resolve) => {
                const child = spawn(process.execPath, ['--import', 'tsx', WORKER_ENTRY, jobPath, outputPath], {
                    cwd: PACKAGE_ROOT,
                    stdio: ['ignore', 'ignore', 'pipe'],
                    timeout: JOB_TIMEOUT_MS,
                    killSignal: 'SIGKILL',
                    signal,
                });
                let diagnostic = '';
                child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
                    diagnostic = `${diagnostic}${chunk}`.slice(-MAX_DIAGNOSTIC_LENGTH);
                });
                const fail = (message: string): void => resolve({
                    failure: { status: OperationStatus.Failed, message },
                    peakRssBytes: 0,
                });
                child.on('error', (error) => fail(`a child process failed: ${error.message}`));
                child.on('close', (code, killed) => {
                    if (code === 0 && existsSync(outputPath)) {
                        resolve(JSON.parse(readFileSync(outputPath, 'utf8')) as ListJobOutput);
                        return;
                    }
                    const detail = ReferenceRedaction.isSensitive(job.reference) ? '' : `: ${diagnostic.trim()}`;
                    fail(`a child process ended with ${killed ?? `code ${code}`}${detail}`);
                });
            });
        };
    }
}
