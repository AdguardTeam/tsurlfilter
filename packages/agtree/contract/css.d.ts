/**
 * @file Contract of the entry `@adguard/agtree/css` in 6.0.0. Nothing here is implemented or exported yet.
 *
 * Every structure can be read as nodes or with a reader. Both report the same errors with the same codes and ranges.
 *
 * - Offsets index `source`, also when only a range was read. An accessor gives -1 for an offset that does not exist. A
 *   byte order mark at offset 0 is skipped.
 * - An index that is not an integer in range is a `RangeError`. These are a `TypeError`: a missing or unknown dialect,
 *   `openText` or `readPrelude` for an item without that text, and `readArgument` for a part without an argument.
 * - A reader can continue on the tokens of another reader instead of reading the text again (`openText`, `readPrelude`,
 *   `readArgument`). It borrows them: they are valid until the other reader reads again or is released. To read them
 *   later is a `TypeError`, like two readers with different dialects, or a reader that borrows from itself.
 * - What a reader has recorded stays valid until its own next read. The accessors do not check borrowed tokens.
 * - A text that exceeds a limit is a `ParserLimitError`, also in tolerant functions. Such a read also ends the borrow.
 *   A call with wrong arguments changes nothing.
 * - A text that ends inside a block, string, comment, `url()` or escape has one more error at its end, `UnexpectedEnd`
 *   for the innermost open item. The items stay.
 * - An at-rule without a block includes its `;`, a declaration does not.
 * - Names are given as written.
 */

import {
    type CssBlock,
    type CssDeclarationList,
    type CssSelectorList,
    type CssStylesheet,
    type FragmentOptions,
    type QuoteType,
    type SyntaxErrorCode,
} from './index';

// ---------------------------------------------------------------------------------------------------------------------
// Value sets
// ---------------------------------------------------------------------------------------------------------------------

/**
 * How raw arguments are read. `AdGuard` is standard CSS plus one rule: in a selector or prelude, the argument of
 * AdGuard's own pseudo-classes, such as `:contains()` and `:xpath()`, is raw text. They are exactly the names for which
 * `isExtendedCssPseudoClass` of `./vocabulary` is `true`, in any case, and a minor release may add names. Values of
 * declarations are always standard CSS. The dialect has no default, because a wrong one gives wrong results without an
 * error.
 *
 * A raw argument ends at its closing parenthesis. A parenthesis is text when it is escaped, has a partner inside the
 * argument, or stands in a quoted value or in a regular expression. A quote that never closes is text.
 */
export const CssDialect: {
    readonly Standard: 'Standard';
    readonly AdGuard: 'AdGuard';
};
export type CssDialect = typeof CssDialect[keyof typeof CssDialect];

/**
 * Types of tokens. The numbers up to 25 are those of `@adguard/css-tokenizer`.
 */
export const CssTokenType: {
    readonly Eof: 0;
    readonly Ident: 1;
    readonly Function: 2;
    readonly AtKeyword: 3;
    readonly Hash: 4;
    readonly String: 5;
    readonly BadString: 6;
    readonly Url: 7;
    readonly BadUrl: 8;
    readonly Delim: 9;
    readonly Number: 10;
    readonly Percentage: 11;
    readonly Dimension: 12;
    readonly Whitespace: 13;
    readonly Cdo: 14;
    readonly Cdc: 15;
    readonly Colon: 16;
    readonly Semicolon: 17;
    readonly Comma: 18;
    readonly OpenSquareBracket: 19;
    readonly CloseSquareBracket: 20;
    readonly OpenParenthesis: 21;
    readonly CloseParenthesis: 22;
    readonly OpenCurlyBracket: 23;
    readonly CloseCurlyBracket: 24;
    readonly Comment: 25;
    /**
     * One whole raw argument.
     */
    readonly Raw: 26;
};
export type CssTokenType = typeof CssTokenType[keyof typeof CssTokenType];

/**
 * Kinds of items of a stylesheet or block.
 */
export const CssItemKind: {
    readonly AtRule: 1;
    readonly Rule: 2;
    readonly Declaration: 3;
    /**
     * Damaged text. It has no name, text or block, only its range.
     */
    readonly Invalid: 4;
};
export type CssItemKind = typeof CssItemKind[keyof typeof CssItemKind];

/**
 * Bits of {@link CssStylesheetReader.itemFlags}.
 */
export const CssItemFlag: {
    /**
     * The item has a block.
     */
    readonly Block: 1;
    /**
     * The declaration is `!important`.
     */
    readonly Important: 2;
    /**
     * The declaration is a custom property. Its name is case-sensitive.
     */
    readonly Custom: 4;
};
export type CssItemFlag = typeof CssItemFlag[keyof typeof CssItemFlag];

/**
 * Kinds of parts of a selector.
 */
export const CssSelectorPartKind: {
    readonly TypeSelector: 1;
    readonly IdSelector: 2;
    readonly ClassSelector: 3;
    readonly AttributeSelector: 4;
    readonly PseudoClassSelector: 5;
    readonly SelectorCombinator: 6;
    readonly PseudoElementSelector: 7;
};
export type CssSelectorPartKind = typeof CssSelectorPartKind[keyof typeof CssSelectorPartKind];

/**
 * Combinators.
 */
export const CssSelectorCombinatorValue: {
    readonly Descendant: ' ';
    readonly Child: '>';
    readonly NextSibling: '+';
    readonly SubsequentSibling: '~';
};
export type CssSelectorCombinatorValue = typeof CssSelectorCombinatorValue[keyof typeof CssSelectorCombinatorValue];

/**
 * Operators of an attribute selector.
 */
export const CssAttributeSelectorOperatorValue: {
    readonly Exact: '=';
    readonly Includes: '~=';
    readonly DashMatch: '|=';
    readonly Prefix: '^=';
    readonly Suffix: '$=';
    readonly Substring: '*=';
};
export type CssAttributeSelectorOperatorValue =
    typeof CssAttributeSelectorOperatorValue[keyof typeof CssAttributeSelectorOperatorValue];

/**
 * Flags of an attribute selector.
 */
export const CssAttributeSelectorFlagValue: {
    readonly CaseInsensitive: 'i';
    readonly CaseSensitive: 's';
};
export type CssAttributeSelectorFlagValue =
    typeof CssAttributeSelectorFlagValue[keyof typeof CssAttributeSelectorFlagValue];

/**
 * Resolves the escapes of a name: `\75rl` is `url`. The case stays.
 */
export function decodeCssIdent(text: string): string;

// ---------------------------------------------------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Limit of all parse functions and readers. A value out of range is a `RangeError`.
 */
export interface CssTokenLimit {
    /**
     * Default 4,194,304, highest value 16,777,215.
     */
    maxTokens?: number;
}

/**
 * Limits for text with blocks. A value out of range is a `RangeError`.
 */
export interface CssLimits extends CssTokenLimit {
    /**
     * Blocks inside blocks. Default 256, highest value 512.
     */
    maxDepth?: number;
}

/**
 * Options of {@link CssTokenReader} and {@link CssSelectorListReader}.
 */
export interface CssReaderOptions extends CssTokenLimit {
    dialect: CssDialect;
}

/**
 * Options of {@link CssStylesheetReader}.
 */
export interface CssStylesheetReaderOptions extends CssReaderOptions, CssLimits {}

/**
 * Options that all parse functions of this entry have.
 */
export interface CssFragmentOptions extends FragmentOptions, CssTokenLimit {}

/**
 * Options of {@link parseCssSelectorList}.
 */
export interface CssSelectorListOptions extends CssFragmentOptions {
    dialect: CssDialect;
    /**
     * Allows a combinator at the start of a selector: `> a`. Default `false`.
     */
    relative?: boolean;
}

/**
 * Options of {@link parseCssStylesheet} and {@link parseCssBlockContents}.
 */
export interface CssStylesheetOptions extends CssFragmentOptions, CssLimits {
    dialect: CssDialect;
    /**
     * Keeps damaged text as `CssInvalid`. Default `true`; `false` throws the first error.
     */
    tolerant?: boolean;
}

// ---------------------------------------------------------------------------------------------------------------------
// Nodes
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Parses a selector list. An empty list is `EmptyListItem`. Nesting selectors, namespaces and the column combinator are
 * `UnexpectedToken`. The meaning of names is not checked.
 */
export function parseCssSelectorList(source: string, options: CssSelectorListOptions): CssSelectorList;

/**
 * Parses declarations without braces, always as standard CSS. An empty range is an empty list.
 */
export function parseCssDeclarationList(source: string, options?: CssFragmentOptions): CssDeclarationList;

/**
 * Parses the text between the braces of a block.
 */
export function parseCssBlockContents(source: string, options: CssStylesheetOptions): CssBlock;

/**
 * Parses a stylesheet.
 */
export function parseCssStylesheet(source: string, options: CssStylesheetOptions): CssStylesheet;

// ---------------------------------------------------------------------------------------------------------------------
// Readers
//
// The parameters `i` (item), `e` (error), `c` (comment), `s` (selector) and `p` (part) are indexes from 0. `start` has
// the default 0, `end` the default `source.length`, and `relative` the default `false`. `relative` allows a combinator
// at the start of a selector, as in `CssSelectorListOptions`.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Reads tokens.
 */
export class CssTokenReader {
    constructor(options: CssReaderOptions);

    open(source: string, start?: number, end?: number): void;

    /**
     * Opens the prelude or the value of an item on the tokens of `sheet`. A value is read as standard CSS.
     */
    openText(sheet: CssStylesheetReader, item: number): void;

    /**
     * Next token, `Eof` at the end and on every call after it.
     */
    next(): CssTokenType;

    readonly type: CssTokenType;

    readonly start: number;

    readonly end: number;

    /**
     * Whether the end of the text cut the token off.
     */
    readonly isUnterminated: boolean;

    release(): void;
}

/**
 * Reads stylesheets and the contents of blocks. Damaged text is an `Invalid` item, and reading goes on after it.
 */
export class CssStylesheetReader {
    constructor(options: CssStylesheetReaderOptions);

    /**
     * Returns the first error, or `null`. The items are there in both cases.
     */
    readStylesheet(source: string, start?: number, end?: number): SyntaxErrorCode | null;

    /**
     * Returns the first error, or `null`. The items are there in both cases.
     */
    readBlockContents(source: string, start?: number, end?: number): SyntaxErrorCode | null;

    /**
     * Items in source order, parents before children.
     */
    readonly itemCount: number;

    itemKind(i: number): CssItemKind;

    /**
     * Bits of {@link CssItemFlag}.
     */
    itemFlags(i: number): number;

    itemDepth(i: number): number;

    /**
     * The next item that is not inside item `i`, `itemCount` after the last one.
     */
    nextItem(i: number): number;

    itemStart(i: number): number;

    /**
     * End of the item. The `;` of a declaration is not included, so `slice(textStart(i), itemEnd(i))` is its value with
     * `!important`. A rule without a block, such as `div:remove()`, is an `Invalid` item with the code `MissingBlock`.
     * Its range is the text of the rule, and `readSelectorList` can read it.
     */
    itemEnd(i: number): number;

    /**
     * Property, or name of an at-rule without the `@`.
     */
    nameStart(i: number): number;

    nameEnd(i: number): number;

    /**
     * Prelude, or value without `!important`.
     */
    textStart(i: number): number;

    textEnd(i: number): number;

    /**
     * Between the braces.
     */
    blockStart(i: number): number;

    blockEnd(i: number): number;

    /**
     * Errors in source order.
     */
    readonly errorCount: number;

    errorCode(e: number): SyntaxErrorCode;

    errorStart(e: number): number;

    errorEnd(e: number): number;

    /**
     * The damaged item, -1 for the text itself.
     */
    errorItem(e: number): number;

    readonly commentCount: number;

    /**
     * With the delimiters.
     */
    commentStart(c: number): number;

    commentEnd(c: number): number;

    /**
     * The same number as `CssComment.gap`.
     */
    commentGap(c: number): number;

    /**
     * The item in whose block the comment stands, -1 for the text itself.
     */
    commentItem(c: number): number;

    release(): void;
}

/**
 * Reads selector lists. After an error there are no parts.
 */
export class CssSelectorListReader {
    constructor(options: CssReaderOptions);

    /**
     * Returns the error, or `null`.
     */
    readSelectorList(source: string, start?: number, end?: number, relative?: boolean): SyntaxErrorCode | null;

    /**
     * Reads the prelude of an item on the tokens of `sheet`. A declaration is a `TypeError`.
     */
    readPrelude(sheet: CssStylesheetReader, item: number, relative?: boolean): SyntaxErrorCode | null;

    /**
     * Reads the argument of a part on the tokens of `parent`, which must be another reader.
     */
    readArgument(parent: CssSelectorListReader, part: number, relative?: boolean): SyntaxErrorCode | null;

    /**
     * The offset -1 stands for a valid list.
     */
    readonly errorStart: number;

    /**
     * The offset -1 stands for a valid list.
     */
    readonly errorEnd: number;

    readonly selectorCount: number;

    /**
     * Number of parts, combinators included.
     */
    readonly partCount: number;

    selectorStart(s: number): number;

    selectorEnd(s: number): number;

    /**
     * Index of the first part of selector `s`.
     */
    partsStart(s: number): number;

    /**
     * Index after the last part of selector `s`.
     */
    partsEnd(s: number): number;

    partKind(p: number): CssSelectorPartKind;

    partStart(p: number): number;

    partEnd(p: number): number;

    nameStart(p: number): number;

    nameEnd(p: number): number;

    /**
     * The range of `argument` in the node, or the attribute value inside its quotes.
     */
    valueStart(p: number): number;

    valueEnd(p: number): number;

    combinator(p: number): CssSelectorCombinatorValue | null;

    attributeOperator(p: number): CssAttributeSelectorOperatorValue | null;

    /**
     * In lower case.
     */
    attributeFlag(p: number): CssAttributeSelectorFlagValue | null;

    attributeQuote(p: number): QuoteType;

    readonly commentCount: number;

    commentStart(c: number): number;

    commentEnd(c: number): number;

    commentGap(c: number): number;

    release(): void;
}
