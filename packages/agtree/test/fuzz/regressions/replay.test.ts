import { describe, expect, it } from 'vitest';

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
 * Compares the status of a regression with the replay.
 *
 * @param regression Regression record.
 * @param present Whether the replay produced the signature.
 *
 * @returns Status differences.
 */
function statusDifferences(regression: RegressionCase, present: boolean): string[] {
    if (regression.status === RegressionStatus.Known && !present) {
        return [`${regression.issue}: known signature did not reproduce; update or remove the marker`];
    }
    if (regression.status === RegressionStatus.Fixed && present) {
        return [`${regression.issue}: fixed signature reappeared`];
    }
    return [];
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
    return { signatures, differences: statusDifferences(regression, present) };
}

describe('fuzz regression replay', () => {
    for (const regression of REGRESSION_CASES) {
        it(`[regression] ${regression.invariant} ${regression.origin}`, () => {
            expect(replay(regression).differences).toEqual([]);
        });
    }

    it.each([
        ['a fixed defect that is present', RegressionStatus.Fixed, true, 1],
        ['a fixed defect that is absent', RegressionStatus.Fixed, false, 0],
        ['a known defect that is present', RegressionStatus.Known, true, 0],
        ['a known defect that is absent', RegressionStatus.Known, false, 1],
    ])('checks the marker of %s', (_, status, present, count) => {
        expect(statusDifferences({ ...REGRESSION_CASES[0], status }, present)).toHaveLength(count);
    });

    it('shrinks a failing input to the part that fails', () => {
        const shrunk = GreedyShrinker.shrink('example.com##.ad:remove()', (text) => text.includes('##'));
        expect(shrunk.text).toBe('##');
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
