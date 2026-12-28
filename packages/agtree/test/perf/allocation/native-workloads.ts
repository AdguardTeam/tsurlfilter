import { expect } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { FilterListPipeline } from '../../../src/parser/filter-list-parser';
import { COMPLEXITY_SHAPES } from '../../complexity/shapes';
import { growthExponents } from '../../setup/measure-operations';
import { reportPerformance } from '../baseline';
import { type AllocationMeasurement, measureAllocation } from '../measure-allocation';

const MAX_EXPONENT = 1.3;
const SIZES = [3_000, 6_000, 12_000] as const;

let resultSink = 0;

/**
 * Parser entry used by the native string-copy checks.
 */
export enum NativeEntry {
    Rule = 'rule',
    List = 'list',
}

/**
 * Parses one escaped-quote shape through the selected entry.
 *
 * @param input Shape source text.
 * @param entry Parser entry point.
 */
function parseNativeShape(input: string, entry: NativeEntry): void {
    try {
        if (entry === NativeEntry.Rule) {
            resultSink += new RuleParserPipeline().parse(input).type.length;
        } else {
            resultSink += new FilterListPipeline().parse(
                `||a.com^\n${input}\n||b.com^`,
                { tolerant: true },
            ).children.length;
        }
    } catch {
        resultSink += 1;
    }
}

/**
 * Measures native string-copy growth at all required sizes.
 *
 * @param entry Parser entry point.
 *
 * @returns Stable samples for the three sizes.
 */
export async function measureNativeAllocation(entry: NativeEntry): Promise<AllocationMeasurement[]> {
    const shape = COMPLEXITY_SHAPES.find(({ id }) => id === 'scriptlet-escaped-quotes')!;
    const measurements: AllocationMeasurement[] = [];
    for (const n of SIZES) {
        const input = shape.generate(n);
        // Sequential samples are required for GC-free heap deltas.
        // eslint-disable-next-line no-await-in-loop
        measurements.push(await measureAllocation(() => parseNativeShape(input, entry)));
    }
    const counts = measurements.map(({ bytes }) => bytes) as [number, number, number];
    reportPerformance({
        kind: 'quadratic-allocation',
        shape: shape.id,
        entry,
        counts,
        exponents: growthExponents(counts),
        stable: measurements.every(({ stable }) => stable),
    });
    return measurements;
}

/**
 * Checks that all native allocation samples are identical in ten runs.
 *
 * @param entry Parser entry point.
 * @param measurements Measured sizes.
 */
export function expectNativeStable(entry: NativeEntry, measurements: AllocationMeasurement[]): void {
    expect({ entry, measurements }).toMatchObject({
        measurements: [
            { stable: true },
            { stable: true },
            { stable: true },
        ],
    });
    expect(resultSink).not.toBe(0);
}

/**
 * Checks the native allocation growth budget.
 *
 * @param entry Parser entry point.
 * @param measurements Measured sizes.
 */
export function expectNativeLinear(entry: NativeEntry, measurements: AllocationMeasurement[]): void {
    const counts = measurements.map(({ bytes }) => bytes) as [number, number, number];
    const exponents = growthExponents(counts);
    expect({ entry, counts, exponents }).toMatchObject({
        exponents: [
            expect.toSatisfy((exponent: number) => exponent < MAX_EXPONENT),
            expect.toSatisfy((exponent: number) => exponent < MAX_EXPONENT),
        ],
    });
}
