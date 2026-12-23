/**
 * Seeded pseudo-random values shared by corpus and fuzz generators.
 */
export class SeededRandom {
    /**
     * Current 32-bit generator state.
     */
    private state: number;

    /**
     * Creates a generator with the supplied 32-bit seed.
     *
     * @param seed Initial state.
     */
    constructor(seed: number) {
        this.state = seed >>> 0;
    }

    /**
     * Hashes a run seed and case index into an independent case seed.
     *
     * @param seed Run seed.
     * @param caseIndex Zero-based case index.
     *
     * @returns Independent 32-bit case seed.
     */
    public static hash(seed: number, caseIndex: number): number {
        let value = (Math.imul(seed >>> 0, 0x9E3779B1) ^ Math.imul(caseIndex + 1, 0x85EBCA6B)) >>> 0;
        value ^= value >>> 16;
        value = Math.imul(value, 0x7FEB352D);
        value ^= value >>> 15;
        value = Math.imul(value, 0x846CA68B);
        value ^= value >>> 16;
        return value >>> 0;
    }

    /**
     * Returns the next mulberry32 value.
     *
     * @returns A value in `[0, 1)`.
     */
    public next(): number {
        this.state = (this.state + 0x6D2B79F5) | 0;
        let value = this.state;
        value = Math.imul(value ^ (value >>> 15), 1 | value);
        value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    }

    /**
     * Returns an integer below the exclusive maximum.
     *
     * @param maximum Exclusive maximum.
     *
     * @returns Random integer.
     */
    public integer(maximum: number): number {
        return Math.floor(this.next() * maximum);
    }

    /**
     * Selects one array element.
     *
     * @param values Candidate values.
     *
     * @returns Selected element.
     */
    public pick<T>(values: readonly T[]): T {
        return values[this.integer(values.length)];
    }

    /**
     * Shuffles a copy of an array.
     *
     * @param values Array to shuffle.
     *
     * @returns Shuffled copy.
     */
    public shuffle<T>(values: T[]): T[] {
        const shuffled = [...values];
        for (let index = shuffled.length - 1; index > 0; index -= 1) {
            const other = this.integer(index + 1);
            const temporary = shuffled[index];
            shuffled[index] = shuffled[other];
            shuffled[other] = temporary;
        }
        return shuffled;
    }
}
