import { describe, expect, it } from 'vitest';

import { type SafetyReport, SafetyReports } from '../../../scripts/safety-report';

/**
 * Creates a two-input report with equal aggregate verdict totals.
 *
 * @param outcomes Keyed outcome hashes.
 *
 * @returns Safety report.
 */
function report(outcomes: SafetyReport['outcomes']): SafetyReport {
    return {
        target: 'grammar',
        cases: 2,
        accepted: 1,
        rejected: 1,
        differences: [],
        signatures: [],
        outcomes,
    };
}

describe('per-input source and dist safety reports', () => {
    it('detects exchanged verdicts and facts with unchanged totals', () => {
        const source = report([
            { id: 'accepted-input', hash: 'network-facts', accepted: true },
            { id: 'rejected-input', hash: 'syntax-error', accepted: false },
        ]);
        const identical = report([...source.outcomes]);
        const attacked = report([
            { id: 'accepted-input', hash: 'syntax-error', accepted: false },
            { id: 'rejected-input', hash: 'network-facts', accepted: true },
        ]);

        expect(SafetyReports.compare(source, identical)).toEqual([]);
        const differences = SafetyReports.compare(source, attacked);
        expect(differences).toHaveLength(2);
        expect(differences[0]).toContain('accepted-input');
        expect(differences[1]).toContain('rejected-input');
        expect(source.accepted).toBe(attacked.accepted);
        expect(source.rejected).toBe(attacked.rejected);
    });
});
