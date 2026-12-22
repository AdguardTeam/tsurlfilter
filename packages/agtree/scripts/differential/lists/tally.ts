import { OperationStatus } from '../../shared/status';
import { TextOrder } from '../../shared/text-order';
import { AdapterAspect, type ValidatorProduct } from '../adapter';
import { DifferentialCliError } from '../cli-status';
import { type AnalyzedDifference, DifferenceClusterer, type DifferenceObservation } from '../cluster';
import type { CandidateAdapterName } from '../commands/options';
import { ComparisonState } from '../compare';
import { KnownDifferenceLifecycle, type KnownDifferenceRegistryData, LISTS_REVISION } from '../known-differences';

import type {
    ListCluster,
    ListEntry,
    ListExample,
    ListTally,
} from './types';

/**
 * Examples kept for each cluster.
 */
const MAX_EXAMPLES = 10;

/**
 * Longest reference or candidate value kept for an example.
 */
const MAX_VALUE_LENGTH = 500;

/**
 * Compared lines of one batch.
 */
export interface ListBatch {
    /**
     * Compared entries.
     */
    readonly entries: readonly ListEntry[];

    /**
     * Product whose modifier data the validator adapter used.
     */
    readonly product: ValidatorProduct;

    /**
     * Observations whose provenance line is the one-based position in `entries`.
     */
    readonly observations: readonly DifferenceObservation[];

    /**
     * Number of entries outside the scope of the reference, by syntax name.
     */
    readonly excluded: Readonly<Record<string, number>>;
}

/**
 * Small, mergeable summaries of list comparisons.
 */
export class ListTallies {
    /**
     * Summarizes one batch and drops its records.
     *
     * @param batch Compared lines and observations.
     * @param registry Known-difference registry of the reference.
     * @param adapters Selected candidate adapters.
     *
     * @returns Tally of the batch.
     *
     * @throws DifferentialCliError when an entry was neither compared by every adapter nor excluded.
     */
    public static create(
        batch: ListBatch,
        registry: KnownDifferenceRegistryData,
        adapters: readonly CandidateAdapterName[],
    ): ListTally {
        const { entries, observations, excluded } = batch;
        const compared = new Uint32Array(entries.length);
        const isComparable = new Uint8Array(entries.length);
        const differences: AnalyzedDifference[] = [];
        for (const observation of observations) {
            const index = observation.provenance.line - 1;
            if (observation.aspect === AdapterAspect.Canonical) {
                compared[index] += 1;
                isComparable[index] ||= Number(Object.values(observation.comparison).some((state) => (
                    state === ComparisonState.Match || state === ComparisonState.Differ
                )));
            }
            // The analysis validates both records, which is too slow for the large majority of equal lines.
            const difference = ListTallies.isEqual(observation) ? null : DifferenceClusterer.analyze(observation);
            if (difference) {
                differences.push(difference);
            }
        }
        const missing = compared.filter((count) => count === 0).length;
        if (missing !== ListTallies.sum(Object.values(excluded))
            || compared.some((count) => count !== 0 && count !== adapters.length)) {
            throw new DifferentialCliError(OperationStatus.Failed, 'Some lines of a batch were not compared');
        }

        const { explanations } = KnownDifferenceLifecycle.evaluate(registry, differences.map((difference, index) => ({
            observationId: String(index),
            key: difference.key,
            field: difference.field,
            family: difference.family,
            signature: difference.signature,
            input: difference.input,
            corpusRevision: LISTS_REVISION,
            count: 1,
            aspect: difference.aspect,
            fixture: false,
        })), { partial: true, unregisteredRevisions: [LISTS_REVISION] });

        const differing = new Set<number>();
        const unexplained = new Set<number>();
        const clusters = new Map<string, ListCluster>();
        const seen = new Set<string>();
        for (let index = 0; index < differences.length; index += 1) {
            const difference = differences[index];
            const position = difference.provenance.line - 1;
            const cluster = ListTallies.cluster(difference, entries[position], batch.product, explanations[index]);
            differing.add(position);
            if (cluster.entry === null) {
                unexplained.add(position);
            }
            const id = ListTallies.clusterId(cluster);
            const known = clusters.get(id);
            // Two adapters can find the same difference in one rule, which is still one affected rule.
            const rule = `${position}\0${id}`;
            const counted = seen.has(rule) ? {
                ...cluster, rules: 0, occurrences: 0, examples: [],
            } : cluster;
            seen.add(rule);
            clusters.set(id, known ? ListTallies.mergeClusters(known, counted) : counted);
        }
        const notComparable = compared.reduce((total, count, index) => (
            total + Number(count !== 0 && isComparable[index] === 0 && !differing.has(index))
        ), 0);
        return {
            matching: entries.length - missing - differing.size - notComparable,
            differing: differing.size,
            notComparable,
            excluded,
            unexplained: unexplained.size,
            clusters: [...clusters.values()],
        };
    }

    /**
     * Adds up tallies of different lines.
     *
     * @param tallies Tallies in a stable order.
     *
     * @returns Combined tally with the largest clusters first.
     */
    public static merge(tallies: readonly ListTally[]): ListTally {
        const clusters = new Map<string, ListCluster>();
        const excluded: Record<string, number> = {};
        for (const tally of tallies) {
            for (const cluster of tally.clusters) {
                const id = ListTallies.clusterId(cluster);
                const known = clusters.get(id);
                clusters.set(id, known ? ListTallies.mergeClusters(known, cluster) : cluster);
            }
            for (const [syntax, count] of Object.entries(tally.excluded)) {
                excluded[syntax] = (excluded[syntax] ?? 0) + count;
            }
        }
        return {
            matching: ListTallies.sum(tallies.map((tally) => tally.matching)),
            differing: ListTallies.sum(tallies.map((tally) => tally.differing)),
            notComparable: ListTallies.sum(tallies.map((tally) => tally.notComparable)),
            excluded,
            unexplained: ListTallies.sum(tallies.map((tally) => tally.unexplained)),
            clusters: [...clusters.values()].sort((left, right) => (
                right.rules - left.rules || TextOrder.compare(ListTallies.clusterId(left), ListTallies.clusterId(right))
            )),
        };
    }

    /**
     * Counts all lines of a tally.
     *
     * @param tally Tally.
     *
     * @returns Number of compared and excluded lines.
     */
    public static lines(tally: ListTally): number {
        return tally.matching + tally.differing + tally.notComparable
            + ListTallies.sum(Object.values(tally.excluded));
    }

    /**
     * Identifies a cluster together with the entry that explains it. An input pattern of a registry entry can explain
     * a part of a cluster only.
     *
     * @param cluster Cluster.
     *
     * @returns Unique identity.
     */
    public static clusterId(cluster: Pick<ListCluster, 'key' | 'entry'>): string {
        return `${cluster.key}\0${cluster.entry ?? ''}`;
    }

    /**
     * Checks whether an observation has no difference to analyze.
     *
     * @param observation Compared line.
     *
     * @returns True when no canonical field differs, or the released aspect is equal.
     */
    private static isEqual(observation: DifferenceObservation): boolean {
        return observation.aspect === undefined || observation.aspect === AdapterAspect.Canonical
            ? !Object.values(observation.comparison).includes(ComparisonState.Differ)
            : observation.aspectComparison?.equal === true;
    }

    /**
     * Creates the cluster of one difference.
     *
     * @param difference Analyzed difference.
     * @param entry Compared entry.
     * @param product Product of the validator adapter.
     * @param registryEntry Registry entry that explains the difference.
     *
     * @returns Cluster with one rule.
     */
    private static cluster(
        difference: AnalyzedDifference,
        entry: ListEntry,
        product: ValidatorProduct,
        registryEntry?: string,
    ): ListCluster {
        const [field] = difference.differingFields;
        const example: ListExample = {
            input: difference.input,
            file: entry.file,
            line: entry.line,
            count: entry.count,
            adapter: difference.adapter as CandidateAdapterName,
            product,
            reference: ListTallies.shorten(field ? difference.leftRecord[field] : difference.leftOutput),
            candidate: ListTallies.shorten(field ? difference.rightRecord[field] : difference.rightOutput),
        };
        return {
            key: difference.key,
            field: difference.field,
            family: difference.family,
            signature: difference.signature,
            aspect: difference.aspect ?? AdapterAspect.Canonical,
            entry: registryEntry ?? null,
            hint: difference.explanation?.class ?? null,
            adapters: [difference.adapter],
            rules: 1,
            occurrences: entry.count,
            examples: [example],
        };
    }

    /**
     * Adds up two parts of the same cluster.
     *
     * @param left First part, which comes first in source order.
     * @param right Second part.
     *
     * @returns Combined cluster with the shortest examples.
     */
    private static mergeClusters(left: ListCluster, right: ListCluster): ListCluster {
        return {
            ...left,
            adapters: [...new Set([...left.adapters, ...right.adapters])].sort(),
            rules: left.rules + right.rules,
            occurrences: left.occurrences + right.occurrences,
            examples: right.examples.length === 0
                ? left.examples
                : [...left.examples, ...right.examples]
                    .sort((a, b) => a.input.length - b.input.length)
                    .slice(0, MAX_EXAMPLES),
        };
    }

    /**
     * Renders a compared value with a limited length.
     *
     * @param value Compared value.
     *
     * @returns JSON text.
     */
    private static shorten(value: unknown): string {
        const text = JSON.stringify(value) ?? 'undefined';
        return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text;
    }

    /**
     * Adds up numbers.
     *
     * @param values Numbers.
     *
     * @returns Sum.
     */
    private static sum(values: readonly number[]): number {
        return values.reduce((total, value) => total + value, 0);
    }
}
