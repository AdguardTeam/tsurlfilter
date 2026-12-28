import type { ParserCapacity } from '../ast-builder/capacity';

export { ruleParserTestAccess } from '../ast-builder/rule-parser';
export { listParserTestAccess } from '../parser/fragments';
export { filterListScannerTestAccess } from '../cursor/filter-list-scanner';

/**
 * A numeric buffer accepted by the poisoning helper.
 */
interface PoisonableBuffer {
    /**
     * Number of elements in the buffer.
     */
    length: number;

    /**
     * Fills a buffer range with one numeric value.
     */
    fill(value: number, start?: number, end?: number): unknown;
}

/**
 * Fills a buffer range to expose reads of unused structural slots.
 *
 * @param buffer Buffer to poison.
 * @param value Numeric poison value.
 * @param start Inclusive start index.
 * @param end Exclusive end index.
 *
 * @returns The same buffer.
 *
 * @internal
 */
export function poison<T extends PoisonableBuffer>(
    buffer: T,
    value = 0x5a,
    start = 0,
    end = buffer.length,
): T {
    buffer.fill(value, start, end);
    return buffer;
}

const MINIMAL_CAPACITY: ParserCapacity = {
    tokenCapacity: 1,
    itemCapacity: 1,
    secondaryCapacity: 1,
    grow: true,
};

/**
 * Independent capacity configurations for state and equivalence tests.
 *
 * @internal
 */
export const capacityOverrides = {
    minimal: Object.freeze({ ...MINIMAL_CAPACITY }),
    growthAtEveryPoint: Object.freeze({ ...MINIMAL_CAPACITY }),
};
