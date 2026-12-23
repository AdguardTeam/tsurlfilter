/**
 * @file Regexp literal checks on a character range.
 *
 * The functions need only the text and its bounds, so the structural parser,
 * the AST helpers and code without tokens get the same answer.
 */

const CHAR_TAB = 0x09;
const CHAR_SPACE = 0x20;
const CHAR_COMMA = 0x2c;
const CHAR_SLASH = 0x2f;
const CHAR_SEMICOLON = 0x3b;
const CHAR_BACKSLASH = 0x5c;
const CHAR_OPEN_SQUARE = 0x5b;
const CHAR_CLOSE_SQUARE = 0x5d;
const CHAR_PIPE = 0x7c;

/**
 * Tells whether a range is a regexp pattern: it starts and ends with an
 * unescaped `/` and has at least one character between them. Flags are not
 * allowed.
 *
 * The regexp itself is not validated. An odd number of backslashes before the
 * last `/` escapes it, so `/a\/` is not a regexp pattern and `/a\\/` is.
 *
 * @param source Source text.
 * @param start Inclusive start of the pattern.
 * @param end Exclusive end of the pattern.
 *
 * @returns Whether the range is a regexp pattern.
 */
export function isRegexPattern(source: string, start = 0, end = source.length): boolean {
    if (
        end - start < 3
        || source.charCodeAt(start) !== CHAR_SLASH
        || source.charCodeAt(end - 1) !== CHAR_SLASH
    ) {
        return false;
    }

    let firstBackslash = end - 1;
    while (firstBackslash > start && source.charCodeAt(firstBackslash - 1) === CHAR_BACKSLASH) {
        firstBackslash -= 1;
    }

    return (end - 1 - firstBackslash) % 2 === 0;
}

/**
 * Finds the first unescaped `/`.
 *
 * @param source Source text.
 * @param start Inclusive start of the search.
 * @param end Exclusive end of the search.
 *
 * @returns Offset of the `/`, or `-1` if there is none.
 */
export function findUnescapedSlash(source: string, start: number, end: number): number {
    for (let i = start; i < end; i += 1) {
        const code = source.charCodeAt(i);
        if (code === CHAR_BACKSLASH) {
            i += 1;
        } else if (code === CHAR_SLASH) {
            return i;
        }
    }

    return -1;
}

/**
 * Checks whether a character can follow a regexp in a modifier value.
 *
 * A `|` starts the next item of a list, and a `;` starts the options of
 * `$cookie`, e.g. `$cookie=/name/;maxAge=3600`.
 *
 * @param source Source text.
 * @param offset Offset after the regexp and its flags.
 * @param end Exclusive end of the modifier list.
 *
 * @returns Whether the regexp ends at the offset.
 */
export function isRegexValueEnd(source: string, offset: number, end: number): boolean {
    if (offset >= end) {
        return true;
    }
    const code = source.charCodeAt(offset);
    return code === CHAR_COMMA || code === CHAR_PIPE || code === CHAR_SEMICOLON;
}

/**
 * Checks whether a character can follow a regexp in a value with steps, e.g.
 * `$urlskip=/a/ +https`.
 *
 * @param source Source text.
 * @param offset Offset after the regexp and its flags.
 * @param end Exclusive end of the modifier list.
 *
 * @returns Whether the step ends at the offset.
 */
export function isStepEnd(source: string, offset: number, end: number): boolean {
    if (offset >= end) {
        return true;
    }
    const code = source.charCodeAt(offset);
    return code === CHAR_COMMA || code === CHAR_SPACE || code === CHAR_TAB;
}

/**
 * Skips the flags after a regexp literal.
 *
 * Only the letters of the JavaScript regexp flags are skipped.
 *
 * @param source Source text.
 * @param start Offset after the closing `/`.
 * @param end Exclusive end of the search.
 *
 * @returns Offset after the last flag, or `start` if there are no flags.
 */
export function skipRegexFlags(source: string, start: number, end: number): number {
    let i = start;
    while (i < end) {
        switch (source.charCodeAt(i)) {
            case 0x64: // d
            case 0x67: // g
            case 0x69: // i
            case 0x6d: // m
            case 0x73: // s
            case 0x75: // u
            case 0x76: // v
            case 0x79: // y
                i += 1;
                break;
            default:
                return i;
        }
    }

    return i;
}

/**
 * Finds the end of the regexp literals of a rule.
 *
 * A `/` in a character class does not close a literal, e.g. in `/a[/]b/`. If the
 * class is never closed, the first unescaped `/` closes the literal.
 *
 * The end of a class can be far away. All literals that open a class before that
 * place share the same end, so the finder keeps it. This way many literals with
 * an unclosed class are read only once.
 *
 * The literals of a text must be searched in ascending order.
 */
export class RegexLiteralFinder {
    /**
     * Exclusive end of the searches that the kept result belongs to.
     */
    private searchEnd = -1;

    /**
     * Offset of the first `/` outside of a character class, or `-1` if there
     * is none. Valid for every class that opens before it.
     */
    private classClosing = -1;

    /**
     * Whether `classClosing` is known.
     */
    private isClassClosingKnown = false;

    /**
     * Start of the flags that were read last.
     */
    private flagsStart = -1;

    /**
     * End of the flags that were read last.
     */
    private flagsEnd = -1;

    /**
     * Forgets the previous text.
     */
    public reset(): void {
        this.searchEnd = -1;
    }

    /**
     * Finds the `/` that closes a regexp literal.
     *
     * @param source Source text.
     * @param start Offset after the opening `/`.
     * @param end Exclusive end of the search.
     *
     * @returns Offset of the closing `/`, or `-1` if there is none.
     */
    public findClosingSlash(source: string, start: number, end: number): number {
        if (end !== this.searchEnd) {
            this.searchEnd = end;
            this.isClassClosingKnown = false;
            this.flagsStart = -1;
        }

        for (let i = start; i < end; i += 1) {
            const code = source.charCodeAt(i);
            if (code === CHAR_BACKSLASH) {
                i += 1;
            } else if (code === CHAR_SLASH) {
                return i;
            } else if (code === CHAR_OPEN_SQUARE) {
                if (!this.isClassClosingKnown || (this.classClosing !== -1 && this.classClosing < i)) {
                    this.classClosing = RegexLiteralFinder.findSlashAfterClass(source, i, end);
                    this.isClassClosingKnown = true;
                }
                return this.classClosing === -1 ? findUnescapedSlash(source, i, end) : this.classClosing;
            }
        }

        return -1;
    }

    /**
     * Skips the flags after a regexp literal, as {@link skipRegexFlags}.
     *
     * @param source Source text.
     * @param start Offset after the closing `/`.
     * @param end Exclusive end of the search.
     *
     * @returns Offset after the last flag, or `start` if there are no flags.
     */
    public skipFlags(source: string, start: number, end: number): number {
        if (start !== this.flagsStart || end !== this.searchEnd) {
            this.flagsStart = start;
            this.flagsEnd = skipRegexFlags(source, start, end);
        }
        return this.flagsEnd;
    }

    /**
     * Finds the first `/` that is not in a character class.
     *
     * @param source Source text.
     * @param start Offset of a `[` that opens a class.
     * @param end Exclusive end of the search.
     *
     * @returns Offset of the `/`, or `-1` if there is none.
     */
    private static findSlashAfterClass(source: string, start: number, end: number): number {
        let isInClass = false;

        for (let i = start; i < end; i += 1) {
            const code = source.charCodeAt(i);
            if (code === CHAR_BACKSLASH) {
                i += 1;
            } else if (code === CHAR_OPEN_SQUARE) {
                isInClass = true;
            } else if (code === CHAR_CLOSE_SQUARE) {
                isInClass = false;
            } else if (code === CHAR_SLASH && !isInClass) {
                return i;
            }
        }

        return -1;
    }
}
