/**
 * Locale-independent text ordering for generated artifacts.
 */
export class TextOrder {
    /**
     * Compares two strings by their UTF-16 code units, which is also the default order of `Array.prototype.sort`.
     *
     * `localeCompare` depends on the locale and the ICU data of the machine, so it must not order reproducible output.
     *
     * @param left First string.
     * @param right Second string.
     *
     * @returns Negative, zero, or positive sort result.
     */
    public static compare(left: string, right: string): number {
        if (left === right) {
            return 0;
        }
        return left < right ? -1 : 1;
    }
}
