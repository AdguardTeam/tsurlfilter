import { KnownIssue, KnownIssues } from '../known-issues';

import type { InvariantId, Violation } from './invariants';
import knownViolations from './known-violations.json';

/**
 * One exact current-defect allowance.
 */
export interface KnownViolation {
    /**
     * Invariant identifier.
     */
    invariant: InvariantId;

    /**
     * Narrow scope, option set, and node type.
     */
    family: string;

    /**
     * Exact number of inputs with this violation.
     */
    count: number;

    /**
     * Issue behind the violations.
     */
    issue: KnownIssue;
}

const KNOWN = KnownIssues.checkRecords(knownViolations) as KnownViolation[];

/**
 * Issue that owns a new violation until someone assigns another one.
 */
const DEFAULT_ISSUE = KnownIssue.LibraryDefect;

/**
 * Counts violations by invariant and narrow family.
 */
export class ViolationCounts {
    /**
     * Observed count by invariant and family.
     */
    private readonly counts = new Map<string, number>();

    /**
     * First reproduction by invariant and family.
     */
    private readonly examples = new Map<string, string>();

    /**
     * Adds all violations for one input.
     *
     * @param scope Check and option-set scope.
     * @param violations Violations from one input.
     * @param example Reproduction text for diagnostics.
     */
    public add(scope: string, violations: Violation[], example: string): void {
        const seen = new Set<string>();
        for (const violation of violations) {
            const key = ViolationCounts.key(violation.invariant, `${scope}/${violation.type}`);
            if (seen.has(key)) {
                continue;
            }
            seen.add(key);
            this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
            if (!this.examples.has(key)) {
                this.examples.set(key, example);
            }
        }
    }

    /**
     * Returns the observed count map.
     *
     * @returns Counts keyed by invariant and family.
     */
    public entries(): Map<string, number> {
        return new Map(this.counts);
    }

    /**
     * Returns deterministic count records for baseline generation. A violation
     * that is already known keeps its issue.
     *
     * @param known Committed allowances.
     *
     * @returns Sorted known-violation records.
     */
    public records(known: KnownViolation[] = KNOWN): KnownViolation[] {
        const issues = new Map(known.map((entry) => [
            ViolationCounts.key(entry.invariant, entry.family),
            entry.issue,
        ]));
        return [...this.counts]
            .map(([key, count]) => {
                const separator = key.indexOf('|');
                return {
                    invariant: key.slice(0, separator) as InvariantId,
                    family: key.slice(separator + 1),
                    count,
                    issue: issues.get(key) ?? DEFAULT_ISSUE,
                };
            })
            .sort((left, right) => left.invariant.localeCompare(right.invariant)
                || left.family.localeCompare(right.family));
    }

    /**
     * Returns diagnostic differences from the committed allowances.
     *
     * @param scope Optional check prefix or corpus option suffix.
     * @param isPartial Whether only a part of the inputs was checked. Counts
     * below the allowance are expected then.
     *
     * @returns Human-readable differences, including both directions.
     */
    public differences(scope?: string, isPartial = false): string[] {
        const observed = scope
            ? new Map([...this.counts].filter(([key]) => (
                ViolationCounts.matchesScope(key.slice(key.indexOf('|') + 1), scope)
            )))
            : this.counts;
        const known = scope ? KNOWN.filter((entry) => ViolationCounts.matchesScope(entry.family, scope)) : KNOWN;
        return ViolationCounts.compare(observed, known, this.examples, isPartial);
    }

    /**
     * Tests a family against a check or option-set scope.
     *
     * @param family Narrow family name without the invariant prefix.
     * @param scope Check prefix or corpus option suffix.
     *
     * @returns Whether the family belongs to the scope.
     */
    public static matchesScope(family: string, scope: string): boolean {
        if (scope.startsWith(':')) {
            return family.startsWith('corpus:') && family.includes(scope);
        }
        return family.startsWith(scope);
    }

    /**
     * Compares observed counts with exact allowances.
     *
     * @param observed Observed counts.
     * @param known Committed allowances.
     * @param examples First example for each observed key.
     * @param isPartial Whether to report only counts above the allowance.
     *
     * @returns Human-readable differences, including both directions.
     */
    public static compare(
        observed: Map<string, number>,
        known: KnownViolation[],
        examples = new Map<string, string>(),
        isPartial = false,
    ): string[] {
        const expected = new Map(known.map((entry) => [
            ViolationCounts.key(entry.invariant, entry.family),
            entry,
        ]));
        const keys = new Set([...observed.keys(), ...expected.keys()]);
        const differences: string[] = [];
        for (const key of [...keys].sort()) {
            const actual = observed.get(key) ?? 0;
            const allowance = expected.get(key);
            if (actual === allowance?.count || (isPartial && actual < (allowance?.count ?? 0))) {
                continue;
            }
            const example = examples.get(key);
            differences.push(
                `${key}: expected ${allowance?.count ?? 0} (${allowance?.issue ?? 'no known entry'}), `
                + `received ${actual}${example ? `; first ${example}` : ''}`,
            );
        }
        return differences;
    }

    /**
     * Builds the internal map key.
     *
     * @param invariant Invariant identifier.
     * @param family Narrow check family.
     *
     * @returns Map key.
     */
    private static key(invariant: InvariantId, family: string): string {
        return `${invariant}|${family}`;
    }
}
