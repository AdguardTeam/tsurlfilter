import { OperationStatus } from '../shared/status';

import { KnownDifferenceRegistryAssertions } from './known-difference-assertions';
import { KnownDifferenceRegistry } from './known-difference-registry';
import {
    type KnownDifferenceEntry,
    type KnownDifferenceMatch,
    type KnownDifferenceRegistryData,
    LISTS_REVISION,
    type RegistryClusterObservation,
    type RegistryIssue,
    RegistryIssueKind,
    type RegistryLifecycleOptions,
    type RegistryLifecycleResult,
} from './known-difference-types';

/**
 * One registry match prepared for evaluation.
 */
interface RegistryMatchCandidate {
    /**
     * Owning registry entry.
     */
    entry: KnownDifferenceEntry;

    /**
     * Narrow match of the entry.
     */
    match: KnownDifferenceMatch;

    /**
     * Compiled input pattern, when the match declares one.
     */
    pattern?: RegExp;
}

/**
 * Registry matching and unexplained, stale, and drift lifecycle rules.
 */
export class KnownDifferenceLifecycle {
    /**
     * Evaluates observed clusters against exact registry counts.
     *
     * @param registryInput Validated or untrusted registry.
     * @param observations Aggregated discrepancy clusters.
     * @param options Optional filesystem validation context.
     *
     * @returns Lifecycle status and all detected failures.
     */
    public static evaluate(
        registryInput: KnownDifferenceRegistryData,
        observations: readonly RegistryClusterObservation[],
        options: RegistryLifecycleOptions = {},
    ): RegistryLifecycleResult {
        const registry = KnownDifferenceRegistry.parse(registryInput);
        if (options.packageRoot) {
            KnownDifferenceRegistryAssertions.validateReferences(registry, options.packageRoot);
        }
        const issues: RegistryIssue[] = [];
        const explanations: Record<string, string> = {};
        const observationIds = new Set<string>();
        for (const observation of observations) {
            if (!observation.observationId || observationIds.has(observation.observationId)) {
                throw new Error(`Observation identity must be nonempty and unique: ${observation.observationId}`);
            }
            if (!Number.isSafeInteger(observation.count) || observation.count <= 0) {
                throw new Error(`Observation count must be a positive integer: ${observation.observationId}`);
            }
            observationIds.add(observation.observationId);
        }
        const observedCounts: Record<string, Record<string, number>> = Object.fromEntries(
            registry.entries.map((entry) => [entry.id, {}]),
        );
        const candidates: RegistryMatchCandidate[] = registry.entries.flatMap((entry) => (
            KnownDifferenceRegistryAssertions.matchesOf(entry).map((match) => ({
                entry,
                match,
                pattern: match.inputPattern === undefined ? undefined : new RegExp(match.inputPattern, 'u'),
            }))
        ));
        const observedMatches = new Set<RegistryMatchCandidate>();
        for (const observation of observations) {
            const matches = candidates.filter((candidate) => (
                KnownDifferenceLifecycle.matches(candidate, observation)
            ));
            const matchedIds = new Set(matches.map((candidate) => candidate.entry.id));
            if (matches.length === 0) {
                issues.push({
                    kind: RegistryIssueKind.Unexplained,
                    clusterKey: observation.key,
                    observationId: observation.observationId,
                    message: `Unexplained discrepancy cluster: ${observation.key}`,
                });
                continue;
            }
            if (matchedIds.size > 1) {
                issues.push({
                    kind: RegistryIssueKind.Drift,
                    clusterKey: observation.key,
                    observationId: observation.observationId,
                    message: `Cluster matches more than one registry entry: ${observation.key}`,
                });
                continue;
            }
            const [{ entry }] = matches;
            matches.forEach((candidate) => observedMatches.add(candidate));
            explanations[observation.observationId] = entry.id;
            observedCounts[entry.id][observation.corpusRevision] = (
                observedCounts[entry.id][observation.corpusRevision] ?? 0
            ) + observation.count;
            if (observation.fixture && matches.every(({ match }) => (
                match.input === undefined && match.inputPattern === undefined
            ))) {
                issues.push({
                    kind: RegistryIssueKind.Drift,
                    entryId: entry.id,
                    clusterKey: observation.key,
                    observationId: observation.observationId,
                    message: `Fixture cluster requires exact input or inputPattern evidence: ${entry.id}`,
                });
            }
        }
        for (const entry of registry.entries) {
            const observed = observedCounts[entry.id];
            if (options.partial) {
                if (KnownDifferenceLifecycle.exceedsCounts(entry.count, observed, options.unregisteredRevisions)) {
                    issues.push({
                        kind: RegistryIssueKind.Drift,
                        entryId: entry.id,
                        message: `Registry count drift for ${entry.id}`,
                        expected: entry.count,
                        observed,
                    });
                }
                continue;
            }
            const { [LISTS_REVISION]: listCount, ...expected } = entry.count;
            if (Object.keys(observed).length === 0) {
                if (listCount !== undefined && Object.keys(expected).length === 0) {
                    // Only the list differential can observe this entry.
                    continue;
                }
                issues.push({
                    kind: RegistryIssueKind.Stale,
                    entryId: entry.id,
                    message: `Stale registry entry matches no observed cluster: ${entry.id}`,
                });
                continue;
            }
            for (const candidate of candidates) {
                // Some matches of an entry with a list count can exist in the public lists only.
                if (listCount === undefined && candidate.entry === entry && !observedMatches.has(candidate)) {
                    issues.push({
                        kind: RegistryIssueKind.Stale,
                        entryId: entry.id,
                        message: `Stale match in registry entry ${entry.id}: ${JSON.stringify(candidate.match)}`,
                    });
                }
            }
            if (!KnownDifferenceLifecycle.equalCounts(expected, observed)) {
                issues.push({
                    kind: RegistryIssueKind.Drift,
                    entryId: entry.id,
                    message: `Registry count drift for ${entry.id}`,
                    expected,
                    observed,
                });
            }
        }
        return {
            status: issues.length > 0 ? OperationStatus.Failed : OperationStatus.Passed,
            issues,
            explanations,
            observedCounts,
        };
    }

    /**
     * Tests one narrow registry match against an observed cluster.
     *
     * @param candidate Registry match with its owning entry.
     * @param observation Observed cluster.
     *
     * @returns Whether every specified property matches.
     */
    private static matches(candidate: RegistryMatchCandidate, observation: RegistryClusterObservation): boolean {
        const { match, pattern } = candidate;
        if (match.field !== observation.field
            || match.family !== observation.family
            || match.signature !== observation.signature
            || (match.input !== undefined && match.input !== observation.input)
            || (match.aspect !== undefined && match.aspect !== observation.aspect)) {
            return false;
        }
        return pattern === undefined || pattern.test(observation.input);
    }

    /**
     * Checks whether a partial run already observes more differences than the registry allows.
     *
     * A revision without a registered count allows no difference, so a changed corpus cannot pass unnoticed.
     *
     * @param expected Registered counts.
     * @param observed Observed counts.
     * @param unregistered Revisions that the caller declares as not covered by the registry.
     *
     * @returns Whether a checked revision has too many differences.
     */
    private static exceedsCounts(
        expected: Record<string, number>,
        observed: Record<string, number>,
        unregistered: readonly string[] = [],
    ): boolean {
        return Object.entries(observed).some(([revision, count]) => (
            !unregistered.includes(revision) && count > (expected[revision] ?? 0)
        ));
    }

    /**
     * Compares exact corpus revision keys and counts.
     *
     * @param expected Registered counts.
     * @param observed Observed counts.
     *
     * @returns Whether all revisions and counts are identical.
     */
    private static equalCounts(expected: Record<string, number>, observed: Record<string, number>): boolean {
        const expectedKeys = Object.keys(expected).sort();
        const observedKeys = Object.keys(observed).sort();
        return expectedKeys.length === observedKeys.length
            && expectedKeys.every((key, index) => key === observedKeys[index] && expected[key] === observed[key]);
    }
}
