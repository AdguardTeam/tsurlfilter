import { createHash } from 'node:crypto';

import type { SafetyCaseOutcome } from '../test/release/outcomes';

/**
 * Hash of one complete per-input oracle outcome.
 */
export interface SafetyOutcomeHash {
    /**
     * Stable input identifier.
     */
    id: string;

    /**
     * SHA-256 of the complete outcome.
     */
    hash: string;

    /**
     * Main parser verdict for summary diagnostics.
     */
    accepted: boolean;
}

/**
 * Serializable source or built-package safety report.
 */
export interface SafetyReport {
    /**
     * Corpus, fuzz, or grammar target.
     */
    target: string;

    /**
     * Number of processed inputs.
     */
    cases: number;

    /**
     * Accepted inputs.
     */
    accepted: number;

    /**
     * Rejected inputs.
     */
    rejected: number;

    /**
     * Differences from committed exact baselines.
     */
    differences: string[];

    /**
     * Exact signature or expectation records.
     */
    signatures: string[];

    /**
     * Keyed complete-outcome hashes.
     */
    outcomes: SafetyOutcomeHash[];
}

/**
 * Creates and compares per-input safety reports.
 */
export class SafetyReports {
    /**
     * Hashes one complete oracle outcome.
     *
     * @param outcome Complete per-input outcome.
     *
     * @returns Stable keyed outcome hash.
     */
    public static hashOutcome(outcome: SafetyCaseOutcome): SafetyOutcomeHash {
        return {
            id: outcome.id,
            hash: createHash('sha256').update(JSON.stringify(outcome)).digest('hex'),
            accepted: outcome.accepted,
        };
    }

    /**
     * Compares reports by input identifier and complete outcome.
     *
     * @param source Source-code report.
     * @param built Dist or packed-tarball report.
     *
     * @returns Every aggregate, keyed-input, and baseline difference.
     */
    public static compare(source: SafetyReport, built: SafetyReport): string[] {
        const differences: string[] = [];
        for (const field of ['target', 'cases', 'accepted', 'rejected'] as const) {
            if (source[field] !== built[field]) {
                differences.push(`${field}: source ${source[field]} vs built ${built[field]}`);
            }
        }
        if (JSON.stringify(source.differences) !== JSON.stringify(built.differences)) {
            differences.push('baseline differences differ between source and built package');
        }
        if (JSON.stringify(source.signatures) !== JSON.stringify(built.signatures)) {
            differences.push('signature records differ between source and built package');
        }
        const sourceById = SafetyReports.index(source.outcomes, 'source', differences);
        const builtById = SafetyReports.index(built.outcomes, 'built', differences);
        const ids = new Set([...sourceById.keys(), ...builtById.keys()]);
        for (const id of [...ids].sort()) {
            const expected = sourceById.get(id);
            const actual = builtById.get(id);
            if (!expected) {
                differences.push(`${id}: unexpected built outcome`);
            } else if (!actual) {
                differences.push(`${id}: missing built outcome`);
            } else if (expected.hash !== actual.hash) {
                differences.push(`${id}: source outcome ${expected.hash} vs built outcome ${actual.hash}`);
            }
        }
        return differences;
    }

    /**
     * Indexes outcome hashes and rejects duplicate identifiers.
     *
     * @param outcomes Keyed outcome hashes.
     * @param label Report label.
     * @param differences Difference collector.
     *
     * @returns Outcomes by stable input identifier.
     */
    private static index(
        outcomes: SafetyOutcomeHash[],
        label: string,
        differences: string[],
    ): Map<string, SafetyOutcomeHash> {
        const indexed = new Map<string, SafetyOutcomeHash>();
        for (const outcome of outcomes) {
            if (indexed.has(outcome.id)) {
                differences.push(`${outcome.id}: duplicate ${label} outcome`);
                continue;
            }
            indexed.set(outcome.id, outcome);
        }
        return indexed;
    }
}
