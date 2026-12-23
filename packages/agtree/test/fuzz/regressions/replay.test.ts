import { describe, expect, it } from 'vitest';

import { InvariantId } from '../../invariants/invariants';
import { createFuzzState, evaluateFuzz, PADDING_VARIANTS } from '../oracles';
import { REGRESSION_CASES, type RegressionCase, RegressionStatus } from '../regressions';
import { GreedyShrinker } from '../shrink';

/**
 * Result of one regression replay.
 */
interface ReplayResult {
    /**
     * All observed signatures.
     */
    signatures: string[];

    /**
     * Marker-status differences.
     */
    differences: string[];
}

/**
 * Replays one regression and checks its exact signature status.
 *
 * @param regression Regression record.
 *
 * @returns Replay violations and status differences.
 */
function replay(regression: RegressionCase): ReplayResult {
    const result = evaluateFuzz(
        regression.input,
        regression.options,
        createFuzzState(true),
        Object.keys(PADDING_VARIANTS),
    );
    const signatures = result.violations.map((violation) => violation.signature);
    const present = signatures.includes(regression.signature);
    const differences: string[] = [];
    if (regression.status === RegressionStatus.Known && !present) {
        differences.push(`${regression.issue}: known signature did not reproduce; update or remove the marker`);
    }
    if (regression.status === RegressionStatus.Fixed && present) {
        differences.push(`${regression.issue}: fixed signature reappeared`);
    }
    return { signatures, differences };
}

describe('fuzz regression replay', () => {
    for (const regression of REGRESSION_CASES) {
        it(`[regression] ${regression.invariant} ${regression.origin}`, () => {
            expect(replay(regression).differences).toEqual([]);
        });
    }

    it('fails when a fixed marker hides a reintroduced defect', () => {
        const regression = REGRESSION_CASES.find((item) => item.invariant === InvariantId.RoundTrip)!;
        expect(replay({ ...regression, status: RegressionStatus.Fixed }).differences).toHaveLength(1);
    });

    for (const regression of REGRESSION_CASES.filter((item) => item.status === RegressionStatus.Known)) {
        it(`shrinks ${regression.origin} without losing its signature`, () => {
            const fails = (candidate: string): boolean => evaluateFuzz(
                candidate,
                regression.options,
                createFuzzState(true),
                Object.keys(PADDING_VARIANTS),
            ).violations.some((violation) => violation.signature === regression.signature);
            const shrunk = GreedyShrinker.shrink(regression.input, fails, 300);
            expect(shrunk.text.length).toBeLessThanOrEqual(regression.input.length);
            expect(fails(shrunk.text)).toBe(true);
        });
    }
});
