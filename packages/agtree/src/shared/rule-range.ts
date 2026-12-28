/**
 * @file The part of a line that belongs to the rule on it.
 *
 * Every entry point computes the range once and tokenizes only this range, so
 * padding cannot change how a rule is read.
 */

/**
 * Tells whether `String.prototype.trim` removes the character.
 *
 * @param code UTF-16 code unit.
 *
 * @returns Whether the character is white space or a line terminator.
 */
function isTrimmable(code: number): boolean {
    return code === 0x20
        || (code >= 0x09 && code <= 0x0d)
        || code === 0xa0
        || code === 0xfeff
        || code === 0x1680
        || (code >= 0x2000 && code <= 0x200a)
        || code === 0x2028
        || code === 0x2029
        || code === 0x202f
        || code === 0x205f
        || code === 0x3000;
}

/**
 * Finds the first character of the rule.
 *
 * @param source Source text.
 * @param start Inclusive start of the line.
 * @param end Exclusive end of the line.
 *
 * @returns Start offset of the rule, or `end` if the line is blank.
 */
export function findRuleStart(source: string, start: number, end: number): number {
    let index = start;
    while (index < end) {
        const code = source.charCodeAt(index);
        // Printable ASCII is by far the most frequent, so it needs no call.
        if ((code > 0x20 && code < 0xa0) || !isTrimmable(code)) {
            break;
        }
        index += 1;
    }
    return index;
}

/**
 * Finds the end of the rule.
 *
 * @param source Source text.
 * @param start Inclusive start of the line.
 * @param end Exclusive end of the line.
 *
 * @returns Offset after the last character of the rule, or `start` if the line is blank.
 */
export function findRuleEnd(source: string, start: number, end: number): number {
    let index = end;
    while (index > start) {
        const code = source.charCodeAt(index - 1);
        // Printable ASCII is by far the most frequent, so it needs no call.
        if ((code > 0x20 && code < 0xa0) || !isTrimmable(code)) {
            break;
        }
        index -= 1;
    }
    return index;
}

/**
 * Tells whether a line has no rule on it.
 *
 * @param source Source text.
 * @param start Inclusive start of the line.
 * @param end Exclusive end of the line.
 *
 * @returns Whether the line is empty or has only white space.
 */
export function isBlankLine(source: string, start = 0, end = source.length): boolean {
    return findRuleStart(source, start, end) >= end;
}
