import {
    beforeAll,
    describe,
    expect,
    test,
} from 'vitest';

import { ModifierId } from '../../../src/vocabulary/generated/modifiers';
import {
    checkCombination,
    checkModifierName,
    findModifierId,
    getValueGrammar,
} from '../../../src/vocabulary/modifiers';
import { ProductCode } from '../../../src/vocabulary/products';
import { reportPerformance } from '../baseline';
import { type AllocationMeasurement, measureAllocation } from '../measure-allocation';

const CALLS = 3_000;
const IDS = Int32Array.of(ModifierId.ThirdParty, ModifierId.Script, ModifierId.Permissions, ModifierId.Domain);
const NEGATED = Uint8Array.of(1, 0, 1, 0);
const OUT = { first: 0, second: 0 };

/**
 * Calls of the functions. Each one returns a number, so that the engine cannot remove the call.
 */
const FUNCTIONS: Readonly<Record<string, () => number>> = {
    findModifierId: () => findModifierId('||example.org^$third-party', 15, 26),
    getValueGrammar: () => getValueGrammar(ModifierId.Domain).length,
    checkModifierName: () => checkModifierName('removeparam', ProductCode.UboExtFirefox, false, true, true).length,
    'checkCombination: Ok': () => (
        checkCombination(IDS, NEGATED, 2, false, ProductCode.UboExtFirefox, OUT).length
    ),
    'checkCombination: OnlyWith': () => (
        checkCombination(IDS, NEGATED, 4, false, ProductCode.AdgExtChrome, OUT).length
    ),
};

let resultSink = 0;

/**
 * Calls a function many times.
 *
 * @param run Function.
 */
function callRepeatedly(run: () => number): void {
    for (let i = 0; i < CALLS; i += 1) {
        resultSink += run();
    }
}

describe('allocation of the modifier vocabulary', () => {
    const measured: Record<string, AllocationMeasurement> = {};

    beforeAll(async () => {
        for (const [name, run] of Object.entries(FUNCTIONS)) {
            // eslint-disable-next-line no-await-in-loop
            measured[name] = await measureAllocation(() => callRepeatedly(run));
            reportPerformance({ kind: 'vocabulary', path: name, ...measured[name] });
        }
    });

    test.each(Object.keys(FUNCTIONS))('%s allocates no bytes', (name) => {
        expect(measured[name].stable).toBe(true);
        // The run itself needs a few bytes, but no call does
        expect(Math.floor(measured[name].bytes / CALLS)).toBe(0);
        expect(resultSink).toBeGreaterThan(0);
    });
});
