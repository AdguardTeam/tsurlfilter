/**
 * @file Search of a name in a sorted list, without a copy of the name.
 */

/**
 * Finds names in lists that are sorted by their character codes.
 */
export class NameTable {
    /**
     * Finds the name `source[start, end)`.
     *
     * @param names Sorted names.
     * @param source Text that contains the name.
     * @param start Start of the name.
     * @param end End of the name.
     *
     * @returns Index in `names`, or -1.
     */
    public static find(names: readonly string[], source: string, start: number, end: number): number {
        let low = 0;
        let high = names.length - 1;

        while (low <= high) {
            // A division would allocate a number with a fraction
            // eslint-disable-next-line no-bitwise
            const middle = (low + high) >> 1;
            const order = NameTable.compare(names[middle], source, start, end);
            if (order === 0) {
                return middle;
            }
            if (order < 0) {
                low = middle + 1;
            } else {
                high = middle - 1;
            }
        }

        return -1;
    }

    /**
     * Compares a name with `source[start, end)`.
     *
     * @param name Name.
     * @param source Text that contains the other name.
     * @param start Start of the other name.
     * @param end End of the other name.
     *
     * @returns A negative number if `name` comes first, a positive one if the other name does, 0 if they are equal.
     */
    private static compare(name: string, source: string, start: number, end: number): number {
        const length = end - start;
        const shorter = Math.min(name.length, length);

        for (let i = 0; i < shorter; i += 1) {
            const difference = name.charCodeAt(i) - source.charCodeAt(start + i);
            if (difference !== 0) {
                return difference;
            }
        }

        return name.length - length;
    }
}
