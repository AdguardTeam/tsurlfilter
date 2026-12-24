/**
 * @file Regexp literal checks on a character range.
 *
 * The functions need only the text and its bounds, so the structural parser,
 * the AST helpers and code without tokens get the same answer.
 */

import {
    CHAR_BACKSLASH,
    CHAR_CLOSE_SQUARE,
    CHAR_COMMA,
    CHAR_OPEN_SQUARE,
    CHAR_PIPE,
    CHAR_SEMICOLON,
    CHAR_SLASH,
    CHAR_SPACE,
    CHAR_TAB,
} from '../tokenizer/char-codes';

import { REGEXP_FLAGS } from './constants';

/**
 * Checks whether a character is a space or a tab.
 *
 * @param code Character code to check.
 *
 * @returns Whether the character is a space or a tab.
 */
export function isHorizontalWhitespace(code: number): boolean {
    return code === CHAR_SPACE || code === CHAR_TAB;
}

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
 * Tells whether a range is a regexp pattern with optional flags, e.g. `/a/i`.
 *
 * @param source Source text.
 * @param start Inclusive start of the pattern.
 * @param end Exclusive end of the flags.
 *
 * @returns Whether the range without the flags is a regexp pattern, see
 * {@link isRegexPattern}.
 */
export function isRegexPatternWithFlags(source: string, start: number, end: number): boolean {
    let patternEnd = end;
    while (patternEnd > start && REGEXP_FLAGS.has(source[patternEnd - 1])) {
        patternEnd -= 1;
    }

    return isRegexPattern(source, start, patternEnd);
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
 * Checks whether a regexp ends at an offset of a modifier value.
 *
 * A `|` starts the next item of a list, and a `;` starts the options of
 * `$cookie`, e.g. `$cookie=/name/;maxAge=3600`. White space can stand before
 * them, e.g. in `$domain=/a,b/ | example.com`.
 *
 * @param source Source text.
 * @param offset Offset after the regexp and its flags.
 * @param end Exclusive end of the modifier list.
 *
 * @returns Whether the regexp ends at the offset.
 */
export function isRegexValueEnd(source: string, offset: number, end: number): boolean {
    let i = offset;
    while (i < end && isHorizontalWhitespace(source.charCodeAt(i))) {
        i += 1;
    }
    if (i >= end) {
        return true;
    }
    const code = source.charCodeAt(i);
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
    return code === CHAR_COMMA || isHorizontalWhitespace(code);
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
    while (i < end && REGEXP_FLAGS.has(source[i])) {
        i += 1;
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
     * Offset of the closing `/` whose end was checked last.
     */
    private checkedClosing = -1;

    /**
     * Whether the last checked regexp was a step.
     */
    private isCheckedStep = false;

    /**
     * Result of the last check.
     */
    private checkedEnd = -1;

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
            this.checkedClosing = -1;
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
     * Skips the flags after a regexp literal and checks that the value, or its
     * item, ends after them.
     *
     * Many literals can share the same closing `/`, so the last result is kept.
     *
     * @param source Source text.
     * @param closing Offset of the closing `/`.
     * @param end Exclusive end of the search.
     * @param isStep Whether the literal is a step, as in {@link isStepEnd}.
     *
     * @returns Offset after the flags, or `-1` if other text follows them, so
     * the text only looks like a regexp.
     */
    public findLiteralEnd(source: string, closing: number, end: number, isStep: boolean): number {
        if (closing !== this.checkedClosing || isStep !== this.isCheckedStep || end !== this.searchEnd) {
            const flagsEnd = skipRegexFlags(source, closing + 1, end);
            const isEnd = isStep ? isStepEnd(source, flagsEnd, end) : isRegexValueEnd(source, flagsEnd, end);
            this.checkedClosing = closing;
            this.isCheckedStep = isStep;
            this.checkedEnd = isEnd ? flagsEnd : -1;
        }

        return this.checkedEnd;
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

/**
 * Checks whether a `/` after a `|` or white space starts another item of a
 * value, e.g. in `/a/b|/c/`.
 *
 * @param source Source text.
 * @param start Inclusive start of the search.
 * @param end Exclusive end of the value.
 *
 * @returns Whether there is another item.
 */
function hasNextItem(source: string, start: number, end: number): boolean {
    for (let i = start; i < end; i += 1) {
        const code = source.charCodeAt(i);
        if (code === CHAR_BACKSLASH) {
            i += 1;
        } else if (
            (code === CHAR_PIPE || isHorizontalWhitespace(code))
            && i + 1 < end
            && source.charCodeAt(i + 1) === CHAR_SLASH
        ) {
            return true;
        }
    }

    return false;
}

/**
 * Tells whether a modifier value in the standard form is one regexp with
 * optional flags, e.g. `/a/i`.
 *
 * Without the flags, the rules of {@link isRegexPattern} apply. A regexp with
 * more items or options after it is not one regexp, e.g. `/a/|/b/`, `/a/b|/c/`
 * or `/a/;maxAge=1/`.
 *
 * @param source Source text.
 * @param start Inclusive start of the value.
 * @param end Exclusive end of the value.
 *
 * @returns Whether the value is one regexp.
 */
export function isRegexValue(source: string, start: number, end: number): boolean {
    if (source.charCodeAt(start) !== CHAR_SLASH || !isRegexPatternWithFlags(source, start, end)) {
        return false;
    }

    const finder = new RegexLiteralFinder();
    const closing = finder.findClosingSlash(source, start + 1, end);
    const literalEnd = finder.findLiteralEnd(source, closing, end, false);

    // Text such as `/a/b/` has no item after the first `/`
    return literalEnd === end || (literalEnd === -1 && !hasNextItem(source, closing + 1, end));
}
