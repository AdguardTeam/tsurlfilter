/**
 * @file Search for the characters of a separator in a filter list.
 */

import { DOLLAR_SIGN, HASHMARK } from '../../shared/constants';

/**
 * Finds the `$` and `#` characters in the lines of a filter list, from the
 * first line to the last one. It keeps the offset of the next `$` and `#`, so no
 * part of the list is searched again for every line.
 */
export class SeparatorFinder {
    /**
     * Filter list.
     */
    private readonly source: string;

    /**
     * Offset of the next `$`, the length of the list if there is none, or `-1` if
     * nothing was searched yet.
     */
    private nextDollar = -1;

    /**
     * Offset of the next `#`, the length of the list if there is none, or `-1` if
     * nothing was searched yet.
     */
    private nextHash = -1;

    /**
     * Creates a finder for one filter list.
     *
     * @param source Filter list.
     */
    constructor(source: string) {
        this.source = source;
    }

    /**
     * Checks whether a part of the list has a `$` or a `#`.
     *
     * @param start Inclusive start offset. It must not be before the start of
     *   the last call.
     * @param end Exclusive end offset.
     *
     * @returns Whether there is a `$` or a `#` in the range.
     */
    public isInRange(start: number, end: number): boolean {
        this.nextDollar = this.findNext(DOLLAR_SIGN, this.nextDollar, start);
        if (this.nextDollar < end) {
            return true;
        }

        this.nextHash = this.findNext(HASHMARK, this.nextHash, start);
        return this.nextHash < end;
    }

    /**
     * Finds the next occurrence of a character.
     *
     * @param char Character to find.
     * @param known Offset from the last search, or `-1` if nothing was searched yet.
     * @param start Offset to search from.
     *
     * @returns Offset of the character, or the length of the list if there is none.
     */
    private findNext(char: string, known: number, start: number): number {
        if (known >= start) {
            return known;
        }

        const offset = this.source.indexOf(char, start);
        return offset === -1 ? this.source.length : offset;
    }
}
