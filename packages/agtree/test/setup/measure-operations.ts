/* eslint-disable no-underscore-dangle */
import './step-counter-plugin';

/**
 * Counts source function entries and loop iterations in one synchronous call.
 *
 * @param run Operation to measure.
 * @param tolerateErrors Whether invalid workload errors should be ignored.
 *
 * @returns Number of counted operations.
 */
export function measureOperations(run: () => void, tolerateErrors = true): number {
    globalThis.__agtreeOps ??= { n: 0 };
    globalThis.__agtreeOps.n = 0;
    try {
        run();
    } catch (error) {
        if (!tolerateErrors) {
            throw error;
        }
        // Invalid inputs are valid complexity workloads.
    }
    return globalThis.__agtreeOps.n;
}

/**
 * Native search method that is replaced during a measurement.
 */
type SearchMethod = (this: ArrayLike<unknown>, ...args: unknown[]) => unknown;

/**
 * Object whose search methods are replaced.
 */
type SearchTarget = Record<string, SearchMethod>;

const TYPED_ARRAY_PROTOTYPE = Object.getPrototypeOf(Uint8Array.prototype) as unknown as SearchTarget;
const STRING_PROTOTYPE = String.prototype as unknown as SearchTarget;

/**
 * Calls a function and counts the items that native searches read. The step
 * counter does not see them, because the loops are inside of the engine.
 *
 * @param run Operation to measure.
 *
 * @returns Number of characters and typed array items read by `indexOf`,
 * `lastIndexOf` and `includes`.
 */
export function measureNativeSearches(run: () => void): number {
    let count = 0;
    const restore: (() => void)[] = [];

    const replace = (
        target: SearchTarget,
        name: string,
        getCount: (length: number, from: unknown, result: unknown) => number,
    ): void => {
        const original = target[name];
        Object.defineProperty(target, name, {
            configurable: true,
            writable: true,
            value(this: ArrayLike<unknown>, ...args: unknown[]): unknown {
                const result = original.apply(this, args);
                count += getCount(this.length, args[1], result);
                return result;
            },
        });
        restore.push(() => {
            Object.defineProperty(target, name, { configurable: true, writable: true, value: original });
        });
    };

    const countForward = (length: number, from: unknown, result: unknown): number => {
        const start = Math.min(Math.max(Number(from ?? 0), 0), length);
        return (typeof result === 'number' && result !== -1 ? result : length) - start;
    };
    const countBackward = (length: number, from: unknown, result: unknown): number => {
        const start = Math.max(Math.min(Number(from ?? length), length), 0);
        return Math.max(start - Math.max(Number(result), 0), 0);
    };

    for (const target of [STRING_PROTOTYPE, TYPED_ARRAY_PROTOTYPE]) {
        replace(target, 'indexOf', countForward);
        replace(target, 'lastIndexOf', countBackward);
        replace(target, 'includes', (length, from, result) => (
            // The position is not known, so only a search without a result counts
            result === true ? 0 : countForward(length, from, -1)
        ));
    }

    try {
        run();
    } finally {
        restore.forEach((callback) => callback());
    }

    return count;
}

/**
 * Calculates the two growth exponents for three operation counts.
 *
 * @param counts Counts at n, 2n, and 4n.
 *
 * @returns Log2 exponents for the consecutive count ratios.
 */
export function growthExponents(counts: readonly [number, number, number]): [number, number] {
    return [
        Math.log2(counts[1] / counts[0]),
        Math.log2(counts[2] / counts[1]),
    ];
}
