/**
 * @file Reads the parts of a CSS text whose content must not be taken for CSS
 * syntax: strings, comments and unquoted URLs, and counts the open brackets.
 *
 * The functions need only the text and its bounds, so the structural parser,
 * the reader of the CSS injection markers and the generator get the same answer.
 */

import {
    CHAR_APOSTROPHE,
    CHAR_BACKSLASH,
    CHAR_CARRIAGE_RETURN,
    CHAR_CLOSE_BRACE,
    CHAR_CLOSE_PAREN,
    CHAR_CLOSE_SQUARE,
    CHAR_COLON,
    CHAR_FORM_FEED,
    CHAR_LINE_FEED,
    CHAR_OPEN_BRACE,
    CHAR_OPEN_PAREN,
    CHAR_OPEN_SQUARE,
    CHAR_QUOTE,
    CHAR_SEMICOLON,
    CHAR_SLASH,
    CHAR_SPACE,
    CHAR_TAB,
} from './char-codes';
import {
    COLON,
    CSS_IMPORTANT,
    EMPTY,
    ESCAPE_CHARACTER,
    EXCLAMATION_MARK,
    SPACE,
} from './constants';
import { findCssCommentEnd, isCssCommentClosed } from './css-comment';
import { countBackslashesBefore } from './quotes';
import { findRuleEnd } from './rule-range';

/**
 * A declaration of a declaration list.
 */
export interface CssDeclarationText {
    /**
     * Text of the declaration without comments, without the `;` and without white
     * space around it.
     */
    text: string;

    /**
     * Whether a comment stands after the first `:`.
     */
    hasCommentInValue: boolean;
}

/**
 * The text before the parenthesis of an unquoted URL.
 */
const URL_NAME = 'url';

/**
 * Property that turns the debug mode of Extended CSS on.
 */
const DEBUG_PROPERTY = 'debug';

/**
 * Known extended CSS property that is used to remove elements.
 *
 * @see {@link https://github.com/AdguardTeam/ExtendedCss#remove-pseudos}
 */
export const REMOVE_PROPERTY = 'remove';

/**
 * Value that turns `remove` or `debug` on.
 */
export const TRUE_VALUE = 'true';

/**
 * The word after the `!` of an `!important`.
 */
const IMPORTANT = 'important';

/**
 * Checks for a character that is whitespace in CSS.
 *
 * @param code Character code.
 *
 * @returns Whether it is whitespace.
 */
export function isWhitespace(code: number): boolean {
    return code === CHAR_SPACE
        || code === CHAR_TAB
        || code === CHAR_LINE_FEED
        || code === CHAR_FORM_FEED
        || code === CHAR_CARRIAGE_RETURN;
}

/**
 * Removes the whitespace around a CSS text. Unlike `String.trim()`, it keeps a space after a backslash and
 * characters that are not whitespace in CSS, e.g. a no-break space: they belong to a name.
 *
 * @param text CSS text.
 *
 * @returns Text without the whitespace around it.
 */
export function trimCssText(text: string): string {
    let start = 0;
    while (start < text.length && isWhitespace(text.charCodeAt(start))) {
        start += 1;
    }

    let end = text.length;
    while (end > start && isWhitespace(text.charCodeAt(end - 1))) {
        end -= 1;
    }

    // After an odd number of backslashes, the last one escapes the next character
    return text.slice(start, countBackslashesBefore(text, end, start) % 2 === 0 ? end : end + 1);
}

/**
 * Writes a space that belongs to the last name of a selector as an escape, e.g. `.ad\20` for `.ad\ `. The end of
 * a rule cannot have this space, because the parser removes the whitespace around a rule.
 *
 * @param selector Text of the selector.
 *
 * @returns Selector that can stand at the end of a rule.
 */
export function escapeLastSpace(selector: string): string {
    const last = selector.length - 1;
    if (findRuleEnd(selector, last, selector.length) > last) {
        return selector;
    }

    const code = selector.charCodeAt(last);
    const isEscaped = countBackslashesBefore(selector, last, 0) % 2 === 1;
    if (!isEscaped && isWhitespace(code)) {
        return selector;
    }

    return `${selector.slice(0, isEscaped ? last - 1 : last)}${ESCAPE_CHARACTER}${code.toString(16)}`;
}

/**
 * Finds the end of a CSS string. As in CSS, an unescaped line break ends it too.
 *
 * @param text CSS text.
 * @param offset Offset of the opening quote.
 * @param end Exclusive end of the text.
 *
 * @returns Offset after the string.
 */
function findCssStringEnd(text: string, offset: number, end: number): number {
    const quote = text.charCodeAt(offset);

    for (let i = offset + 1; i < end; i += 1) {
        const code = text.charCodeAt(i);
        if (code === CHAR_BACKSLASH) {
            i += 1;
        } else if (
            code === quote
            || code === CHAR_LINE_FEED
            || code === CHAR_CARRIAGE_RETURN
            || code === CHAR_FORM_FEED
        ) {
            return i + 1;
        }
    }

    return end;
}

/**
 * Checks whether a parenthesis opens an unquoted URL, e.g. `url(https://a/*b)`.
 * A comment cannot start in it.
 *
 * @param text CSS text.
 * @param start Inclusive start of the text.
 * @param parenOffset Offset of the `(`.
 * @param end Exclusive end of the text.
 *
 * @returns Whether an unquoted URL starts after the parenthesis.
 */
export function isUnquotedUrlStart(text: string, start: number, parenOffset: number, end: number): boolean {
    const nameStart = parenOffset - URL_NAME.length;
    if (
        nameStart < start
        || text.slice(nameStart, parenOffset).toLowerCase() !== URL_NAME
        || (nameStart > start && /[\w\-\\\u0080-\uffff]/.test(text[nameStart - 1]))
    ) {
        return false;
    }

    let i = parenOffset + 1;
    while (i < end && isWhitespace(text.charCodeAt(i))) {
        i += 1;
    }

    const code = text.charCodeAt(i);
    return i >= end || (code !== CHAR_QUOTE && code !== CHAR_APOSTROPHE);
}

/**
 * Reads the text of a declaration list from the left to the right. Call
 * {@link read} with the start of the text first, and then always with an offset
 * that is not before the last result.
 */
export class CssScanner {
    /**
     * Number of open `(` and `[`.
     */
    public depth = 0;

    /**
     * Whether the last read part is a comment.
     */
    public isComment = false;

    /**
     * Number of open `{` that are not in other brackets.
     */
    private braceDepth = 0;

    /**
     * Depth of the open unquoted URL, or `0`.
     */
    private urlDepth = 0;

    /**
     * Whether the rest of the text has no end of a comment.
     */
    private hasNoCommentEnd = false;

    /**
     * Creates a scanner.
     *
     * @param text CSS text.
     * @param start Inclusive start of the text.
     * @param end Exclusive end of the text.
     */
    constructor(
        private readonly text: string,
        private readonly start: number,
        private readonly end: number,
    ) {}

    /**
     * Whether the last read part is not in brackets, so that a `;` after it ends
     * the declaration.
     *
     * @returns Whether no bracket is open.
     */
    public get isTopLevel(): boolean {
        return this.depth === 0 && this.braceDepth === 0;
    }

    /**
     * Reads a string, a comment, an escaped character or one other character. As
     * in CSS, a closing bracket without an opening one changes nothing.
     *
     * @param offset Offset of the part.
     *
     * @returns Offset after the part.
     */
    public read(offset: number): number {
        this.isComment = false;

        switch (this.text.charCodeAt(offset)) {
            case CHAR_QUOTE:
            case CHAR_APOSTROPHE:
                return findCssStringEnd(this.text, offset, this.end);
            case CHAR_SLASH:
                return this.readSlash(offset);
            case CHAR_BACKSLASH:
                return Math.min(offset + 2, this.end);
            case CHAR_OPEN_PAREN:
                this.depth += 1;
                if (this.urlDepth === 0 && isUnquotedUrlStart(this.text, this.start, offset, this.end)) {
                    this.urlDepth = this.depth;
                }
                break;
            case CHAR_OPEN_SQUARE:
                this.depth += 1;
                break;
            case CHAR_CLOSE_PAREN:
            case CHAR_CLOSE_SQUARE:
                this.depth = Math.max(0, this.depth - 1);
                if (this.depth < this.urlDepth) {
                    this.urlDepth = 0;
                }
                break;
            case CHAR_OPEN_BRACE:
                this.braceDepth += this.depth === 0 ? 1 : 0;
                break;
            case CHAR_CLOSE_BRACE:
                this.braceDepth = Math.max(0, this.braceDepth - (this.depth === 0 ? 1 : 0));
                break;
            default:
        }

        return offset + 1;
    }

    /**
     * Reads a `/`, or the comment that starts with it.
     *
     * In brackets, an unclosed comment is only text. Otherwise it would hide the
     * closing bracket and the rest of the rule.
     *
     * @param offset Offset of the `/`.
     *
     * @returns Offset after the `/` or the comment.
     */
    private readSlash(offset: number): number {
        if (this.urlDepth > 0 || (this.depth > 0 && this.hasNoCommentEnd)) {
            return offset + 1;
        }

        const commentEnd = findCssCommentEnd(this.text, offset, this.end);
        if (commentEnd === offset) {
            return offset + 1;
        }

        if (this.depth > 0 && !isCssCommentClosed(this.text, offset, commentEnd)) {
            this.hasNoCommentEnd = true;
            return offset + 1;
        }

        this.isComment = true;
        return commentEnd;
    }
}

/**
 * Joins the text around the comments of a declaration. A comment separates the
 * tokens as white space does, so one space replaces it.
 *
 * @param parts Text before, between and after the comments.
 *
 * @returns Text without comments, and without white space around it.
 */
function joinCommentParts(parts: string[]): string {
    return parts
        .map(trimCssText)
        .filter((part) => part !== EMPTY)
        .join(SPACE);
}

/**
 * Splits a declaration list at every `;` that ends a declaration, and removes
 * the comments. A `;` in a string, in a comment or in brackets does not end a
 * declaration.
 *
 * @param text Text of the declaration list.
 *
 * @returns The declarations in their order.
 */
export function splitCssDeclarations(text: string): CssDeclarationText[] {
    const declarations: CssDeclarationText[] = [];
    const scanner = new CssScanner(text, 0, text.length);
    let parts: string[] = [];
    let partStart = 0;
    let offset = 0;
    let isInValue = false;
    let hasCommentInValue = false;

    while (offset < text.length) {
        const start = offset;
        const code = text.charCodeAt(start);
        const isEnd = code === CHAR_SEMICOLON && scanner.isTopLevel;
        offset = scanner.read(start);
        isInValue ||= code === CHAR_COLON;
        hasCommentInValue ||= isInValue && scanner.isComment;

        if (isEnd || scanner.isComment) {
            parts.push(text.slice(partStart, start));
            partStart = offset;
        }
        if (isEnd) {
            declarations.push({
                text: joinCommentParts(parts),
                hasCommentInValue,
            });
            parts = [];
            isInValue = false;
            hasCommentInValue = false;
        }
    }

    parts.push(text.slice(partStart));
    declarations.push({ text: joinCommentParts(parts), hasCommentInValue });
    return declarations;
}

/**
 * Splits a declaration into its name and value.
 *
 * @param declaration Text of the declaration, without comments.
 *
 * @returns Name and value without white space around them. The value is
 * undefined if the text has no `:`.
 */
export function splitCssDeclaration(declaration: string): [name: string, value?: string] {
    const colon = declaration.indexOf(COLON);
    return colon === -1
        ? [trimCssText(declaration)]
        : [trimCssText(declaration.slice(0, colon)), trimCssText(declaration.slice(colon + 1))];
}

/**
 * Checks whether a declaration is `debug`.
 *
 * @param declaration Text of the declaration, without comments.
 *
 * @returns Whether the name of the declaration is `debug`.
 */
export function isDebugDeclaration(declaration: string): boolean {
    return splitCssDeclaration(declaration)[0] === DEBUG_PROPERTY;
}

/**
 * Splits the `!important` from the value of a declaration.
 *
 * @param value Value without white space around it.
 *
 * @returns Value without the `!important`, and whether it has one.
 */
function splitImportant(value: string): [value: string, isImportant: boolean] {
    const mark = value.lastIndexOf(EXCLAMATION_MARK);
    return mark !== -1 && trimCssText(value.slice(mark + 1)).toLowerCase() === IMPORTANT
        ? [trimCssText(value.slice(0, mark)), true]
        : [value, false];
}

/**
 * Writes a declaration as the generator of a parsed declaration list does, e.g.
 * `margin: 0 !important` for `margin :0! Important`.
 *
 * @param declaration Text of the declaration, without comments.
 *
 * @returns Text of the declaration.
 */
export function formatCssDeclaration(declaration: string): string {
    const [name, value] = splitCssDeclaration(declaration);
    if (value === undefined) {
        return name;
    }

    const [text, isImportant] = splitImportant(value);
    return `${name}${COLON}${SPACE}${text}${isImportant ? `${SPACE}${CSS_IMPORTANT}` : EMPTY}`;
}

/**
 * Checks whether a declaration is `remove: true`. AdGuard rules can have an
 * `!important` after it.
 *
 * @param declaration Text of the declaration, without comments.
 *
 * @returns Whether the declaration removes the element.
 */
export function isRemovalDeclaration(declaration: string): boolean {
    const [name, value] = splitCssDeclaration(declaration);
    return name === REMOVE_PROPERTY && value !== undefined && splitImportant(value)[0] === TRUE_VALUE;
}
