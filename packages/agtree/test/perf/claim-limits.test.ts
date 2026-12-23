import { describe, expect, it } from 'vitest';

import { ClaimLimits } from '../../scripts/perf/claim-limits';
import { MINIMUM_CLAIM_PROCESSES, MINIMUM_CLAIM_ROUNDS } from '../../scripts/perf/statistics';

describe('claim limits of the external benchmarks', () => {
    it('accepts the limits that decide the verdicts', () => {
        expect(ClaimLimits.defaultProcesses()).toBe(MINIMUM_CLAIM_PROCESSES);
        expect(ClaimLimits.warnings({ processes: MINIMUM_CLAIM_PROCESSES, rounds: MINIMUM_CLAIM_ROUNDS })).toEqual([]);
    });

    it('names every method limit that prevents a claim', () => {
        expect(ClaimLimits.warnings({ processes: 4, rounds: 24, maxLines: 8 })).toEqual([
            'Claims require at least 5 processes; got 4',
            'Claims require at least 25 rounds; got 24',
            'Input limited by --max-lines=8; results are smoke data only',
        ]);
        expect(ClaimLimits.warnings({ processes: 6, rounds: 25, release: true })).toEqual([
            'Release claims require at least 9 processes; got 6',
        ]);
    });
});
