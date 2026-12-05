/**
 * @file Custom tokenizing logic for Extended CSS's pseudo-classes
 */

import { type TokenizerContext } from '../../common/context';
import { CodePoint } from '../../common/enums/code-points';
import { TokenType } from '../../common/enums/token-types';
import { type TokenizerContextFunction } from '../../common/types/function-prototypes';
import { isIdentCodePoint, isWhitespace } from '../definitions';

/**
 * Checks whether the opening parenthesis at the given index starts a pseudo-class
 * function, e.g. `:has-text(`.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the opening parenthesis relative to the argument start.
 *
 * @returns `true` if the parenthesis follows a pseudo-class name, `false` otherwise.
 */
const isPseudoClassFunctionOpening = (context: TokenizerContext, index: number): boolean => {
    let nameIndex = index - 1;

    if (!isIdentCodePoint(context.getRelativeCode(nameIndex))) {
        return false;
    }

    while (nameIndex >= 0 && isIdentCodePoint(context.getRelativeCode(nameIndex))) {
        nameIndex -= 1;
    }

    return context.getRelativeCode(nameIndex) === CodePoint.Colon;
};

/**
 * Positions of the code points that can change the state of a regexp literal scan.
 *
 * Every list is sorted in ascending order, and every position is absolute.
 */
interface StructuralPositions {
    /**
     * Positions of all structural code points
     */
    all: number[];

    /**
     * Positions of unescaped opening parentheses
     */
    leftParentheses: number[];

    /**
     * Positions of unescaped closing parentheses
     */
    rightParentheses: number[];

    /**
     * Positions of unescaped opening square brackets
     */
    leftSquareBrackets: number[];

    /**
     * Positions of unescaped closing square brackets
     */
    rightSquareBrackets: number[];
}

/**
 * Caches the structural code points of the source for each tokenizer context.
 *
 * The positions do not depend on the argument, so they are collected once per source
 * instead of once per pseudo-class argument. An escaped code point is not structural,
 * so the lists are valid for a scan that starts at any unescaped code point.
 */
const structuralPositionsCache = new WeakMap<TokenizerContext, StructuralPositions>();

/**
 * Collects the positions of the structural code points of the source.
 *
 * @param context Reference to the tokenizer context instance.
 *
 * @returns Positions of the structural code points of the source.
 */
const getStructuralPositions = (context: TokenizerContext): StructuralPositions => {
    const cached = structuralPositionsCache.get(context);

    if (cached !== undefined) {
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

    for (let index = 0; index < context.length; index += 1) {
        const code = context.getRelativeCode(index - context.offset);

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

    structuralPositionsCache.set(context, positions);

    return positions;
};

/**
 * Returns the first position of a sorted list that is not less than the given index.
 *
 * @param positions Sorted positions.
 * @param index Index to start from.
 *
 * @returns The first position that is not less than the index, or `-1` if the list has
 * none.
 */
const findNextPosition = (positions: number[], index: number): number => {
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
};

/**
 * Returns the smallest of the given positions, ignoring the missing ones.
 *
 * @param first First position, or `-1` if it is missing.
 * @param second Second position, or `-1` if it is missing.
 *
 * @returns The smallest of the given positions, or `-1` if both are missing.
 */
const findEarliestPosition = (first: number, second: number): number => {
    if (first < 0) {
        return second;
    }

    if (second < 0) {
        return first;
    }

    return first < second ? first : second;
};

/**
 * Returns the index of the next code point that the regexp literal scan must inspect.
 *
 * Outside a character class the scan inspects brackets, parentheses and soliduses.
 * Inside a class it inspects only the right parenthesis and the right square bracket
 * that closes the class, and after a right parenthesis also opening parentheses and
 * square brackets, because they can show that the class spans the rest of the selector.
 *
 * @param structure Positions of the structural code points of the source.
 * @param index Absolute index to start from.
 * @param inClass Whether the scan is inside a character class.
 * @param classHasParenthesis Whether the current class already has a right parenthesis.
 *
 * @returns Absolute index of the next code point to inspect, or `-1` if there is none.
 */
const findNextInspectablePosition = (
    structure: StructuralPositions,
    index: number,
    inClass: boolean,
    classHasParenthesis: boolean,
): number => {
    if (!inClass) {
        return findNextPosition(structure.all, index);
    }

    if (!classHasParenthesis) {
        return findEarliestPosition(
            findNextPosition(structure.rightSquareBrackets, index),
            findNextPosition(structure.rightParentheses, index),
        );
    }

    return findEarliestPosition(
        findEarliestPosition(
            findNextPosition(structure.rightSquareBrackets, index),
            findNextPosition(structure.leftParentheses, index),
        ),
        findNextPosition(structure.leftSquareBrackets, index),
    );
};

/**
 * Results of the regexp literal scans, keyed by the tokenizer context.
 *
 * A scan is deterministic for its position and its state, so a result that was found
 * for one state is valid for every later scan that reaches the same state. Positions and
 * results are absolute, and every caller scans up to the end of the source.
 */
const literalScanCache = new WeakMap<TokenizerContext, Map<number, Map<number, number>>>();

/**
 * Returns the result map of the regexp literal scans of the source.
 *
 * @param context Reference to the tokenizer context instance.
 *
 * @returns Absolute result of each completed scan, keyed by the scan state.
 */
const getLiteralScanResults = (context: TokenizerContext): Map<number, Map<number, number>> => {
    let results = literalScanCache.get(context);

    if (results === undefined) {
        results = new Map();
        literalScanCache.set(context, results);
    }

    return results;
};

/**
 * Builds the outer key of the state of a regexp literal scan.
 *
 * @param index Absolute index of the next code point to inspect.
 * @param inClass Whether the scan is inside a character class.
 * @param classHasParenthesis Whether the current class already has a right parenthesis.
 *
 * @returns Key of the scan state that does not depend on the parenthesis depth.
 */
const getLiteralScanIndexKey = (
    index: number,
    inClass: boolean,
    classHasParenthesis: boolean,
): number => index * 4 + (inClass ? 2 : 0) + (classHasParenthesis ? 1 : 0);

/**
 * Finds the closing solidus of a regexp literal, if the literal is complete and its
 * character classes are unambiguous.
 *
 * The scan starts right after the opening solidus and stops at the first unescaped
 * solidus outside a character class. Escapes are read in pairs, so a solidus or a
 * square bracket preceded by an odd number of reverse solidi is plain text. Parentheses
 * outside character classes must be balanced, as in a valid regexp; otherwise the
 * solidus is treated as plain text.
 *
 * A right parenthesis inside a character class is treated as literal text, unless the
 * rest of the class looks like the following selector. That is the case when, after the
 * parenthesis, an opening parenthesis starts a pseudo-class function, e.g.
 * `:has-text(/foo[bar):has-text(]/)`, or an opening square bracket has anything but the
 * parenthesis right before it, e.g. `:has-text(/foo[bar) + a[href="/x]y/"])`. In these
 * examples the `)` closes the pseudo-class, and the later brackets and the solidus must
 * not make the argument a regexp. A bracket that immediately follows the parenthesis,
 * as in `:has-text(/[)[]/)`, stays a part of the class.
 *
 * A character class that has no closing square bracket in the rest of the source makes
 * the literal incomplete. Such a literal is rejected as soon as the class opens instead
 * of scanning the rest of the source for every opener.
 *
 * The scan jumps from one structural code point to the next, so it does not read plain
 * text and the content of a class that has no parenthesis. It also reuses the result of
 * an earlier scan that reached the same state, so a long argument with many literal
 * openers stays linear.
 *
 * @param context Reference to the tokenizer context instance.
 * @param start Index of the opening solidus relative to the argument start.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns Index of the closing solidus relative to the argument start, or `-1` if the
 * solidus does not open a complete regexp literal.
 */
const findRegexpLiteralEnd = (
    context: TokenizerContext,
    start: number,
    limit: number,
): number => {
    const structure = getStructuralPositions(context);
    const absoluteLimit = context.offset + limit;
    const scanResults = getLiteralScanResults(context);

    let absoluteIndex = context.offset + start + 1;
    let absoluteEnd = -1;
    let inClass = false;
    let classHasParenthesis = false;
    let depth = 0;
    let visitedStates: Array<[number, number]> | undefined;

    while (absoluteIndex < absoluteLimit) {
        const nextIndex = findNextInspectablePosition(structure, absoluteIndex, inClass, classHasParenthesis);

        if (nextIndex < 0 || nextIndex >= absoluteLimit) {
            break;
        }

        absoluteIndex = nextIndex + 1;

        // A scan that continues from here in the same state reaches the same end, so
        // an earlier result for the same state is reused
        const indexKey = getLiteralScanIndexKey(nextIndex, inClass, classHasParenthesis);
        const cached = scanResults.get(indexKey)?.get(depth);

        if (cached !== undefined) {
            absoluteEnd = cached;
            break;
        }

        if (visitedStates === undefined) {
            visitedStates = [];
        }

        visitedStates.push([indexKey, depth]);

        const index = nextIndex - context.offset;
        const code = context.getRelativeCode(index);

        if (inClass) {
            if (code === CodePoint.RightSquareBracket) {
                inClass = false;
                classHasParenthesis = false;
            } else if (code === CodePoint.RightParenthesis) {
                classHasParenthesis = true;
            } else if (classHasParenthesis
                && ((code === CodePoint.LeftParenthesis && isPseudoClassFunctionOpening(context, index))
                    || (code === CodePoint.LeftSquareBracket
                        && context.getRelativeCode(index - 1) !== CodePoint.RightParenthesis))) {
                // The class spans what looks like the rest of the selector, so the
                // parenthesis in it is more likely the pseudo-class closing parenthesis.
                break;
            }

            continue;
        }

        if (code === CodePoint.LeftSquareBracket) {
            // A class without a closing bracket in the rest of the source cannot end
            // before the limit, so the literal is incomplete. Stop instead of scanning
            // the rest of the source for every opener.
            if (findNextPosition(structure.rightSquareBrackets, nextIndex + 1) < 0) {
                break;
            }

            inClass = true;
            classHasParenthesis = false;
        } else if (code === CodePoint.LeftParenthesis) {
            depth += 1;
        } else if (code === CodePoint.RightParenthesis) {
            // An unbalanced parenthesis outside a class is not a valid regexp
            if (depth === 0) {
                break;
            }

            depth -= 1;
        } else if (code === CodePoint.Solidus) {
            absoluteEnd = depth === 0 ? nextIndex : -1;
            break;
        }
    }

    if (visitedStates !== undefined) {
        for (let index = 0; index < visitedStates.length; index += 1) {
            const [indexKey, visitedDepth] = visitedStates[index];
            let depthResults = scanResults.get(indexKey);

            if (depthResults === undefined) {
                depthResults = new Map();
                scanResults.set(indexKey, depthResults);
            }

            depthResults.set(visitedDepth, absoluteEnd);
        }
    }

    return absoluteEnd < 0 ? -1 : absoluteEnd - context.offset;
};

/**
 * Checks whether the token at the given index starts the argument of a pseudo-class
 * function, e.g. the quote in `span:contains("c")` or the solidus in
 * `span:contains(/a/)`.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the token relative to the argument start.
 *
 * @returns `true` if the token starts a pseudo-class function argument, `false`
 * otherwise.
 */
const isFunctionArgumentStart = (context: TokenizerContext, index: number): boolean => {
    let previousIndex = index - 1;
    while (previousIndex >= 0 && isWhitespace(context.getRelativeCode(previousIndex) ?? 0)) {
        previousIndex -= 1;
    }

    return context.getRelativeCode(previousIndex) === CodePoint.LeftParenthesis
        && isPseudoClassFunctionOpening(context, previousIndex);
};

/**
 * Checks whether the token at the given index starts the argument of any function, e.g.
 * the quote in `:contains("c")` or in `url("a.png")`.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the token relative to the argument start.
 *
 * @returns `true` if the token follows an opening parenthesis, `false` otherwise.
 */
const isParenthesisArgumentStart = (context: TokenizerContext, index: number): boolean => {
    let previousIndex = index - 1;
    while (previousIndex >= 0 && isWhitespace(context.getRelativeCode(previousIndex) ?? 0)) {
        previousIndex -= 1;
    }

    return context.getRelativeCode(previousIndex) === CodePoint.LeftParenthesis;
};

/**
 * Checks whether the solidus at the given index opens a regexp literal.
 *
 * A literal is either the whole argument, e.g. `:has-text(/a/)`, the value of a
 * `property: value` argument, e.g. `:matches-css(background-image: /^url\(/)`, or the
 * argument of a following pseudo-class function, e.g. `span:contains(/a/)`. Any other
 * solidus is plain text, so arguments such as `:has-text(http://example.com/a)` keep
 * their previous behavior.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the solidus relative to the argument start.
 *
 * @returns `true` if the solidus may open a regexp literal, `false` otherwise.
 */
const isRegexpLiteralStart = (context: TokenizerContext, index: number): boolean => {
    if (index === 0) {
        return true;
    }

    let previousIndex = index - 1;
    while (previousIndex >= 0 && isWhitespace(context.getRelativeCode(previousIndex) ?? 0)) {
        previousIndex -= 1;
    }

    return context.getRelativeCode(previousIndex) === CodePoint.Colon
        || isFunctionArgumentStart(context, index);
};

/**
 * Checks whether the quote at the given index opens a quoted value.
 *
 * A quoted value follows a colon, a comma or an equals sign, as in
 * `:matches-css(a: "x)y", b: 'z)')` or `:matches-attr(data-x="a)b")`. A quote in plain
 * text, e.g. in `:contains(it's)`, does not open a quoted value, so it must not hide the
 * parenthesis that closes the argument.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the quote relative to the argument start.
 *
 * @returns `true` if the quote opens a quoted value, `false` otherwise.
 */
const isQuotedValueStart = (context: TokenizerContext, index: number): boolean => {
    let previousIndex = index - 1;
    while (previousIndex >= 0 && isWhitespace(context.getRelativeCode(previousIndex) ?? 0)) {
        previousIndex -= 1;
    }

    const previous = context.getRelativeCode(previousIndex);

    return previous === CodePoint.Colon
        || previous === CodePoint.Comma
        || previous === CodePoint.EqualsSign;
};

/**
 * Finds the first unescaped quote that matches the opening quote.
 *
 * Escapes are read in pairs, so a quote preceded by an odd number of reverse solidi is
 * plain text and does not close the value. A complete regexp literal is skipped as a
 * whole, so a quote inside it, e.g. the quote of the character class in `/[']/`, is plain
 * text too and does not close the value.
 *
 * @param context Reference to the tokenizer context instance.
 * @param start Index of the opening quote relative to the argument start.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns Index of the matching quote relative to the argument start, or `-1` if the
 * source range has none.
 */
const findQuoteIndex = (context: TokenizerContext, start: number, limit: number): number => {
    const quote = context.getRelativeCode(start);
    let escaped = false;

    for (let index = start + 1; index < limit; index += 1) {
        const code = context.getRelativeCode(index);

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

        if (code === CodePoint.Solidus && isRegexpLiteralStart(context, index)) {
            const literalEnd = findRegexpLiteralEnd(context, index, limit);

            if (literalEnd >= 0) {
                index = literalEnd;
            }
        }
    }

    return -1;
};

/**
 * Checks whether a quoted value can end at the given quote.
 *
 * The value is complete when a comma, a semicolon, a right parenthesis, a right square
 * bracket, a right curly bracket, an exclamation mark or the end of the source follows
 * its closing quote, possibly after whitespace. Such a value belongs to a following part
 * of the selector or of the declaration block, e.g. the attribute value in
 * `div[class*=' ']`, the argument in `span:contains("c")` or the declaration value in
 * `{ content: ' ' !important; }`.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the closing quote relative to the argument start.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns `true` if the quoted value can end at the quote, `false` otherwise.
 */
const isCompleteValueEnd = (context: TokenizerContext, index: number, limit: number): boolean => {
    let nextIndex = index + 1;
    while (nextIndex < limit && isWhitespace(context.getRelativeCode(nextIndex) ?? 0)) {
        nextIndex += 1;
    }

    const next = nextIndex < limit ? context.getRelativeCode(nextIndex) : undefined;

    return next === undefined
        || next === CodePoint.Comma
        || next === CodePoint.SemiColon
        || next === CodePoint.RightParenthesis
        || next === CodePoint.RightSquareBracket
        || next === CodePoint.RightCurlyBracket
        || next === CodePoint.ExclamationMark;
};

/**
 * Finds the closing quote of a complete quoted value that opens at the given index.
 *
 * @param context Reference to the tokenizer context instance.
 * @param start Index of the opening quote relative to the argument start.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns Index of the closing quote relative to the argument start, or `-1` if the
 * quote does not open a complete quoted value.
 */
const findCompleteValueEnd = (context: TokenizerContext, start: number, limit: number): number => {
    const end = findQuoteIndex(context, start, limit);

    return end >= 0 && isCompleteValueEnd(context, end, limit) ? end : -1;
};

/**
 * Checks whether the token at the given index starts a selector after a separator.
 *
 * A type selector, an attribute selector, a class, an id, a universal selector, a
 * pseudo-class or a combinator starts a later selector, e.g. the `div:contains(` after
 * the comma in `div:contains(foo:'bar), div:contains(x ' ')`.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the token relative to the argument start.
 * @param end End index relative to the argument start, exclusive.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns `true` if a selector starts at the index, `false` otherwise.
 */
const isSelectorStart = (
    context: TokenizerContext,
    index: number,
    end: number,
    limit: number,
): boolean => {
    if (index >= end) {
        return false;
    }

    const code = context.getRelativeCode(index);

    if (code === CodePoint.LeftSquareBracket
        || code === CodePoint.FullStop
        || code === CodePoint.NumberSign
        || code === CodePoint.Asterisk
        || code === CodePoint.GreaterThanSign
        || code === CodePoint.PlusSign) {
        return true;
    }

    if (code === CodePoint.Colon) {
        return isIdentCodePoint(context.getRelativeCode(index + 1));
    }

    if (!isIdentCodePoint(code)) {
        return false;
    }

    let nameEnd = index;
    while (nameEnd < limit && isIdentCodePoint(context.getRelativeCode(nameEnd))) {
        nameEnd += 1;
    }

    // An identifier that runs into the candidate quote is plain value content, not a
    // type selector
    if (nameEnd >= end) {
        return false;
    }

    const after = context.getRelativeCode(nameEnd);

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
};

/**
 * Checks whether the colon at the given index starts a pseudo-class function.
 *
 * A colon that is followed by an identifier and an opening parenthesis starts a later
 * pseudo-class, e.g. the `:has-text(` in
 * `div:contains(foo:'bar):has-text(x ' ')`. A colon in plain value text, e.g. the `:`
 * in `:matches-css(a: "x):b")`, is not followed by an opening parenthesis and does not
 * count.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the colon relative to the argument start.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns `true` if a pseudo-class function starts at the colon, `false` otherwise.
 */
const isPseudoClassFunctionStart = (
    context: TokenizerContext,
    index: number,
    limit: number,
): boolean => {
    if (!isIdentCodePoint(context.getRelativeCode(index + 1))) {
        return false;
    }

    let nameEnd = index + 1;
    while (nameEnd < limit && isIdentCodePoint(context.getRelativeCode(nameEnd))) {
        nameEnd += 1;
    }

    return context.getRelativeCode(nameEnd) === CodePoint.LeftParenthesis
        && isPseudoClassFunctionOpening(context, nameEnd);
};

/**
 * Checks whether a later selector list or declaration block follows the right
 * parenthesis at the given index.
 *
 * Only a comma that starts a later selector, a colon that starts a later pseudo-class
 * function and an opening curly bracket that starts a declaration block are reliable
 * boundaries. A right parenthesis followed by an exclamation mark, a semicolon, a right
 * curly bracket, another right parenthesis or the end of the source can also be value
 * content inside a quoted value, e.g.
 * `:matches-css(content: "a) !important")`, so these tokens do not count.
 *
 * @param context Reference to the tokenizer context instance.
 * @param index Index of the right parenthesis relative to the argument start.
 * @param end End index relative to the argument start, exclusive.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns `true` if a later selector or declaration block follows the parenthesis,
 * `false` otherwise.
 */
const hasBoundaryAfterParenthesis = (
    context: TokenizerContext,
    index: number,
    end: number,
    limit: number,
): boolean => {
    let nextIndex = index + 1;
    while (nextIndex < end && isWhitespace(context.getRelativeCode(nextIndex) ?? 0)) {
        nextIndex += 1;
    }

    // The candidate quote is not a boundary, so read the code point at the end of the
    // range as well
    const next = nextIndex < limit ? context.getRelativeCode(nextIndex) : undefined;

    if (next === CodePoint.LeftCurlyBracket) {
        return true;
    }

    if (next === CodePoint.Comma) {
        nextIndex += 1;
        while (nextIndex < end && isWhitespace(context.getRelativeCode(nextIndex) ?? 0)) {
            nextIndex += 1;
        }

        return isSelectorStart(context, nextIndex, end, limit);
    }

    if (next === CodePoint.Colon) {
        return isPseudoClassFunctionStart(context, nextIndex, limit);
    }

    return false;
};

/**
 * Checks whether an argument-closing parenthesis occurs between two positions.
 *
 * The scan starts after the opening quote and stops before the candidate closing quote.
 * A right parenthesis inside a complete regexp literal is plain text and does not count.
 *
 * @param context Reference to the tokenizer context instance.
 * @param start Index of the opening quote relative to the argument start.
 * @param end Index of the candidate closing quote relative to the argument start.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns `true` if a parenthesis that is followed by a later selector or declaration
 * occurs in the range, `false` otherwise.
 */
const hasArgumentEndBetween = (
    context: TokenizerContext,
    start: number,
    end: number,
    limit: number,
): boolean => {
    let escaped = false;

    for (let index = start + 1; index < end; index += 1) {
        const code = context.getRelativeCode(index);

        if (escaped) {
            escaped = false;
            continue;
        }

        if (code === CodePoint.ReverseSolidus) {
            escaped = true;
            continue;
        }

        if (code === CodePoint.Solidus && isRegexpLiteralStart(context, index)) {
            const literalEnd = findRegexpLiteralEnd(context, index, limit);

            if (literalEnd >= 0) {
                index = literalEnd;
                continue;
            }
        }

        if (code === CodePoint.RightParenthesis && hasBoundaryAfterParenthesis(context, index, end, limit)) {
            return true;
        }
    }

    return false;
};

/**
 * Finds the closing quote of a quoted value.
 *
 * Escapes are read in pairs, so a quote preceded by an odd number of reverse solidi is
 * plain text. A quote inside a complete regexp literal is plain text as well. A closing
 * quote is rejected in two cases. First, when a complete quoted value or a function
 * argument starts at it, because such a quote belongs to a later part of the selector,
 * e.g. the quote in `div[class*=' ']` in
 * `div:contains(blockId: 'R-A), div[class*=' ']`. It must not pair with the quote of the
 * current value, so a value of a following pseudo-class cannot extend the current
 * argument. Second, when the quote is inside a word, e.g. the apostrophe in the
 * following `div:contains(it's)`, because a closing quote is followed by a token
 * boundary.
 *
 * Any other quote closes the value, even when more tokens of the value follow it, e.g.
 * the quote in `:matches-css(font-family: "a)b" serif)`. A quote that does not close the
 * value would let the parenthesis inside it end the argument.
 *
 * @param context Reference to the tokenizer context instance.
 * @param start Index of the opening quote relative to the argument start.
 * @param limit End of the source range to scan, relative to the argument start.
 *
 * @returns Index of the closing quote relative to the argument start, or `-1` if the
 * quote does not open a quoted value that ends inside the argument.
 */
const findQuoteEnd = (context: TokenizerContext, start: number, limit: number): number => {
    const end = findQuoteIndex(context, start, limit);

    if (end < 0) {
        return -1;
    }

    // A quote that opens a complete value or a function argument belongs to a later
    // part of the selector, so this value has no closing quote
    if ((isQuotedValueStart(context, end)
        || isFunctionArgumentStart(context, end)
        || isParenthesisArgumentStart(context, end))
        && findCompleteValueEnd(context, end, limit) >= 0) {
        return -1;
    }

    // A closing quote is followed by a token boundary, so a quote inside a word, e.g.
    // the apostrophe in `it's`, belongs to plain text and does not close the value
    const next = context.getRelativeCode(end + 1);
    if (next !== undefined && isIdentCodePoint(next)) {
        return -1;
    }

    // A quote before an argument-closing parenthesis whose following tokens start a
    // later selector or declaration cannot close the current value. This covers an
    // unclosed quote in plain text, e.g. `div:contains(foo:'bar), div:contains(x ' ')`,
    // while a `)` inside a complete quoted value has no such boundary after it.
    if (hasArgumentEndBetween(context, start, end, limit)) {
        return -1;
    }

    return end;
};

/**
 * Finds the end of the raw argument of an Extended CSS pseudo-class.
 *
 * The argument ends at the first unescaped right parenthesis which closes it. A
 * parenthesis inside a quoted value, e.g. `:matches-css(a: "x)y", b: /c/)`, does not
 * close the argument, and neither does a parenthesis inside a complete regexp literal,
 * e.g. `:has-text(/a[)]b/)`. A quoted value and a complete literal are skipped as a
 * whole, so a quote or a regexp of a following pseudo-class cannot extend the argument.
 * Only a quote that opens a value, i.e. one that follows a colon, a comma or an equals
 * sign, is skipped, and its closing quote must be followed by a token boundary, so a
 * quote in plain text, e.g. in `:contains(it's)`, stays plain text. A quote inside a
 * complete regexp literal, e.g. the quote of the character class in `/[']/`, is plain
 * text too, so an unclosed quote does not pair with it.
 *
 * @param context Reference to the tokenizer context instance, positioned at the start
 * of the argument.
 *
 * @returns Number of code points in the argument, i.e. the offset of its closing
 * parenthesis relative to the argument start. If the parenthesis is missing, the rest
 * of the source is returned.
 */
const findArgumentEnd = (context: TokenizerContext): number => {
    const length = context.length - context.offset;

    let depth = 0;
    let escaped = false;

    for (let index = 0; index < length; index += 1) {
        const code = context.getRelativeCode(index);

        if (escaped) {
            escaped = false;
            continue;
        }

        if (code === CodePoint.ReverseSolidus) {
            escaped = true;
            continue;
        }

        // Skip a quoted value, where a right parenthesis is plain text
        if ((code === CodePoint.Apostrophe || code === CodePoint.QuotationMark)
            && isQuotedValueStart(context, index)) {
            const quoteEnd = findQuoteEnd(context, index, length);

            if (quoteEnd >= 0) {
                index = quoteEnd;
                continue;
            }
        }

        // Skip a complete regexp literal, where a right parenthesis is plain text,
        // including a parenthesis inside a character class
        if (code === CodePoint.Solidus && isRegexpLiteralStart(context, index)) {
            const literalEnd = findRegexpLiteralEnd(context, index, length);

            if (literalEnd >= 0) {
                index = literalEnd;
                continue;
            }
        }

        if (code === CodePoint.LeftParenthesis) {
            depth += 1;
            continue;
        }

        if (code === CodePoint.RightParenthesis) {
            if (depth === 0) {
                return index;
            }

            depth -= 1;
        }
    }

    return length;
};

/**
 * Generic handler for the Extended CSS's pseudo-classes
 *
 * @param context Reference to the tokenizer context instance
 */
export const handleRegularExtendedCssPseudo: TokenizerContextFunction = (context: TokenizerContext): void => {
    // Save the current offset, because we will need it later
    const start = context.offset;

    // Consume as much whitespace as possible
    context.consumeWhitespace();

    // If the first non-whitespace code point is an apostrophe or a quotation mark, it means that we are dealing
    // with a string parameter.
    // In this case, we simply abort the custom handler here, and let the standard tokenizer handle the string and
    // everything that comes after it as specified in the spec.
    // This behavior is similar to the standard CSS's url() function, it is also handled differently if its parameter
    // is a string.
    if (context.code === CodePoint.Apostrophe || context.code === CodePoint.QuotationMark) {
        // Report whitespace tokens (if any)
        // It is important to report them, because we already consumed them - and the report is faster here than
        // a re-consume
        if (context.offset > start) {
            context.onToken(TokenType.Whitespace, start, context.offset, undefined, context.stop);
        }

        // We simply abort the custom handler
        return;
    }

    // Don't forget to report already consumed whitespace chars as delim-tokens (if any)
    // Note: we handle the parameter characters as delim-tokens, this is why we don't need to report them here
    // as whitespace-tokens
    for (let i = start; i < context.offset; i += 1) {
        context.onToken(TokenType.Delim, i, i + 1, undefined, context.stop);
    }

    // Parentheses inside a regexp character class are literal characters, so they must
    // not close the pseudo-class. The argument end is found before consuming anything.
    const argumentLength = findArgumentEnd(context);

    // Consume the argument as delim-tokens, leaving the closing parenthesis to the
    // standard tokenizer
    for (let argumentIndex = 0; argumentIndex < argumentLength && !context.isEof(); argumentIndex += 1) {
        context.consumeTrivialToken(TokenType.Delim);
    }
};
