/**
 * @file XPath literal scanning helpers for the Extended CSS `:xpath()`
 * pseudo-class.
 *
 * `:xpath()` takes a raw XPath expression, so parentheses inside its XPath
 * string literals must not close the pseudo-class. XPath 1.0 literals have no
 * escape sequences, unlike CSS strings, so the scanners here work on the raw
 * source instead of CSS tokens.
 */

/**
 * Finds the closing parenthesis of a `:xpath()` argument with the XPath 1.0
 * literal rules.
 *
 * XPath literals can be single- or double-quoted and have no escape
 * sequences, so only the matching quotation mark closes a literal:
 * `//div[@a="C:\"]` and `//div[@a='C:\']` are literals. Outside a literal a
 * reverse solidus escapes the next code point, except a quotation mark, which
 * starts a literal.
 *
 * @param source Source string.
 * @param start Offset of the first character after the opening parenthesis.
 * @param end Offset of the end of the argument region.
 *
 * @returns Offset of the closing parenthesis, or `-1` if it is not found.
 */
export function findXpathArgumentEnd(source: string, start: number, end: number): number {
    let balance = 1;
    let stringQuote = '';
    let escaped = false;

    for (let index = start; index < end; index += 1) {
        const code = source[index];

        if (stringQuote !== '') {
            if (code === stringQuote) {
                stringQuote = '';
            }

            continue;
        }

        if (code === '"' || code === "'") {
            stringQuote = code;
            escaped = false;
            continue;
        }

        if (escaped) {
            escaped = false;
        } else if (code === '\\') {
            escaped = true;
        } else if (code === '(') {
            balance += 1;
        } else if (code === ')') {
            balance -= 1;
            if (balance === 0) {
                return index;
            }
        }
    }

    return -1;
}

/**
 * Finds the closing parenthesis of a `:xpath()` argument with the rules of
 * the handler that the XPath literal scan replaces.
 *
 * The legacy handler tracked only a double quotation mark and tested a single
 * preceding code unit for an escape. Arguments that are invalid XPath but
 * loaded before must keep loading, e.g. `//div[@a='x]` or
 * `//div[@a="x\""])`.
 *
 * @param source Source string.
 * @param start Offset of the first character after the opening parenthesis.
 * @param end Offset of the end of the argument region.
 *
 * @returns Offset of the closing parenthesis, or `end` if it is not found.
 */
export function findLegacyXpathArgumentEnd(source: string, start: number, end: number): number {
    let balance = 1;
    let inString = false;

    for (let index = start; index < end; index += 1) {
        const code = source[index];
        const escaped = source[index - 1] === '\\';

        if (code === '"' && !escaped) {
            inString = !inString;
        }

        if (inString || escaped) {
            continue;
        }

        if (code === '(') {
            balance += 1;
        } else if (code === ')') {
            balance -= 1;
            if (balance === 0) {
                return index;
            }
        }
    }

    return end;
}

/**
 * Finds the closing parenthesis of a `:xpath()` argument.
 *
 * The XPath 1.0 literal rules are tried first, because they are correct for a
 * well-formed XPath expression. If that scan does not find the closing
 * parenthesis, the legacy handler's rules are tried, so argument shapes that
 * loaded before keep loading (for example `//div[@a="x\""])`).
 *
 * @param source Source string.
 * @param start Offset of the first character after the opening parenthesis.
 * @param end Offset of the end of the argument region.
 *
 * @returns Offset of the closing parenthesis, or `-1` if it is not found.
 */
export function findXPathCloseParenOffset(source: string, start: number, end: number): number {
    const xpathEnd = findXpathArgumentEnd(source, start, end);

    if (xpathEnd >= 0) {
        return xpathEnd;
    }

    const legacyEnd = findLegacyXpathArgumentEnd(source, start, end);

    return legacyEnd < end ? legacyEnd : -1;
}
