/* eslint-disable no-await-in-loop -- Only one reference process runs at a time. */

import { CoreLibsRunFailure, CoreLibsRunner, type CoreLibsRunResult } from '../../shared/corelibs-runner';
import { type CoreLibsCanonicalRecord, coreLibsCanonicalRecordSchema } from '../../shared/corelibs-schema';
import { OperationStatus } from '../../shared/status';
import {
    AdapterAspect,
    type AdapterOptions,
    type CanonicalAdapter,
    ValidatorProduct,
} from '../adapter';
import { VALIDATOR_PRODUCT_PLATFORMS } from '../adapters/agtree-ast-validator';
import { CANONICAL_FIELDS, type CanonicalRecord, CanonicalRecords } from '../canon';
import { DifferentialCliError } from '../cli-status';
import { type AnalyzedDifference, DifferenceClusterer, type DifferenceObservation } from '../cluster';
import { compare } from '../compare';
import { ReferenceKind } from '../explainers';
import { DifferenceMinimizer } from '../minimize';

import { CandidateAdapters } from './candidate-adapters';
import { CoreLibsScope, type CoreLibsScopeEntry } from './corelibs-scope';
import type { CandidateAdapterName } from './options';

/**
 * Adapter function that returns one record per rule.
 */
export type CoreLibsRulesRunner = (options: {
    rules: readonly string[];
    environment: NodeJS.ProcessEnv;
}) => Promise<CoreLibsRunResult>;

/**
 * Comparison of the workspace with the optional CoreLibs reference.
 *
 * Both sides get the same rule text from `CoreLibsScope.rule`, and both sides have their domain lists compared as sets.
 */
export class CoreLibsComparison {
    /**
     * Product of the validator candidate. CoreLibs is the engine of AdGuard products, so the modifiers are always
     * judged for an AdGuard product.
     */
    public static readonly product = ValidatorProduct.AdguardForWindows;

    /**
     * Options of the validator candidate.
     */
    private static readonly validatorOptions: AdapterOptions = {
        platforms: [VALIDATOR_PRODUCT_PLATFORMS[CoreLibsComparison.product]],
    };

    /**
     * Builds one observation per compared line and adapter.
     *
     * @param input Comparison inputs.
     * @param input.entries Compared lines.
     * @param input.records Adapter records in the order of the lines.
     * @param input.adapters Selected candidate adapters.
     *
     * @returns Difference observations.
     */
    public static observations(input: {
        entries: readonly CoreLibsScopeEntry[];
        records: readonly CoreLibsCanonicalRecord[];
        adapters: readonly CandidateAdapterName[];
    }): DifferenceObservation[] {
        const { entries, records, adapters } = input;
        const rules = entries.map((entry) => entry.text);
        const references = records.map(CoreLibsComparison.referenceRecord);
        return adapters.flatMap((adapterName) => {
            const candidates = CoreLibsComparison.candidateRecords(CandidateAdapters.create(adapterName), rules);
            return entries.map((entry, index) => ({
                input: entry.text,
                reference: ReferenceKind.CoreLibs,
                adapter: adapterName,
                leftRecord: references[index],
                rightRecord: candidates[index],
                rightOutput: candidates[index],
                comparison: compare(references[index], candidates[index]),
                provenance: {
                    file: entry.document.file,
                    line: entry.line,
                    text: entry.text,
                },
                corpusRevision: entry.document.revision,
                fixture: entry.document.fixture,
                aspect: AdapterAspect.Canonical,
            }));
        });
    }

    /**
     * Reads the reference records of all rules, one adapter process per batch.
     *
     * @param runner Adapter function.
     * @param rules Rules of the whole corpus.
     * @param environment Process environment containing the adapter.
     * @param batchSize Rules sent to one adapter process.
     *
     * @returns One record per rule, or the outcome of the first batch that did not complete.
     */
    public static async referenceRecords(
        runner: CoreLibsRulesRunner,
        rules: readonly string[],
        environment: NodeJS.ProcessEnv,
        batchSize: number,
    ): Promise<{ records: CoreLibsCanonicalRecord[] } | { status: OperationStatus; reason?: string }> {
        const records: CoreLibsCanonicalRecord[] = [];
        for (let start = 0; start < rules.length; start += batchSize) {
            const batch = rules.slice(start, start + batchSize);
            const result = await runner({ rules: batch, environment });
            if (result.status !== OperationStatus.Passed) {
                return {
                    status: result.failure === CoreLibsRunFailure.AdapterUnavailable
                        ? OperationStatus.InfraUnavailable
                        : result.status,
                    reason: result.message,
                };
            }
            if (result.records.length !== batch.length) {
                return {
                    status: OperationStatus.Failed,
                    reason: `Adapter line count mismatch: expected ${batch.length}, received ${result.records.length}`,
                };
            }
            try {
                for (const record of result.records) {
                    records.push(coreLibsCanonicalRecordSchema.parse(record));
                }
            } catch {
                return { status: OperationStatus.Failed, reason: 'Adapter returned an invalid canonical record' };
            }
        }
        return { records };
    }

    /**
     * Creates a per-adapter direction-aware minimizer for unexplained clusters.
     *
     * The predicate re-queries the external reference synchronously so the
     * minimized input must reproduce the same field, family, and direction.
     * Failures propagate instead of silently returning the original input.
     *
     * @param input Minimization context.
     * @param input.environment Process environment containing the adapter.
     * @param input.adapters Selected candidate adapter names.
     *
     * @returns Minimizer function for report creation.
     */
    public static minimizer(input: {
        environment: NodeJS.ProcessEnv;
        adapters: readonly CandidateAdapterName[];
    }): (difference: AnalyzedDifference) => string {
        const candidates = CandidateAdapters.createAll(input.adapters);
        return (difference) => {
            const adapter = candidates.get(difference.adapter);
            if (!adapter) {
                throw new DifferentialCliError(
                    OperationStatus.Failed,
                    'CoreLibs minimization failed: unknown candidate adapter',
                );
            }
            const target = {
                field: difference.field,
                family: difference.family,
                signature: difference.signature,
            };
            const evaluate = (candidate: string): AnalyzedDifference | null => {
                const rule = CoreLibsScope.rule(candidate);
                if (!CoreLibsScope.includes(rule)) {
                    return null;
                }
                const result = CoreLibsRunner.runSync({ rules: [rule], environment: input.environment });
                if (result.status !== OperationStatus.Passed || result.records.length !== 1) {
                    if (result.failure === CoreLibsRunFailure.AdapterUnavailable) {
                        throw new DifferentialCliError(
                            OperationStatus.InfraUnavailable,
                            'CoreLibs minimization failed: the reference became unavailable',
                        );
                    }
                    throw new DifferentialCliError(
                        OperationStatus.Failed,
                        'CoreLibs minimization failed: the reference did not return one canonical record',
                    );
                }
                const leftRecord = CoreLibsComparison.referenceRecord(result.records[0]);
                const rightRecord = CoreLibsComparison.candidateRecords(adapter, [rule])[0];
                return DifferenceClusterer.analyze({
                    input: candidate,
                    reference: ReferenceKind.CoreLibs,
                    adapter: difference.adapter,
                    leftRecord,
                    rightRecord,
                    comparison: compare(leftRecord, rightRecord),
                    provenance: { file: 'minimize', line: 1, text: candidate },
                    corpusRevision: difference.corpusRevision,
                    aspect: difference.aspect,
                });
            };
            const predicate = DifferenceMinimizer.predicate(evaluate, target);
            let minimized: string;
            try {
                minimized = DifferenceMinimizer.minimize(difference.input, predicate).input;
            } catch (error) {
                if (error instanceof DifferentialCliError) {
                    throw error;
                }
                throw new DifferentialCliError(
                    OperationStatus.Failed,
                    'CoreLibs minimization failed: minimized input does not reproduce the target',
                );
            }
            if (!predicate(minimized)) {
                throw new DifferentialCliError(
                    OperationStatus.Failed,
                    'CoreLibs minimization failed: minimized input does not reproduce the target',
                );
            }
            return minimized;
        };
    }

    /**
     * Maps one adapter envelope to the full canonical record.
     *
     * Fields absent from the public envelope use the not-exposed sentinel.
     * Values are already validated by the public schema, so the mapping never
     * silently converts an unknown value into not-exposed. Domain lists are
     * compared as sets, see `CanonicalRecords.withDomainSets`.
     *
     * @param record Adapter canonical record.
     *
     * @returns Reference canonical record.
     */
    public static referenceRecord(record: CoreLibsCanonicalRecord): CanonicalRecord {
        const reference = CanonicalRecords.notExposed();
        const values = record as Record<string, unknown>;
        for (const field of CANONICAL_FIELDS) {
            const value = values[field];
            if (value !== undefined) {
                Object.assign(reference, { [field]: value });
            }
        }
        if (record.unsupported !== undefined) {
            reference.unsupported = record.unsupported;
        }
        return CanonicalRecords.withDomainSets(reference);
    }

    /**
     * Reads the candidate records of rules for an AdGuard product.
     *
     * @param adapter Candidate adapter.
     * @param rules Rule texts.
     *
     * @returns One candidate record per rule.
     */
    private static candidateRecords(adapter: CanonicalAdapter, rules: readonly string[]): CanonicalRecord[] {
        return adapter.toCanonical(rules, CoreLibsComparison.validatorOptions).map(CanonicalRecords.withDomainSets);
    }
}
