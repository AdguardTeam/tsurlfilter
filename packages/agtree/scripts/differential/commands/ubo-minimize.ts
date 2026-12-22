import { OperationStatus } from '../../shared/status';
import { AdapterAspect } from '../adapter';
import type { CanonicalAdapter } from '../adapter';
import { type AnalyzedDifference, DifferenceClusterer } from '../cluster';
import { compare } from '../compare';
import { ReferenceKind } from '../explainers';
import { DifferenceMinimizer } from '../minimize';

import { UboCanonicalComparison } from './ubo-comparison';

/**
 * One reference evaluation record used for predicate checks.
 */
export interface UboMinimizeRecord {
    /**
     * Raw canonical payload.
     */
    readonly canonical?: unknown;
}

/**
 * Async reference evaluator supplied by the uBO sandbox session.
 */
export type UboMinimizeEvaluator = (lines: readonly string[]) => Promise<{
    /**
     * Evaluation status.
     */
    status: OperationStatus;

    /**
     * Neutral failure message.
     */
    error?: string;

    /**
     * Parsed records in input order.
     */
    records: readonly UboMinimizeRecord[];
}>;

/**
 * Minimization task for one unexplained cluster.
 */
export interface UboMinimizationTask {
    /**
     * Original reproducing input.
     */
    readonly input: string;

    /**
     * Candidate adapter used by the original comparison.
     */
    readonly adapter: CanonicalAdapter;

    /**
     * Candidate adapter name recorded in reports.
     */
    readonly adapterName: string;

    /**
     * Direction-aware target identity.
     */
    readonly field: string;

    /**
     * Rule family.
     */
    readonly family: string;

    /**
     * Direction-aware signature.
     */
    readonly signature: string;

    /**
     * Async reference-side evaluator.
     */
    readonly evaluate: UboMinimizeEvaluator;

    /**
     * Maximum distinct candidate evaluations.
     */
    readonly maxTests?: number;
}

/**
 * One verified minimization outcome.
 */
export interface UboMinimizationOutcome {
    /**
     * Shorter input that reproduces the cluster, or undefined when unavailable.
     */
    readonly input?: string;

    /**
     * Number of distinct predicate evaluations.
     */
    readonly tests: number;

    /**
     * Neutral reason when the input could not be minimized.
     */
    readonly reason?: string;
}

/**
 * Direction-aware batched minimizer for uBO reference comparisons.
 *
 * Reference parses run in one sandbox session and are evaluated in batches, so
 * each round performs one round trip instead of one process start per candidate.
 */
export class UboMinimizer {
    /**
     * Default maximum distinct candidate evaluations.
     */
    public static readonly defaultMaxTests = 4000;

    /**
     * Reason of an input that cannot become shorter. It is the only reason that is not a failure.
     */
    public static readonly notShorterReason = 'The minimized input is not shorter than the original input';

    /**
     * Minimizes one unexplained uBO cluster member.
     *
     * @param task Original input, adapter, target identity, and evaluator.
     *
     * @returns Short verified input, or an explicit unavailable reason.
     */
    public static async minimize(task: UboMinimizationTask): Promise<UboMinimizationOutcome> {
        const maxTests = task.maxTests ?? UboMinimizer.defaultMaxTests;
        const results = new Map<string, boolean>();
        let tests = 0;
        let aborted: string | undefined;
        try {
            const outcome = await DifferenceMinimizer.minimizeBatched(task.input, async (candidates) => {
                const allowed = aborted === undefined
                    ? Math.min(candidates.length, Math.max(0, maxTests - tests))
                    : 0;
                if (aborted === undefined && allowed < candidates.length) {
                    aborted = `Minimization stopped after ${maxTests} candidate evaluations`;
                }
                const values = candidates.map(() => false);
                if (allowed > 0) {
                    const selected = candidates.slice(0, allowed);
                    let evaluated;
                    try {
                        evaluated = await task.evaluate(selected);
                    } catch (error) {
                        throw UboMinimizer.abort(error instanceof Error ? error.message : String(error));
                    }
                    if (evaluated.status !== OperationStatus.Passed) {
                        throw UboMinimizer.abort(evaluated.error ?? 'Reference evaluation failed');
                    }
                    if (evaluated.records.length !== selected.length) {
                        throw UboMinimizer.abort('Reference evaluation returned incomplete records');
                    }
                    for (let index = 0; index < selected.length; index += 1) {
                        const reproduces = UboMinimizer.reproduces(
                            task,
                            selected[index],
                            evaluated.records[index],
                        );
                        values[index] = reproduces;
                        results.set(selected[index], reproduces);
                        tests += 1;
                    }
                }
                for (let index = allowed; index < candidates.length; index += 1) {
                    results.set(candidates[index], false);
                }
                return values;
            });
            if (outcome.input.length >= task.input.length) {
                return {
                    tests,
                    reason: UboMinimizer.notShorterReason,
                };
            }
            if (results.get(outcome.input) !== true) {
                return {
                    tests,
                    reason: 'The minimized input did not reproduce the target cluster',
                };
            }
            return {
                input: outcome.input,
                tests,
                ...(aborted === undefined ? {} : { reason: aborted }),
            };
        } catch (error) {
            if (UboMinimizer.isAbort(error)) {
                return { tests, reason: error.message };
            }
            return {
                tests,
                reason: error instanceof Error ? error.message : String(error),
            };
        }
    }

    /**
     * Creates a tagged error that stops the current minimization.
     *
     * @param message Neutral reason.
     *
     * @returns Tagged error.
     */
    private static abort(message: string): Error & { minimizationAbort: true } {
        return Object.assign(new Error(message), { minimizationAbort: true as const });
    }

    /**
     * Tests whether an error stops the current minimization.
     *
     * @param error Unknown error.
     *
     * @returns Whether the error is a minimization abort.
     */
    private static isAbort(error: unknown): error is Error & { minimizationAbort: true } {
        return error instanceof Error && (error as Error & { minimizationAbort?: boolean }).minimizationAbort === true;
    }

    /**
     * Tests one candidate with the candidate adapter and reference canonical payload.
     *
     * @param task Minimization task.
     * @param input Candidate input.
     * @param record Reference evaluation record.
     *
     * @returns Whether the directed difference is preserved.
     */
    private static reproduces(
        task: UboMinimizationTask,
        input: string,
        record: UboMinimizeRecord,
    ): boolean {
        try {
            const reference = UboCanonicalComparison.reference({
                file: '<minimize>',
                line: 1,
                lineEnd: 1,
                text: input,
                cond: [],
                hint: null,
                affinity: null,
                active: true,
                chainActive: true,
                accepted: true,
                exception: false,
                type: null,
                flavor: null,
                network: false,
                regex: false,
                error: null,
                unsupported: false,
                thrown: false,
                xpathUnvalidated: false,
                canonical: record.canonical,
            });
            if (reference === null) {
                return false;
            }
            const candidate = task.adapter.toCanonical([input])[0];
            const analyzed: AnalyzedDifference | null = DifferenceClusterer.analyze({
                input,
                reference: ReferenceKind.Ubo,
                adapter: task.adapterName,
                leftRecord: reference,
                rightRecord: candidate,
                comparison: compare(reference, candidate),
                provenance: { file: '<minimize>', line: 1, text: input },
                corpusRevision: '<minimize>',
                aspect: AdapterAspect.Canonical,
            });
            return analyzed !== null
                && analyzed.field === task.field
                && analyzed.family === task.family
                && analyzed.signature === task.signature;
        } catch {
            return false;
        }
    }
}
