/**
 * @file Node utils for testing.
 */

interface Range {
    /**
     * Start offset.
     */
    start: number;
    /**
     * End offset.
     */
    end: number;
}

/**
 * Finds the start and end indices of a substring occurrence in a string.
 *
 * @param string The input string to search within.
 * @param substring The substring to find.
 * @param occurrence The occurrence of the substring to locate. Positive values start searching from the beginning,
 * negative values start searching from the end. Must be a non-zero number.
 *
 * @returns A range containing the start and end indices of the substring occurrence.
 *
 * @throws Throws an error if the occurrence is not found or if occurrence is 0.
 *
 * @example
 * ```ts
 * getRange('abcabcabc', 'abc', 1); // { start: 0, end: 3 }
 * getRange('abcabcabc', 'abc', 2); // { start: 3, end: 6 }
 * getRange('abcabcabc', 'abc', 3); // { start: 6, end: 9 }
 * getRange('abcabcabc', 'abc', -1); // { start: 6, end: 9 }
 * getRange('abcabcabc', 'abc', -2); // { start: 3, end: 6 }
 * getRange('abcabcabc', 'abc', -3); // { start: 0, end: 3 }
 * getRange('abcabcabc', 'abc', 4); // Error: Substring 'abc' not found for occurrence '4'
 * getRange('abcabcabc', 'abc', -4); // Error: Substring 'abc' not found for occurrence '-4'
 * getRange('abcabcabc', 'abc', 0); // Error: Invalid occurrence value. Occurrence must be a non-zero number.
 * ```
 */
export function getRange(string: string, substring: string, occurrence: number): Range {
    if (occurrence === 0) {
        throw new Error('Invalid occurrence value. Occurrence must be a non-zero number.');
    }

    let index: number;

    if (occurrence > 0) {
        index = string.indexOf(substring);
        for (let i = 1; i < occurrence && index !== -1; i += 1) {
            index = string.indexOf(substring, index + 1);
        }
    } else {
        index = string.lastIndexOf(substring);
        for (let i = -1; i > occurrence && index !== -1; i -= 1) {
            index = index === 0 ? -1 : string.lastIndexOf(substring, index - 1);
        }
    }

    if (index === -1) {
        throw new Error(`Substring '${substring}' not found for occurrence '${occurrence}'`);
    }

    return {
        start: index,
        end: index + substring.length,
    };
}
