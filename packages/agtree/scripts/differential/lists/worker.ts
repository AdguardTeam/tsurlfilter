/* eslint-disable no-await-in-loop -- One batch at a time keeps the memory use low. */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OperationStatus } from '../../shared/status';
import { AdapterAspect } from '../adapter';
import { DifferentialCliError } from '../cli-status';
import { DifferenceClusterer } from '../cluster';
import { KnownDifferenceRegistry } from '../known-differences';

import { type ListComparison, ListComparisons } from './comparison';
import { ListTallies } from './tally';
import {
    type ListCompareJob,
    type ListCompareResult,
    type ListEntry,
    type ListJob,
    ListJobKind,
    type ListJobOutput,
    type ListJobResult,
    type ListMinimizeJob,
    type ListMinimizeResult,
    ListReference,
    type ListTally,
} from './types';

/**
 * Work of one child process of the list differential.
 */
export class ListWorker {
    /**
     * Runs one job.
     *
     * @param job Comparison or minimization job.
     * @param open Function that starts the reference. Tests replace it.
     *
     * @returns Job result.
     */
    public static async run(
        job: ListJob,
        open: (job: ListJob) => Promise<ListComparison> = ListComparisons.open,
    ): Promise<ListJobResult> {
        const comparison = await open(job);
        try {
            return job.kind === ListJobKind.Compare
                ? await ListWorker.compare(job, comparison)
                : await ListWorker.minimize(job, comparison);
        } finally {
            await comparison.close?.();
        }
    }

    /**
     * Reads a job file, runs the job, and writes the output file.
     *
     * @param jobPath Job file.
     * @param outputPath Output file. The parent process treats a missing file as a failed job.
     */
    public static async main(jobPath: string, outputPath: string): Promise<void> {
        const job = JSON.parse(readFileSync(jobPath, 'utf8')) as ListJob;
        let outcome: Pick<ListJobOutput, 'result' | 'failure'>;
        try {
            outcome = { result: await ListWorker.run(job) };
        } catch (error) {
            outcome = {
                failure: {
                    status: error instanceof DifferentialCliError ? error.status : OperationStatus.Failed,
                    message: ListWorker.publicMessage(job.reference, error),
                },
            };
        }
        const output: ListJobOutput = {
            ...outcome,
            peakRssBytes: process.resourceUsage().maxRSS * 1024,
        };
        writeFileSync(outputPath, JSON.stringify(output), { flag: 'wx' });
    }

    /**
     * Compares all entries of a shard.
     *
     * @param job Comparison job.
     * @param comparison Open comparison.
     *
     * @returns Tally, and the hash and the number of the entries that were read.
     */
    private static async compare(job: ListCompareJob, comparison: ListComparison): Promise<ListCompareResult> {
        const { shard, adapters } = job;
        const registry = KnownDifferenceRegistry.read(
            path.join(job.packageRoot, 'test', 'differential', 'known-differences', `${job.reference}.json`),
            job.packageRoot,
        );
        const body = readFileSync(shard.path, 'utf8');
        const entries = body.split('\n').filter((line) => line !== '').map((line) => JSON.parse(line) as ListEntry);
        const tallies: ListTally[] = [];
        for (let start = 0; start < entries.length; start += comparison.batchLines) {
            const batch = entries.slice(start, start + comparison.batchLines);
            const compared = await comparison.compare(batch.map((entry) => entry.text), shard.product);
            tallies.push(ListTallies.create({
                entries: batch, product: shard.product, ...compared,
            }, registry, adapters));
        }
        return {
            kind: ListJobKind.Compare,
            sha256: createHash('sha256').update(body).digest('hex'),
            lines: entries.length,
            tally: ListTallies.merge(tallies),
        };
    }

    /**
     * Minimizes one example of every target cluster.
     *
     * @param job Minimization job.
     * @param comparison Open comparison.
     *
     * @returns One minimized text or error per target.
     */
    private static async minimize(job: ListMinimizeJob, comparison: ListComparison): Promise<ListMinimizeResult> {
        const results: { input?: string; error?: string }[] = [];
        for (const { key, example } of job.targets) {
            try {
                const { observations } = await comparison.compare([example.input], example.product);
                const difference = observations
                    .filter((observation) => observation.adapter === example.adapter)
                    .map((observation) => DifferenceClusterer.analyze(observation))
                    .find((candidate) => candidate?.key === key);
                if (!difference) {
                    throw new DifferentialCliError(OperationStatus.Failed, 'The example does not show the difference');
                }
                results.push({
                    input: await comparison.minimize(
                        { ...difference, aspect: difference.aspect ?? AdapterAspect.Canonical },
                        example.product,
                    ),
                });
            } catch (error) {
                if (error instanceof DifferentialCliError && error.status === OperationStatus.InfraUnavailable) {
                    throw error;
                }
                results.push({ error: ListWorker.publicMessage(job.reference, error) });
            }
        }
        return { kind: ListJobKind.Minimize, results };
    }

    /**
     * Gets the public message of an error.
     *
     * A message from CoreLibs can contain private diagnostics. Only differential command errors are neutral.
     *
     * @param reference Compared reference.
     * @param error Error of the job.
     *
     * @returns Message for the report.
     */
    private static publicMessage(reference: ListReference, error: unknown): string {
        if (reference === ListReference.CoreLibs && !(error instanceof DifferentialCliError)) {
            return 'The CoreLibs job failed';
        }
        return error instanceof Error ? error.message : String(error);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await ListWorker.main(process.argv[2], process.argv[3]);
}
