/* eslint-disable max-classes-per-file -- One small comparison per reference. */

import path from 'node:path';

import { CoreLibsRunner } from '../../shared/corelibs-runner';
import { LockFile } from '../../shared/lock';
import { OperationStatus } from '../../shared/status';
import { type UboSandboxEvaluator, UboSandboxSession } from '../../shared/ubo-sandbox';
import type { CanonicalAdapter, ValidatorProduct } from '../adapter';
import { DifferentialCliError } from '../cli-status';
import type { AnalyzedDifference, DifferenceObservation } from '../cluster';
import { CandidateAdapters } from '../commands/candidate-adapters';
import { CoreLibsComparison } from '../commands/corelibs-comparison';
import { CoreLibsScope } from '../commands/corelibs-scope';
import { type OfflineDocument, OfflineSuite } from '../commands/corpus';
import { type CandidateAdapterName, OfflineReferenceName } from '../commands/options';
import { ReleasedComparison } from '../commands/released-comparison';
import { UboCanonicalComparison } from '../commands/ubo-comparison';
import { UboMinimizer } from '../commands/ubo-minimize';

import { LISTS_REVISION } from './tally';
import { type ListJobContext, ListReference } from './types';

/**
 * Observations of some lines. The provenance line is the one-based position in the lines.
 */
export interface ListObservations {
    /**
     * Observations of the compared lines.
     */
    readonly observations: DifferenceObservation[];

    /**
     * Number of lines outside the scope of the reference, by syntax name.
     */
    readonly excluded: Readonly<Record<string, number>>;
}

/**
 * Comparison with one reference.
 */
export interface ListComparison {
    /**
     * Number of lines compared at once.
     */
    readonly batchLines: number;

    /**
     * Compares lines.
     *
     * @param lines Line texts.
     * @param product Product of the validator adapter.
     *
     * @returns Observations.
     */
    compare(lines: readonly string[], product: ValidatorProduct): Promise<ListObservations>;

    /**
     * Reduces the input of a difference.
     *
     * @param difference Analyzed difference.
     * @param product Product of the validator adapter.
     *
     * @returns Shortest text that shows the same difference.
     */
    minimize(difference: AnalyzedDifference, product: ValidatorProduct): Promise<string>;

    /**
     * Releases the resources of the reference, when it has any.
     */
    close?(): Promise<void>;
}

/**
 * Comparison with a released AGTree version.
 */
class ReleasedListComparison implements ListComparison {
    /**
     * Number of lines compared at once.
     */
    public readonly batchLines = 2000;

    /**
     * Released comparison.
     */
    private readonly comparison: ReleasedComparison;

    /**
     * Creates a comparison.
     *
     * @param reference Released reference.
     * @param adapters Selected candidate adapters.
     */
    constructor(reference: OfflineReferenceName, adapters: readonly CandidateAdapterName[]) {
        this.comparison = new ReleasedComparison(reference, adapters);
    }

    /** @inheritdoc */
    public async compare(lines: readonly string[], product: ValidatorProduct): Promise<ListObservations> {
        return {
            observations: this.comparison.observe({
                file: LISTS_REVISION, lines, revision: LISTS_REVISION, fixture: false, product,
            }),
            excluded: {},
        };
    }

    /** @inheritdoc */
    public async minimize(difference: AnalyzedDifference, product: ValidatorProduct): Promise<string> {
        return this.comparison.minimize(difference, product);
    }
}

/**
 * Comparison with the sandboxed uBO parser.
 */
class UboListComparison implements ListComparison {
    /**
     * Number of lines compared at once.
     */
    public readonly batchLines = 2000;

    /**
     * Open evaluator.
     */
    private readonly evaluator: UboSandboxEvaluator;

    /**
     * Candidate adapters by name.
     */
    private readonly adapters: ReadonlyMap<string, CanonicalAdapter>;

    /**
     * Creates a comparison.
     *
     * @param evaluator Open evaluator.
     * @param adapters Selected candidate adapters.
     */
    constructor(evaluator: UboSandboxEvaluator, adapters: readonly CandidateAdapterName[]) {
        this.evaluator = evaluator;
        this.adapters = CandidateAdapters.createAll(adapters);
    }

    /** @inheritdoc */
    public async compare(lines: readonly string[]): Promise<ListObservations> {
        const { status, error, records } = await this.evaluator.evaluate(lines);
        if (status !== OperationStatus.Passed) {
            throw new DifferentialCliError(status, error ?? 'The uBO evaluation did not complete');
        }
        if (records.length !== lines.length) {
            throw new DifferentialCliError(OperationStatus.Failed, 'The uBO evaluation returned incomplete records');
        }
        return {
            observations: UboCanonicalComparison.observations({
                side: LISTS_REVISION,
                records: records.map((record, index) => ({ ...record, file: LISTS_REVISION, line: index + 1 })),
                adapters: [...this.adapters.keys()] as CandidateAdapterName[],
                dialect: 'ubo',
            }),
            excluded: {},
        };
    }

    /** @inheritdoc */
    public async minimize(difference: AnalyzedDifference): Promise<string> {
        const outcome = await UboMinimizer.minimize({
            input: difference.input,
            adapter: this.adapters.get(difference.adapter)!,
            adapterName: difference.adapter,
            field: difference.field,
            family: difference.family,
            signature: difference.signature,
            evaluate: (lines) => this.evaluator.evaluate(lines),
        });
        // The minimizer reports an input that is already minimal as a reason without a text.
        return outcome.input ?? difference.input;
    }

    /** @inheritdoc */
    public close(): Promise<void> {
        return this.evaluator.close();
    }
}

/**
 * Comparison with the optional CoreLibs adapter.
 */
class CoreLibsListComparison implements ListComparison {
    /**
     * Number of lines compared at once. Every batch starts one adapter process.
     */
    public readonly batchLines = 25_000;

    /**
     * Process environment containing the adapter.
     */
    private readonly environment: NodeJS.ProcessEnv;

    /**
     * Selected candidate adapters.
     */
    private readonly adapters: readonly CandidateAdapterName[];

    /**
     * Minimizer of unexplained differences.
     */
    private readonly minimizer: (difference: AnalyzedDifference) => string;

    /**
     * Creates a comparison.
     *
     * @param environment Process environment containing the adapter.
     * @param adapters Selected candidate adapters.
     */
    constructor(environment: NodeJS.ProcessEnv, adapters: readonly CandidateAdapterName[]) {
        this.environment = environment;
        this.adapters = adapters;
        this.minimizer = CoreLibsComparison.minimizer({ environment, adapters });
    }

    /** @inheritdoc */
    public async compare(lines: readonly string[]): Promise<ListObservations> {
        const document: OfflineDocument = {
            name: LISTS_REVISION,
            file: LISTS_REVISION,
            revision: LISTS_REVISION,
            fixture: false,
            suite: OfflineSuite.Fixtures,
            text: '',
            lines,
            contentSha256: '',
            provenance: {
                source: LISTS_REVISION, generator: '', kind: '', seed: '', index: 0, origin: null, sourceSha256: '',
            },
        };
        const { entries, excludedLines } = CoreLibsScope.select([document]);
        const outcome = await CoreLibsComparison.referenceRecords(
            (options) => CoreLibsRunner.run(options),
            entries.map((entry) => entry.text),
            this.environment,
            this.batchLines,
        );
        if (!('records' in outcome)) {
            throw new DifferentialCliError(
                outcome.status,
                outcome.reason ?? 'The CoreLibs comparison did not complete',
            );
        }
        return {
            observations: CoreLibsComparison.observations({
                entries, records: outcome.records, adapters: this.adapters,
            }),
            excluded: excludedLines,
        };
    }

    /** @inheritdoc */
    public async minimize(difference: AnalyzedDifference): Promise<string> {
        return this.minimizer(difference);
    }
}

/**
 * Comparisons by reference name.
 */
export class ListComparisons {
    /**
     * Starts the comparison with one reference.
     *
     * @param context Reference, adapters, and paths.
     *
     * @returns Comparison that the caller closes.
     *
     * @throws DifferentialCliError when the reference is not available.
     */
    public static async open(context: ListJobContext): Promise<ListComparison> {
        switch (context.reference) {
            case ListReference.V5:
                return new ReleasedListComparison(OfflineReferenceName.V5, context.adapters);
            case ListReference.V4:
                return new ReleasedListComparison(OfflineReferenceName.V4, context.adapters);
            case ListReference.Ubo:
                return new UboListComparison(await ListComparisons.openUbo(context), context.adapters);
            case ListReference.CoreLibs:
                return new CoreLibsListComparison(process.env, context.adapters);
            default:
                throw new Error(`Unknown list reference: ${String(context.reference)}`);
        }
    }

    /**
     * Starts the pinned uBO parser in its sandbox.
     *
     * @param context Package and cache paths.
     *
     * @returns Open evaluator.
     *
     * @throws DifferentialCliError when the sandbox or the cached parser is not available.
     */
    public static async openUbo(
        context: Pick<ListJobContext, 'packageRoot' | 'cacheRoot'>,
    ): Promise<UboSandboxEvaluator> {
        const lock = await LockFile.readUbo(
            path.join(context.packageRoot, 'test', 'differential', 'ubo-differential.lock.json'),
        );
        const opened = await UboSandboxSession.open({
            lock,
            cacheRoot: context.cacheRoot,
            timeoutMs: 120_000,
            maxOutputBytes: 2 ** 32,
        });
        if (opened.status !== OperationStatus.Passed || !opened.evaluator) {
            throw new DifferentialCliError(opened.status, opened.error ?? 'The uBO sandbox did not start');
        }
        return opened.evaluator;
    }
}
