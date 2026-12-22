import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CorpusAcquisition } from '../../shared/acquisition';
import { AcquisitionError } from '../../shared/acquisition-error';
import { CoreLibsRunner } from '../../shared/corelibs-runner';
import { LockFile } from '../../shared/lock';
import { type NodeReportMetadataDependencies, ReportMetadata } from '../../shared/report-metadata';
import { OperationStatus } from '../../shared/status';
import type { UboSandboxEvaluator } from '../../shared/ubo-sandbox';
import { DifferentialCliError } from '../cli-status';
import { BuiltPackage } from '../commands/built-package';
import { CandidateAdapterName } from '../commands/options';
import { KnownDifferenceRegistry } from '../known-differences';
import { DifferentialReport, type DifferentialReportPaths } from '../report';

import { ListComparisons } from './comparison';
import { FilterListCorpus, type ListCorpora } from './corpus';
import { ListReport, type ListReportData } from './report';
import { ListTallies } from './tally';
import {
    type ListCluster,
    type ListJobContext,
    ListJobKind,
    type ListMinimizeJob,
    ListReference,
    type ListTally,
} from './types';
import type { ListCorpus } from './unique-lines';
import { type ListJobExecutor, ListWorkerPool } from './worker-pool';

const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const LISTS_LOCK = path.join('test', 'differential', 'filter-lists.lock.json');

/**
 * Lines in one shard. A child process with this many lines stays far below the default heap of Node.js.
 */
const SHARD_LINES = 25_000;

/**
 * Clusters minimized by one child process.
 */
const MINIMIZE_TARGETS = 25;

/**
 * Largest default number of parallel child processes.
 */
const MAX_DEFAULT_JOBS = 8;

/**
 * Options of the list differential.
 */
export interface ListDifferentialOptions {
    /**
     * Selected references. All references are selected by default.
     */
    readonly references?: readonly ListReference[];

    /**
     * Selected candidate adapters.
     */
    readonly adapters?: readonly CandidateAdapterName[];

    /**
     * Parts of the names of the selected lists.
     */
    readonly lists?: readonly string[];

    /**
     * Maximum number of unique lines per reference.
     */
    readonly limit?: number;

    /**
     * Number of parallel child processes.
     */
    readonly jobs?: number;

    /**
     * Whether the unexplained clusters are minimized.
     */
    readonly minimize?: boolean;

    /**
     * AGTree package root.
     */
    readonly packageRoot?: string;

    /**
     * Shared corpus cache root.
     */
    readonly cacheRoot?: string;

    /**
     * Exact command arguments recorded in the reports.
     */
    readonly commandLine?: readonly string[];

    /**
     * Process environment with the optional CoreLibs adapter.
     */
    readonly environment?: NodeJS.ProcessEnv;

    /**
     * Progress writer.
     */
    readonly progress?: (text: string) => unknown;

    /**
     * Maximum number of lines in one shard.
     */
    readonly shardLines?: number;

    /**
     * Job executor that replaces the child processes in tests.
     */
    readonly execute?: ListJobExecutor;

    /**
     * Function that starts the uBO evaluator for the preparser.
     */
    readonly openUbo?: () => Promise<Pick<UboSandboxEvaluator, 'keptRanges' | 'close'>>;

    /**
     * Metadata sources for deterministic runs.
     */
    readonly metadata?: NodeReportMetadataDependencies;
}

/**
 * Result of one reference.
 */
export interface ListReferenceResult {
    /**
     * Reference name.
     */
    readonly reference: ListReference;

    /**
     * Result status. `skipped` references have no report.
     */
    readonly status: OperationStatus;

    /**
     * Result in one sentence, or the reason of a skipped reference.
     */
    readonly message: string;

    /**
     * Report data.
     */
    readonly report?: ListReportData;

    /**
     * Written report files.
     */
    readonly paths?: DifferentialReportPaths;
}

/**
 * Result of a list differential run.
 */
export interface ListDifferentialResult {
    /**
     * Combined status. It is `passed` only when at least one reference was compared, and every difference of every
     * compared reference is explained.
     */
    readonly status: OperationStatus;

    /**
     * Results by reference.
     */
    readonly references: readonly ListReferenceResult[];

    /**
     * Resources used by the run.
     */
    readonly resources: {
        readonly seconds: number;
        readonly jobs: number;
        readonly shards: number;
        readonly parentPeakRssMb: number;
        readonly childPeakRssMb: number;
    };
}

/**
 * Comparison of AGTree with its references over complete public filter lists.
 */
export class ListDifferential {
    /**
     * Compares the unique lines of the pinned lists.
     *
     * @param options Selection, resources, and injected dependencies.
     *
     * @returns One result per selected reference.
     *
     * @throws DifferentialCliError when the run is not complete. An incomplete run never has a report.
     */
    public static async run(options: ListDifferentialOptions = {}): Promise<ListDifferentialResult> {
        const started = Date.now();
        const packageRoot = realpathSync(options.packageRoot ?? PACKAGE_ROOT);
        const { distPath, failure } = BuiltPackage.entryPoint(packageRoot);
        if (failure) {
            throw new DifferentialCliError(failure.status, failure.reason);
        }
        const selected = options.references ?? Object.values(ListReference);
        const isCoreLibsMissing = CoreLibsRunner.adapterExecutable(options.environment ?? process.env) === undefined;
        const references = selected.filter((reference) => reference !== ListReference.CoreLibs || !isCoreLibsMissing);
        const size = options.jobs ?? Math.min(MAX_DEFAULT_JOBS, availableParallelism());
        const directory = mkdtempSync(path.join(realpathSync(tmpdir()), 'agtree-lists-'));
        const pool = new ListWorkerPool(size, options.execute ?? ListWorkerPool.processExecutor(directory));
        const removeDirectory = (): void => rmSync(directory, { recursive: true, force: true });
        const onSignal = (signal: NodeJS.Signals): void => {
            pool.stop();
            removeDirectory();
            // Without a listener, the repeated signal ends the process in the default way.
            process.off('SIGINT', onSignal);
            process.off('SIGTERM', onSignal);
            process.kill(process.pid, signal);
        };
        process.on('SIGINT', onSignal);
        process.on('SIGTERM', onSignal);
        try {
            const results = references.length === 0
                ? []
                : await ListDifferential.compare({
                    options, packageRoot, distPath, directory, references, pool,
                });
            return {
                status: ListDifferential.status(results),
                references: selected.map((reference) => (
                    results.find((result) => result.reference === reference) ?? {
                        reference,
                        status: OperationStatus.Skipped,
                        message: CoreLibsRunner.unavailableMessage,
                    }
                )),
                resources: {
                    seconds: Math.round((Date.now() - started) / 1000),
                    jobs: size,
                    shards: results.reduce((total, { shards }) => total + shards, 0),
                    parentPeakRssMb: Math.round(process.resourceUsage().maxRSS / 1024),
                    childPeakRssMb: Math.round(pool.peakRssBytes / 1024 ** 2),
                },
            };
        } finally {
            process.off('SIGINT', onSignal);
            process.off('SIGTERM', onSignal);
            removeDirectory();
        }
    }

    /**
     * Compares the corpora with the available references and writes the reports.
     *
     * @param input Run context.
     * @param input.options Command options.
     * @param input.packageRoot AGTree package root.
     * @param input.distPath Built entry point.
     * @param input.directory Private directory for shards and job files.
     * @param input.references Available references.
     * @param input.pool Worker pool.
     *
     * @returns One result per reference.
     */
    private static async compare(input: {
        options: ListDifferentialOptions;
        packageRoot: string;
        distPath: string;
        directory: string;
        references: readonly ListReference[];
        pool: ListWorkerPool;
    }): Promise<(ListReferenceResult & { shards: number })[]> {
        const {
            options, packageRoot, distPath, directory, references, pool,
        } = input;
        const progress = options.progress ?? (() => {});
        const cacheRoot = options.cacheRoot ?? CorpusAcquisition.defaultCacheRoot();
        const adapters = options.adapters ?? Object.values(CandidateAdapterName);
        const load = { before: loadavg(), after: loadavg() };
        const lock = await LockFile.readFilterLists(path.join(packageRoot, LISTS_LOCK));
        FilterListCorpus.checkNames(lock, options.lists ?? []);

        progress('Reading the pinned lists');
        const evaluator = references.includes(ListReference.Ubo)
            ? await (options.openUbo ?? (() => ListComparisons.openUbo({ packageRoot, cacheRoot })))()
            : undefined;
        let corpora: ListCorpora;
        try {
            corpora = await FilterListCorpus.build({
                lock,
                cacheRoot,
                directory,
                names: options.lists,
                limit: options.limit,
                shardLines: options.shardLines ?? SHARD_LINES,
                evaluator,
            });
        } catch (error) {
            throw error instanceof AcquisitionError
                ? new DifferentialCliError(error.status, `The pinned lists are not available: ${error.message}`)
                : error;
        } finally {
            await evaluator?.close();
        }

        const targets = references.map((reference) => ({
            context: {
                packageRoot, cacheRoot, reference, adapters,
            } satisfies ListJobContext,
            corpus: reference === ListReference.Ubo ? corpora.ubo! : corpora.all,
        }));
        for (const { context, corpus } of targets) {
            if (corpus.lines.selected === 0) {
                throw new DifferentialCliError(
                    OperationStatus.Failed,
                    `The selected lists have no lines for ${context.reference}`,
                );
            }
        }
        const jobs = targets.flatMap(({ context, corpus }) => corpus.shards.map((shard) => ({
            ...context, kind: ListJobKind.Compare as const, shard,
        })));
        let done = 0;
        const outputs = await pool.run(jobs, () => {
            done += 1;
            progress(`Compared ${done} of ${jobs.length} shards`);
        });
        const tallies = targets.map(({ context, corpus }) => {
            const parts = jobs.flatMap((job, index) => {
                const output = outputs[index];
                if (job.reference !== context.reference || output.kind !== ListJobKind.Compare) {
                    return [];
                }
                if (output.sha256 !== job.shard.sha256
                    || output.lines !== job.shard.lines
                    || ListTallies.lines(output.tally) !== job.shard.lines) {
                    throw new DifferentialCliError(
                        OperationStatus.Failed,
                        `A shard of ${context.reference} was not compared completely`,
                    );
                }
                return [output.tally];
            });
            return ListDifferential.complete(context.reference, corpus, parts);
        });

        const minimized = options.minimize === false
            ? tallies
            : await ListDifferential.minimize(targets.map(({ context }) => context), tallies, pool, progress);
        load.after = loadavg();
        return targets.map(({ context: { reference }, corpus }, index) => {
            const isPartial = options.lists !== undefined
                || options.limit !== undefined
                || adapters.length !== Object.values(CandidateAdapterName).length;
            const commits = Object.entries(lock.repositories).map(([name, { commit }]) => [name, commit]);
            const meta = ReportMetadata.collectNode({
                packageRoot,
                distPath,
                refs: { ...Object.fromEntries(commits), ...ListComparisons.releasedVersion(reference) },
                corpus: [...corpus.lists],
                method: {
                    reference,
                    adapters: [...adapters],
                    lists: options.lists ?? null,
                    limit: options.limit ?? null,
                    partial: isPartial,
                    minimize: options.minimize !== false,
                    shards: corpus.shards.length,
                },
                commandLine: [...(options.commandLine ?? ['pnpm', 'test:differential:lists'])],
                load,
            }, options.metadata);
            const report = ListReport.create({
                reference,
                partial: isPartial,
                meta,
                lines: corpus.lines,
                tally: minimized[index],
                defects: corpora.defects,
            });
            const registry = KnownDifferenceRegistry.read(
                path.join(packageRoot, 'test', 'differential', 'known-differences', `${reference}.json`),
                packageRoot,
            );
            return {
                reference,
                status: report.status,
                message: ListReport.statement(report),
                report,
                paths: DifferentialReport.write(
                    ListReport.render(report, registry),
                    { packageRoot, outputSlot: `lists-${reference}` },
                ),
                shards: corpus.shards.length,
            };
        });
    }

    /**
     * Combines the shards of a reference and checks that no line is missing.
     *
     * @param reference Reference name.
     * @param corpus Compared corpus.
     * @param parts Tally of every shard.
     *
     * @returns Combined tally.
     *
     * @throws DifferentialCliError when the totals do not add up.
     */
    private static complete(reference: ListReference, corpus: ListCorpus, parts: readonly ListTally[]): ListTally {
        const tally = ListTallies.merge(parts);
        if (parts.length !== corpus.shards.length || ListTallies.lines(tally) !== corpus.lines.selected) {
            throw new DifferentialCliError(
                OperationStatus.Failed,
                `${reference}: compared ${ListTallies.lines(tally)} of ${corpus.lines.selected} lines`,
            );
        }
        return tally;
    }

    /**
     * Minimizes the shortest example of every unexplained cluster.
     *
     * @param contexts Job contexts by reference.
     * @param tallies Combined tallies in the same order.
     * @param pool Worker pool.
     * @param progress Progress writer.
     *
     * @returns Tallies with minimized texts, or the reasons why a text is missing.
     */
    private static async minimize(
        contexts: readonly ListJobContext[],
        tallies: readonly ListTally[],
        pool: ListWorkerPool,
        progress: (text: string) => unknown,
    ): Promise<ListTally[]> {
        const jobs: ListMinimizeJob[] = contexts.flatMap((context, index) => {
            const clusters = tallies[index].clusters.filter((cluster) => cluster.entry === null);
            const parts: ListMinimizeJob[] = [];
            for (let start = 0; start < clusters.length; start += MINIMIZE_TARGETS) {
                parts.push({
                    ...context,
                    kind: ListJobKind.Minimize,
                    targets: clusters.slice(start, start + MINIMIZE_TARGETS).map((cluster) => ({
                        key: cluster.key, example: cluster.examples[0],
                    })),
                });
            }
            return parts;
        });
        let done = 0;
        const outputs = await pool.run(jobs, () => {
            done += 1;
            progress(`Minimized ${done} of ${jobs.length} cluster groups`);
        });
        const texts = new Map<string, Pick<ListCluster, 'minimized' | 'minimizationError'>>();
        jobs.forEach((job, jobIndex) => {
            const output = outputs[jobIndex];
            job.targets.forEach((target, index) => {
                const result = output.kind === ListJobKind.Minimize ? output.results[index] : undefined;
                texts.set(`${job.reference}\0${target.key}`, result?.input === undefined
                    ? { minimizationError: result?.error ?? 'The minimization returned no result' }
                    : { minimized: result.input });
            });
        });
        return tallies.map((tally, index) => ({
            ...tally,
            clusters: tally.clusters.map((cluster) => (cluster.entry === null
                ? { ...cluster, ...texts.get(`${contexts[index].reference}\0${cluster.key}`) }
                : cluster)),
        }));
    }

    /**
     * Combines the statuses of the compared references.
     *
     * @param results Compared references.
     *
     * @returns Run status.
     */
    private static status(results: readonly ListReferenceResult[]): OperationStatus {
        if (results.length === 0) {
            return OperationStatus.Skipped;
        }
        return results.every((result) => result.status === OperationStatus.Passed)
            ? OperationStatus.Passed
            : OperationStatus.Failed;
    }
}
