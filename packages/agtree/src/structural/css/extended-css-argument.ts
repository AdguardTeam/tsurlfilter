/**
 * @file Raw argument scanning for Extended CSS pseudo-classes.
 *
 * Extended CSS arguments are not necessarily valid CSS. A right parenthesis
 * inside a quoted value or a complete regular expression is plain text.
 *
 * The scan allocates only when the argument contains a possible regular
 * expression: {@link findRegexpLiteralEnd} then stores the positions of the
 * structural characters and the results of earlier scans. Without them the
 * scan of repeated literals would not be linear.
 */

import { isExtendedCssPseudoClass, isXpathPseudoClass } from '../../vocabulary/raw-argument-pseudo-classes';
import { type ParserContext, tokenStart } from '../context';

const enum CodePoint {
    Tab = 9,
    LineFeed = 10,
    FormFeed = 12,
    CarriageReturn = 13,
    Space = 32,
    ExclamationMark = 33,
    QuotationMark = 34,
    NumberSign = 35,
    Apostrophe = 39,
    LeftParenthesis = 40,
    RightParenthesis = 41,
    Asterisk = 42,
    PlusSign = 43,
    Comma = 44,
    Hyphen = 45,
    FullStop = 46,
    Solidus = 47,
    Colon = 58,
    SemiColon = 59,
    LessThanSign = 60,
    EqualsSign = 61,
    GreaterThanSign = 62,
    LeftSquareBracket = 91,
    ReverseSolidus = 92,
    RightSquareBracket = 93,
    LeftCurlyBracket = 123,
    RightCurlyBracket = 125,
}

interface StructuralPositions {
    /**
     * Offsets of every unescaped structural character: parentheses, square brackets and solidi.
     */
    all: number[];
    /**
     * Offsets of unescaped `(` characters.
     */
    leftParentheses: number[];
    /**
     * Offsets of unescaped `)` characters.
     */
    rightParentheses: number[];
    /**
     * Offsets of unescaped `[` characters.
     */
    leftSquareBrackets: number[];
    /**
     * Offsets of unescaped `]` characters.
     */
    rightSquareBrackets: number[];
}

interface ScannerCache {
    /**
     * Source text the cached positions were collected from.
     */
    source: string;
    /**
     * Structural character offsets collected for the source.
     */
    positions: StructuralPositions;
    /**
     * Memoized literal scan results, keyed by literal text.
     */
    literalResults: Map<string, number>;
}

const scannerCaches = new WeakMap<ParserContext, ScannerCache>();

/**
 * Tests whether a code point is CSS whitespace.
 *
 * @param code Code point.
 *
 * @returns Whether the code point is whitespace.
 */
function isWhitespace(code: number | undefined): boolean {
    return code === CodePoint.Space
        || code === CodePoint.Tab
        || code === CodePoint.LineFeed
        || code === CodePoint.FormFeed
        || code === CodePoint.CarriageReturn;
}

/**
 * Tests whether a code point can occur in a CSS identifier.
 *
 * @param code Code point.
 *
 * @returns Whether the code point is an identifier code point.
 */
function isIdentCodePoint(code: number | undefined): boolean {
    if (code === undefined) {
        return false;
    }

    return code === CodePoint.Hyphen
        || code === 95
        || code >= 128
        || (code >= 48 && code <= 57)
        || (code >= 65 && code <= 90)
        || (code >= 97 && code <= 122);
}

/**
 * Tests whether an opening parenthesis follows a pseudo-class name.
 *
 * @param source Source string.
 * @param index Opening parenthesis offset.
 *
 * @returns Whether the parenthesis opens a pseudo-class function.
 */
function isPseudoClassFunctionOpening(source: string, index: number): boolean {
    let nameIndex = index - 1;

    if (!isIdentCodePoint(source.charCodeAt(nameIndex))) {
        return false;
    }

    while (nameIndex >= 0 && isIdentCodePoint(source.charCodeAt(nameIndex))) {
        nameIndex -= 1;
    }

    return source.charCodeAt(nameIndex) === CodePoint.Colon;
}

/**
 * Collects structural code points and initializes the cache for a source.
 *
 * @param ctx Parser context.
 *
 * @returns Source-specific scanner cache.
 */
function getScannerCache(ctx: ParserContext): ScannerCache {
    const cached = scannerCaches.get(ctx);
    if (cached?.source === ctx.source) {
        return cached;
    }

    const positions: StructuralPositions = {
        all: [],
        leftParentheses: [],
        rightParentheses: [],
        leftSquareBrackets: [],
        rightSquareBrackets: [],
    };

    let escaped = false;
    for (let index = 0; index < ctx.source.length; index += 1) {
        const code = ctx.source.charCodeAt(index);

        if (escaped) {
            escaped = false;
            continue;
        }

        if (code === CodePoint.ReverseSolidus) {
            escaped = true;
            continue;
        }

        switch (code) {
            case CodePoint.LeftParenthesis:
                positions.all.push(index);
                positions.leftParentheses.push(index);
                break;
            case CodePoint.RightParenthesis:
                positions.all.push(index);
                positions.rightParentheses.push(index);
                break;
            case CodePoint.LeftSquareBracket:
                positions.all.push(index);
                positions.leftSquareBrackets.push(index);
                break;
            case CodePoint.RightSquareBracket:
                positions.all.push(index);
                positions.rightSquareBrackets.push(index);
                break;
            case CodePoint.Solidus:
                positions.all.push(index);
                break;
            default:
                break;
        }
    }

    const cache: ScannerCache = {
        source: ctx.source,
        positions,
        literalResults: new Map(),
    };
    scannerCaches.set(ctx, cache);
    return cache;
}

/**
 * Finds the first sorted position that is not less than an offset.
 *
 * @param positions Sorted positions.
 * @param index Offset to start from.
 *
 * @returns Matching position, or `-1`.
 */
function findNextPosition(positions: number[], index: number): number {
    let low = 0;
    let high = positions.length;

    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (positions[middle] < index) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }

    return low < positions.length ? positions[low] : -1;
}

/**
 * Returns the earliest existing position.
 *
 * @param first First position, or `-1`.
 * @param second Second position, or `-1`.
 *
 * @returns Earliest position, or `-1`.
 */
function findEarliestPosition(first: number, second: number): number {
    if (first < 0) {
        return second;
    }
    if (second < 0) {
        return first;
    }
    return Math.min(first, second);
}

/**
 * Finds the next code point that can change a regular expression scan.
 *
 * @param positions Structural positions.
 * @param index Offset to start from.
 * @param inClass Whether the scan is inside a character class.
 * @param classHasParenthesis Whether the class contains a right parenthesis.
 *
 * @returns Next position, or `-1`.
 */
function findNextInspectablePosition(
    positions: StructuralPositions,
    index: number,
    inClass: boolean,
    classHasParenthesis: boolean,
): number {
    if (!inClass) {
        return findNextPosition(positions.all, index);
    }

    if (!classHasParenthesis) {
        return findEarliestPosition(
            findNextPosition(positions.rightSquareBrackets, index),
            findNextPosition(positions.rightParentheses, index),
        );
    }

    return findEarliestPosition(
        findEarliestPosition(
            findNextPosition(positions.rightSquareBrackets, index),
            findNextPosition(positions.leftParentheses, index),
        ),
        findNextPosition(positions.leftSquareBrackets, index),
    );
}

/**
 * Finds the closing solidus of a complete regular expression literal.
 *
 * Parentheses outside character classes must balance. A right parenthesis in
 * a character class is text unless later tokens resemble a following selector.
 *
 * @param ctx Parser context.
 * @param start Opening solidus offset.
 * @param limit Exclusive source limit.
 *
 * @returns Closing solidus offset, or `-1` for an incomplete literal.
 */
function findRegexpLiteralEnd(ctx: ParserContext, start: number, limit: number): number {
    const cache = getScannerCache(ctx);
    const { source, positions, literalResults } = cache;

    let index = start + 1;
    let end = -1;
    let inClass = false;
    let classHasParenthesis = false;
    let depth = 0;
    const visitedStates: string[] = [];

    while (index < limit) {
        const nextIndex = findNextInspectablePosition(positions, index, inClass, classHasParenthesis);
        if (nextIndex < 0 || nextIndex >= limit) {
            break;
        }

        index = nextIndex + 1;
        const stateKey = `${nextIndex}:${inClass ? 1 : 0}:${classHasParenthesis ? 1 : 0}:${depth}:${limit}`;
        const cached = literalResults.get(stateKey);
        if (cached !== undefined) {
            end = cached;
            break;
        }
        visitedStates.push(stateKey);

        const code = source.charCodeAt(nextIndex);
        if (inClass) {
            if (code === CodePoint.RightSquareBracket) {
                inClass = false;
                classHasParenthesis = false;
            } else if (code === CodePoint.RightParenthesis) {
                classHasParenthesis = true;
            } else if (classHasParenthesis
                && ((code === CodePoint.LeftParenthesis && isPseudoClassFunctionOpening(source, nextIndex))
                    || (code === CodePoint.LeftSquareBracket
                        && source.charCodeAt(nextIndex - 1) !== CodePoint.RightParenthesis))) {
                break;
            }
            continue;
        }

        if (code === CodePoint.LeftSquareBracket) {
            if (findNextPosition(positions.rightSquareBrackets, nextIndex + 1) < 0) {
                break;
            }
            inClass = true;
            classHasParenthesis = false;
        } else if (code === CodePoint.LeftParenthesis) {
            depth += 1;
        } else if (code === CodePoint.RightParenthesis) {
            if (depth === 0) {
                break;
            }
            depth -= 1;
        } else if (code === CodePoint.Solidus) {
            end = depth === 0 ? nextIndex : -1;
            break;
        }
    }

    for (const stateKey of visitedStates) {
        literalResults.set(stateKey, end);
    }

    return end;
}

/**
 * Tests whether a token starts a pseudo-class function argument.
 *
 * @param source Source string.
 * @param index Token offset.
 *
 * @returns Whether the token starts a pseudo-class function argument.
 */
function isFunctionArgumentStart(source: string, index: number): boolean {
    let previousIndex = index - 1;
    while (previousIndex >= 0 && isWhitespace(source.charCodeAt(previousIndex))) {
        previousIndex -= 1;
    }

    return source.charCodeAt(previousIndex) === CodePoint.LeftParenthesis
        && isPseudoClassFunctionOpening(source, previousIndex);
}

/**
 * Tests whether a token follows any opening parenthesis.
 *
 * @param source Source string.
 * @param index Token offset.
 *
 * @returns Whether the token starts a parenthesized argument.
 */
function isParenthesisArgumentStart(source: string, index: number): boolean {
    let previousIndex = index - 1;
    while (previousIndex >= 0 && isWhitespace(source.charCodeAt(previousIndex))) {
        previousIndex -= 1;
    }

    return source.charCodeAt(previousIndex) === CodePoint.LeftParenthesis;
}

/**
 * Tests whether a solidus can open a regular expression literal.
 *
 * @param source Source string.
 * @param index Solidus offset.
 *
 * @returns Whether the solidus can open a regular expression.
 */
function isRegexpLiteralStart(source: string, index: number): boolean {
    let previousIndex = index - 1;
    while (previousIndex >= 0 && isWhitespace(source.charCodeAt(previousIndex))) {
        previousIndex -= 1;
    }

    return source.charCodeAt(previousIndex) === CodePoint.Colon
        || isFunctionArgumentStart(source, index);
}

/**
 * Tests whether a quote opens a quoted value instead of plain text.
 *
 * @param source Source string.
 * @param index Quote offset.
 *
 * @returns Whether the quote opens a value.
 */
function isQuotedValueStart(source: string, index: number): boolean {
    let previousIndex = index - 1;
    while (previousIndex >= 0 && isWhitespace(source.charCodeAt(previousIndex))) {
        previousIndex -= 1;
    }

    const previous = source.charCodeAt(previousIndex);
    return previous === CodePoint.Colon
        || previous === CodePoint.Comma
        || previous === CodePoint.EqualsSign;
}

/**
 * Finds the first unescaped matching quote, skipping complete regexps.
 *
 * @param ctx Parser context.
 * @param start Opening quote offset.
 * @param limit Exclusive source limit.
 *
 * @returns Matching quote offset, or `-1`.
 */
function findQuoteIndex(ctx: ParserContext, start: number, limit: number): number {
    const { source } = ctx;
    const quote = source.charCodeAt(start);
    let escaped = false;

    for (let index = start + 1; index < limit; index += 1) {
        const code = source.charCodeAt(index);
        if (escaped) {
            escaped = false;
            continue;
        }
        if (code === CodePoint.ReverseSolidus) {
            escaped = true;
            continue;
        }
        if (code === quote) {
            return index;
        }
        if (code === CodePoint.Solidus && isRegexpLiteralStart(source, index)) {
            const literalEnd = findRegexpLiteralEnd(ctx, index, limit);
            if (literalEnd >= 0) {
                index = literalEnd;
            }
        }
    }

    return -1;
}

/**
 * Tests whether a closing quote completes a value.
 *
 * @param source Source string.
 * @param index Closing quote offset.
 * @param limit Exclusive source limit.
 *
 * @returns Whether the value is complete.
 */
function isCompleteValueEnd(source: string, index: number, limit: number): boolean {
    let nextIndex = index + 1;
    while (nextIndex < limit && isWhitespace(source.charCodeAt(nextIndex))) {
        nextIndex += 1;
    }

    const next = nextIndex < limit ? source.charCodeAt(nextIndex) : undefined;
    return next === undefined
        || next === CodePoint.Comma
        || next === CodePoint.SemiColon
        || next === CodePoint.RightParenthesis
        || next === CodePoint.RightSquareBracket
        || next === CodePoint.RightCurlyBracket
        || next === CodePoint.ExclamationMark;
}

/**
 * Finds the closing quote of a complete value.
 *
 * @param ctx Parser context.
 * @param start Opening quote offset.
 * @param limit Exclusive source limit.
 *
 * @returns Closing quote offset, or `-1`.
 */
function findCompleteValueEnd(ctx: ParserContext, start: number, limit: number): number {
    const end = findQuoteIndex(ctx, start, limit);
    return end >= 0 && isCompleteValueEnd(ctx.source, end, limit) ? end : -1;
}

/**
 * Tests whether a selector starts after a separator.
 *
 * @param source Source string.
 * @param index Candidate offset.
 * @param end Candidate quote offset.
 * @param limit Exclusive source limit.
 *
 * @returns Whether a selector starts at the offset.
 */
function isSelectorStart(source: string, index: number, end: number, limit: number): boolean {
    if (index >= end) {
        return false;
    }

    const code = source.charCodeAt(index);
    if (code === CodePoint.LeftSquareBracket
        || code === CodePoint.FullStop
        || code === CodePoint.NumberSign
        || code === CodePoint.Asterisk
        || code === CodePoint.GreaterThanSign
        || code === CodePoint.PlusSign) {
        return true;
    }
    if (code === CodePoint.Colon) {
        return isIdentCodePoint(source.charCodeAt(index + 1));
    }
    if (!isIdentCodePoint(code)) {
        return false;
    }

    let nameEnd = index;
    while (nameEnd < limit && isIdentCodePoint(source.charCodeAt(nameEnd))) {
        nameEnd += 1;
    }
    if (nameEnd >= end) {
        return false;
    }

    const after = source.charCodeAt(nameEnd);
    return after === CodePoint.Colon
        || after === CodePoint.LeftSquareBracket
        || after === CodePoint.FullStop
        || after === CodePoint.NumberSign
        || after === CodePoint.Asterisk
        || after === CodePoint.GreaterThanSign
        || after === CodePoint.PlusSign
        || after === CodePoint.Comma
        || after === CodePoint.RightParenthesis
        || after === CodePoint.LeftCurlyBracket
        || after === CodePoint.RightCurlyBracket
        || after === CodePoint.SemiColon
        || after === CodePoint.ExclamationMark;
}

/**
 * Tests whether a colon starts a later pseudo-class function.
 *
 * @param source Source string.
 * @param index Colon offset.
 * @param limit Exclusive source limit.
 *
 * @returns Whether a pseudo-class function starts at the colon.
 */
function isPseudoClassFunctionStart(source: string, index: number, limit: number): boolean {
    if (!isIdentCodePoint(source.charCodeAt(index + 1))) {
        return false;
    }

    let nameEnd = index + 1;
    while (nameEnd < limit && isIdentCodePoint(source.charCodeAt(nameEnd))) {
        nameEnd += 1;
    }

    return source.charCodeAt(nameEnd) === CodePoint.LeftParenthesis
        && isPseudoClassFunctionOpening(source, nameEnd);
}

/**
 * Tests whether a right parenthesis is followed by a structural boundary.
 *
 * @param source Source string.
 * @param index Right parenthesis offset.
 * @param end Candidate quote offset.
 * @param limit Exclusive source limit.
 *
 * @returns Whether a later selector or declaration block follows.
 */
function hasBoundaryAfterParenthesis(source: string, index: number, end: number, limit: number): boolean {
    let nextIndex = index + 1;
    while (nextIndex < end && isWhitespace(source.charCodeAt(nextIndex))) {
        nextIndex += 1;
    }

    const next = nextIndex < limit ? source.charCodeAt(nextIndex) : undefined;
    if (next === CodePoint.LeftCurlyBracket) {
        return true;
    }
    if (next === CodePoint.Comma) {
        nextIndex += 1;
        while (nextIndex < end && isWhitespace(source.charCodeAt(nextIndex))) {
            nextIndex += 1;
        }
        return isSelectorStart(source, nextIndex, end, limit);
    }
    if (next === CodePoint.Colon) {
        return isPseudoClassFunctionStart(source, nextIndex, limit);
    }
    return false;
}

/**
 * Tests whether an argument-closing parenthesis occurs between two quotes.
 *
 * @param ctx Parser context.
 * @param start Opening quote offset.
 * @param end Candidate closing quote offset.
 * @param limit Exclusive source limit.
 *
 * @returns Whether an argument boundary occurs between the quotes.
 */
function hasArgumentEndBetween(ctx: ParserContext, start: number, end: number, limit: number): boolean {
    const { source } = ctx;
    let escaped = false;

    for (let index = start + 1; index < end; index += 1) {
        const code = source.charCodeAt(index);
        if (escaped) {
            escaped = false;
            continue;
        }
        if (code === CodePoint.ReverseSolidus) {
            escaped = true;
            continue;
        }
        if (code === CodePoint.Solidus && isRegexpLiteralStart(source, index)) {
            const literalEnd = findRegexpLiteralEnd(ctx, index, limit);
            if (literalEnd >= 0) {
                index = literalEnd;
                continue;
            }
        }
        if (code === CodePoint.RightParenthesis && hasBoundaryAfterParenthesis(source, index, end, limit)) {
            return true;
        }
    }

    return false;
}

/**
 * Finds the closing quote of a value without pairing later selector quotes.
 *
 * @param ctx Parser context.
 * @param start Opening quote offset.
 * @param limit Exclusive source limit.
 *
 * @returns Closing quote offset, or `-1`.
 */
function findQuoteEnd(ctx: ParserContext, start: number, limit: number): number {
    const { source } = ctx;
    const end = findQuoteIndex(ctx, start, limit);
    if (end < 0) {
        return -1;
    }

    if ((isQuotedValueStart(source, end)
        || isFunctionArgumentStart(source, end)
        || isParenthesisArgumentStart(source, end))
        && findCompleteValueEnd(ctx, end, limit) >= 0) {
        return -1;
    }

    if (isIdentCodePoint(source.charCodeAt(end + 1))) {
        return -1;
    }

    if (hasArgumentEndBetween(ctx, start, end, limit)) {
        return -1;
    }

    return end;
}

/**
 * Finds the closing parenthesis of an Extended CSS pseudo-class argument.
 *
 * @param ctx Parser context.
 * @param start Offset of the first character after the opening parenthesis.
 * @param limit Exclusive source limit.
 *
 * @returns Closing parenthesis offset, or `-1` if it is missing.
 */
export function findExtendedCssCloseParenOffset(ctx: ParserContext, start: number, limit: number): number {
    const { source } = ctx;
    let depth = 0;
    let escaped = false;

    for (let index = start; index < limit; index += 1) {
        const code = source.charCodeAt(index);
        if (escaped) {
            escaped = false;
            continue;
        }
        if (code === CodePoint.ReverseSolidus) {
            escaped = true;
            continue;
        }

        if ((code === CodePoint.Apostrophe || code === CodePoint.QuotationMark)
            && isQuotedValueStart(source, index)) {
            const quoteEnd = findQuoteEnd(ctx, index, limit);
            if (quoteEnd >= 0) {
                index = quoteEnd;
                continue;
            }
        }

        if (code === CodePoint.Solidus && isRegexpLiteralStart(source, index)) {
            const literalEnd = findRegexpLiteralEnd(ctx, index, limit);
            if (literalEnd >= 0) {
                index = literalEnd;
                continue;
            }
        }

        if (code === CodePoint.LeftParenthesis) {
            depth += 1;
        } else if (code === CodePoint.RightParenthesis) {
            if (depth === 0) {
                return index;
            }
            depth -= 1;
        }
    }

    return -1;
}

/**
 * Checks whether an opening parenthesis follows the name of an Extended CSS
 * pseudo-class whose argument is not CSS, e.g. in `:xpath(//*[@id])`.
 *
 * @param source Source string.
 * @param openParen Offset of the opening parenthesis.
 *
 * @returns Whether the argument is not CSS.
 */
export function isExtendedCssCall(source: string, openParen: number): boolean {
    let nameStart = openParen;
    while (nameStart > 0 && isIdentCodePoint(source.charCodeAt(nameStart - 1))) {
        nameStart -= 1;
    }

    return source.charCodeAt(nameStart - 1) === CodePoint.Colon
        && isExtendedCssPseudoClass(source, nameStart, openParen);
}

/**
 * Finds the closing parenthesis of a generic Extended CSS function nested in
 * a standard pseudo-class. Quoted arguments and `:xpath()` keep CSS and XPath
 * scanning respectively.
 *
 * @param ctx Parser context.
 * @param openParen Offset of the nested opening parenthesis.
 * @param limit Exclusive source limit.
 *
 * @returns Closing parenthesis offset, `-1` if it is missing, or `null` when
 * the function does not use generic Extended CSS scanning.
 */
export function findNestedExtCssCloseParenOffset(
    ctx: ParserContext,
    openParen: number,
    limit: number,
): number | null {
    const { source } = ctx;
    let nameStart = openParen;
    while (nameStart > 0 && isIdentCodePoint(source.charCodeAt(nameStart - 1))) {
        nameStart -= 1;
    }

    if (nameStart === openParen || source.charCodeAt(nameStart - 1) !== CodePoint.Colon) {
        return null;
    }

    if (!isExtendedCssPseudoClass(source, nameStart, openParen)
        || isXpathPseudoClass(source, nameStart, openParen)) {
        return null;
    }

    let argumentStart = openParen + 1;
    while (argumentStart < limit && isWhitespace(source.charCodeAt(argumentStart))) {
        argumentStart += 1;
    }

    const first = source.charCodeAt(argumentStart);
    if (first === CodePoint.Apostrophe || first === CodePoint.QuotationMark) {
        return null;
    }

    return findExtendedCssCloseParenOffset(ctx, openParen + 1, limit);
}

/**
 * The parenthesis does not start a raw Extended CSS argument.
 */
export const NOT_RAW_ARGUMENT = -1;

/**
 * The raw Extended CSS argument has no closing parenthesis.
 */
export const UNCLOSED_RAW_ARGUMENT = -2;

/**
 * Finds the end of a raw Extended CSS argument, such as `(it's)` in
 * `:has-text(it's)`. Quotes, brackets and braces inside it are plain text, so
 * callers skip the whole argument.
 *
 * The source text is read only for an opening parenthesis.
 *
 * @param ctx Parser context.
 * @param openParenTi Token index of the opening parenthesis.
 * @param endTi Exclusive end.
 *
 * @returns Token index of the closing parenthesis, {@link NOT_RAW_ARGUMENT},
 * or {@link UNCLOSED_RAW_ARGUMENT}.
 */
export function findRawArgumentEnd(ctx: ParserContext, openParenTi: number, endTi: number): number {
    const closeOffset = findNestedExtCssCloseParenOffset(ctx, tokenStart(ctx, openParenTi), ctx.ends[endTi - 1]);
    if (closeOffset === null) {
        return NOT_RAW_ARGUMENT;
    }
    if (closeOffset < 0) {
        return UNCLOSED_RAW_ARGUMENT;
    }

    for (let ti = openParenTi + 1; ti < endTi; ti += 1) {
        if (tokenStart(ctx, ti) === closeOffset) {
            return ti;
        }
    }

    return UNCLOSED_RAW_ARGUMENT;
}
