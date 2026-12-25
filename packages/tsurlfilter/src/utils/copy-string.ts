/**
 * Creates a copy of a string that does not share memory with the original.
 *
 * In V8, a slice can keep the whole original string in memory, e.g. the text of
 * a rule can keep the whole filter list.
 *
 * @param str String to copy.
 *
 * @returns A new string with the same characters.
 */
export function copyString(str: string): string {
    return str.split('').join('');
}
