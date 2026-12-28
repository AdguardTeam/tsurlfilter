/**
 * @file Contract of the entry `@adguard/agtree/cursor` in 6.0.0. Nothing here is implemented or exported yet.
 *
 * The entry reads rules without nodes. Use it to read many rules fast, and the root entry when nodes are needed. Only
 * {@link DomainItemKind} is exported from the root entry too.
 *
 * Guaranteed:
 *
 * - A cursor has one current rule. Accessors and {@link materialize} read that rule at the moment of the call.
 * - `parse()` and `next()` return the cursor, typed by the kind of the rule. One instance returns the same object for
 *   every rule.
 * - An accessor of another kind is a `TypeError`. An index that is not an integer in `[0, count)` is a `RangeError`.
 * - Every accessor and {@link materialize} throw a `TypeError` when there is no current rule: before the first
 *   `parse()`, after a `parse()` that threw, after `release()` and after `next()` returned `null`.
 * - On a rule that the option `skip` left out, only the fields of {@link SkippedCursor} can be read. All other
 *   accessors and {@link materialize} throw a `TypeError`.
 * - Strings and nodes that were handed out belong to the caller, but a string can keep the whole source in memory.
 *   Accessors that return numbers and flags allocate nothing, accessors that return strings only their result.
 * - A scanner never runs code of the consumer. It can be held across `await` and keeps its source until the scan ends
 *   or `release()` is called. Other instances and one-shot functions that run meanwhile change nothing.
 * - The result of a reader is valid until its next read or `release()`.
 * - Wrong text is a result of a reader, never an exception. A text that exceeds a limit is a `ParserLimitError`, except
 *   for {@link SelectorReader}, which gives `Unparsed`. A range that is reversed, negative, no integer or outside of
 *   the source is a `RangeError`. So a consumer asks `hasModifierValue` before it reads the value of a modifier.
 *
 * Not guaranteed:
 *
 * - A reference that is kept after the next `parse()` or `next()` reads the new rule and does not throw.
 * - A narrowed TypeScript type is not invalidated by the next `parse()`.
 *
 * A consumer that needs a rule later calls {@link materialize} before it advances, or copies the offsets.
 */

import { type ModifierId } from './vocabulary';

import {
    type AdblockSyntaxError,
    type AnyCommentRule,
    type AnyCosmeticRule,
    type AnyNetworkRule,
    type CommentRuleType,
    type CosmeticRuleType,
    type DomainItemKind,
    type EmptyRule,
    type ParseOptions,
    type ParserLimitError,
    type ParserLimits,
    type QuoteType,
    type RawRule,
    type SyntaxErrorCode,
} from './index';

/**
 * The same object as in the root entry.
 */
export { DomainItemKind } from './index';

// ---------------------------------------------------------------------------------------------------------------------
// Cursors
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Form of a modifier value.
 */
export const ModifierValueKind: {
    /**
     * No value.
     */
    readonly None: 'None';
    /**
     * Any other text: `noopjs` in `$redirect=noopjs`.
     */
    readonly Plain: 'Plain';
    /**
     * `/…/`, with or without flags.
     */
    readonly Regex: 'Regex';
    /**
     * Value of a modifier with the grammar `DomainList` or `PipeList` of `./vocabulary`, also with a single item.
     */
    readonly List: 'List';
    /**
     * Text with the same quote at both ends (`'`, `"` or a backtick): `$removeparam='a'`. The range of the value
     * includes the quotes. Only uBlock Origin gives them a meaning.
     */
    readonly Quoted: 'Quoted';
};
export type ModifierValueKind = typeof ModifierValueKind[keyof typeof ModifierValueKind];

/**
 * Common part of all cursors. Every offset indexes `source`.
 */
export interface CursorBase {
    readonly source: string;
    /**
     * First offset of the trimmed rule.
     */
    readonly start: number;
    /**
     * Offset after the trimmed rule.
     */
    readonly end: number;
}

/**
 * A network rule.
 */
export interface NetworkCursor extends CursorBase {
    readonly kind: 'Network';
    readonly isException: boolean;
    /**
     * Equals `NetworkRule.isRegexPattern` of the node.
     */
    readonly isRegexPattern: boolean;
    /**
     * Whether the rule can be a host rule. With `hostRules: true`, `materialize` gives the answer.
     */
    readonly isHostCandidate: boolean;
    readonly patternStart: number;
    readonly patternEnd: number;
    readonly modifierCount: number;
    /**
     * Without the `~`, which the location of the node includes.
     */
    modifierNameStart(i: number): number;
    modifierNameEnd(i: number): number;
    /**
     * Compares in place, as written.
     */
    modifierNameEquals(i: number, name: string): boolean;
    /**
     * Index of the first modifier with this name, else -1.
     */
    findModifier(name: string): number;
    modifierId(i: number): ModifierId;
    modifierValueKind(i: number): ModifierValueKind;
    isModifierNegated(i: number): boolean;
    hasModifierValue(i: number): boolean;
    /**
     * The offset -1 stands for a modifier without a value.
     */
    modifierValueStart(i: number): number;
    /**
     * The offset -1 stands for a modifier without a value.
     */
    modifierValueEnd(i: number): number;
    pattern(): string;
    modifierName(i: number): string;
    modifierValue(i: number): string | null;
}

/**
 * A cosmetic rule.
 */
export interface CosmeticCursor extends CursorBase {
    readonly kind: 'Cosmetic';
    readonly ruleType: CosmeticRuleType;
    readonly isException: boolean;
    /**
     * Whether the rule has modifiers of `[$…]` or operators of uBlock Origin. `materialize` gives them.
     */
    readonly hasModifiers: boolean;
    readonly separatorStart: number;
    readonly separatorEnd: number;
    readonly bodyStart: number;
    readonly bodyEnd: number;
    readonly domainCount: number;
    /**
     * Without the `~`, which the location of the node includes.
     */
    domainStart(i: number): number;
    domainEnd(i: number): number;
    isDomainNegated(i: number): boolean;
    domainKind(i: number): DomainItemKind;
    /**
     * Calls of a scriptlet rule. Only a chain of Adblock Plus snippets has more than one, and `materialize` separates
     * them. `+js()` and `script:inject()` in any rule, and `//scriptlet()` in an exception, have none. In a rule that
     * is not a scriptlet rule, the accessors of calls and arguments are a `TypeError`.
     */
    readonly callCount: number;
    /**
     * Arguments of all calls of a scriptlet rule, in order. The first one of each call is the name.
     */
    readonly argumentCount: number;
    /**
     * Inside the quotes.
     */
    argumentStart(i: number): number;
    argumentEnd(i: number): number;
    argumentQuote(i: number): QuoteType;
    body(): string;
    domain(i: number): string;
    /**
     * The unescaped value.
     */
    argument(i: number): string;
}

/**
 * A comment, hint, directive, metadata or agent rule.
 */
export interface CommentCursor extends CursorBase {
    readonly kind: 'Comment';
    readonly commentType: CommentRuleType;
    readonly textStart: number;
    readonly textEnd: number;
}

/**
 * A blank line.
 */
export interface EmptyCursor extends CursorBase {
    readonly kind: 'Empty';
}

/**
 * A line that is not a valid rule. Only a scanner returns it.
 */
export interface InvalidCursor extends CursorBase {
    readonly kind: 'Invalid';
    /**
     * Created on first use.
     */
    readonly error: AdblockSyntaxError | ParserLimitError;
}

/**
 * A rule that the option `skip` left out. It was not checked, so it can be invalid.
 */
export interface SkippedCursor extends CursorBase {
    readonly kind: 'Skipped';
    /**
     * Equals `RawRule.kind` of the node.
     */
    readonly skippedKind: RawRule['kind'];
}

/**
 * Any cursor on a valid rule.
 */
export type RuleCursor = NetworkCursor | CosmeticCursor | CommentCursor | EmptyCursor;

/**
 * Reads single rules. The grammar and the errors are those of `parseRule` without `components`, because only
 * {@link materialize} reads the CSS.
 */
export class StructuralParser {
    constructor(limits?: ParserLimits);

    /**
     * Reads one rule. An invalid rule is an exception, because only a scanner returns an {@link InvalidCursor}.
     */
    parse(source: string, options?: ParseOptions): RuleCursor | SkippedCursor;

    /**
     * Drops the reference to the source and shrinks the buffers. The parser can be used again.
     */
    release(): void;
}

/**
 * Reads a filter list rule by rule. Every result equals that of the single rule, with the offsets of the list.
 */
export class FilterListScanner {
    constructor(limits?: ParserLimits);

    /**
     * Starts a scan, and ends the one that this scanner has not finished.
     */
    open(source: string, options?: ParseOptions): void;

    /**
     * Next line, `null` after the last one. Wrong input never throws.
     */
    next(): RuleCursor | SkippedCursor | InvalidCursor | null;

    /**
     * Number of the current line, from 0. Every physical line counts. The rule starts after the whitespace of the line;
     * a consumer that needs the start of the line itself follows it with the line functions below.
     */
    readonly line: number;

    /**
     * Drops the reference to the source and shrinks the buffers. The scanner can be used again.
     */
    release(): void;
}

/**
 * Builds the node of the current rule, with the options of `parse()` or `open()`. The result is what
 * `RuleParser.parseTolerant` returns for the same text, with the offsets of the source: damaged CSS is a `CssInvalid`,
 * never an exception. The call does not change the cursor. An {@link InvalidCursor}, a {@link SkippedCursor}, a cursor
 * without a current rule and any other value are a `TypeError`. A `HostRule` is possible only with `hostRules: true`.
 */
export function materialize(cursor: NetworkCursor): AnyNetworkRule;
export function materialize(cursor: CosmeticCursor): AnyCosmeticRule;
export function materialize(cursor: CommentCursor): AnyCommentRule;
export function materialize(cursor: EmptyCursor): EmptyRule;
export function materialize(cursor: RuleCursor): AnyNetworkRule | AnyCosmeticRule | AnyCommentRule | EmptyRule;

// ---------------------------------------------------------------------------------------------------------------------
// Readers
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Facts about a selector, as bits. A fact with the name of a `SyntaxErrorCode` means the same as the code, with one
 * exception: an unclosed bracket at the end is the fact `UnbalancedBracket`, but the code `UnexpectedEnd`.
 */
export const SelectorFact: {
    readonly UnbalancedBracket: 1;
    /**
     * A brace or a comment. A comment is the only thing with an error bit that `parseCssSelectorList` accepts.
     */
    readonly CurlyOrComment: 2;
    readonly AtKeyword: 4;
    readonly Semicolon: 8;
    readonly UrlToken: 16;
    readonly BadString: 32;
    readonly TrailingEscape: 64;
    readonly DanglingCombinator: 128;
    readonly EmptyListItem: 256;
    readonly PseudoElement: 512;
    readonly AttributeFlag: 1024;
    readonly NestedHas: 2048;
    /**
     * A pseudo-class that needs ExtendedCss.
     */
    readonly ExtendedPseudoClass: 4096;
    /**
     * An attribute such as `[-ext-has="…"]`.
     */
    readonly ExtendedAttribute: 8192;
    /**
     * Any other error of the CSS grammar: `div ! .x`, `.1x`, `#123`.
     */
    readonly OtherGrammar: 16384;
    /**
     * The reader could not finish. The selector counts as invalid.
     */
    readonly Unparsed: 32768;
    /**
     * All bits that mean an invalid selector: the first nine, `OtherGrammar` and `Unparsed`.
     */
    readonly ErrorMask: 49663;
};
export type SelectorFact = typeof SelectorFact[keyof typeof SelectorFact];

/**
 * Bits of {@link SelectorReader.pseudoFlags}.
 */
export const PseudoFlag: {
    /**
     * Two colons.
     */
    readonly Element: 1;
    /**
     * With parentheses.
     */
    readonly Functional: 2;
};
export type PseudoFlag = typeof PseudoFlag[keyof typeof PseudoFlag];

/**
 * Reads facts about the selector of a cosmetic rule, on the tokens that the rule already has.
 */
export class SelectorReader {
    constructor(limits?: ParserLimits);

    /**
     * Reads the selector list of an element hiding rule, or the one in front of the declarations of a CSS injection
     * rule. With a bit of `ErrorMask` set, the other bits and the pseudo-classes describe only the text in front of the
     * first error. The call changes neither the cursor nor what {@link materialize} returns.
     *
     * @returns Bits of {@link SelectorFact}, 0 for other types of rules.
     */
    read(cursor: CosmeticCursor): number;

    /**
     * Number of pseudo-classes and pseudo-elements.
     */
    readonly pseudoCount: number;

    pseudoNameStart(i: number): number;

    pseudoNameEnd(i: number): number;

    /**
     * Bits of {@link PseudoFlag}.
     */
    pseudoFlags(i: number): number;

    release(): void;
}

/**
 * What a network pattern is.
 */
export const NetworkPatternKind: {
    readonly Basic: 1;
    readonly Regex: 2;
};
export type NetworkPatternKind = typeof NetworkPatternKind[keyof typeof NetworkPatternKind];

/**
 * Kinds of parts of a network pattern, one for each node type of `NetworkPatternPart`.
 */
export const NetworkPatternPartKind: {
    readonly DomainAnchor: 1;
    readonly StartAnchor: 2;
    readonly EndAnchor: 3;
    readonly Wildcard: 4;
    readonly Separator: 5;
    readonly Verbatim: 6;
};
export type NetworkPatternPartKind = typeof NetworkPatternPartKind[keyof typeof NetworkPatternPartKind];

/**
 * Reads the parts of a network pattern. It keeps no reference to the source. Before the first read, after `release()`
 * and after a read that threw, `kind` and `partCount` are a `TypeError`.
 */
export class NetworkPatternReader {
    /**
     * Returns `Basic` with 0 parts for an empty pattern, and `Regex` for a regular expression, which has no parts.
     */
    read(source: string, start: number, end: number): NetworkPatternKind;

    /**
     * Result of the last read.
     */
    readonly kind: NetworkPatternKind;

    readonly partCount: number;

    partKind(i: number): NetworkPatternPartKind;

    partStart(i: number): number;

    partEnd(i: number): number;

    release(): void;
}

/**
 * Reads list values of modifiers, with the same grammar, codes and ranges as the list parsers of the root entry.
 */
export class ValueListReader {
    constructor(limits?: ParserLimits);

    /**
     * Reads the value of `$domain`, `$from`, `$denyallow`, `$to` or `$top`. The result `null` means that it is valid.
     */
    readDomainList(source: string, start: number, end: number): SyntaxErrorCode | null;

    /**
     * Reads the value of `$app`, `$method` or `$stealth`. The result `null` means that it is valid.
     */
    readPipeList(source: string, start: number, end: number): SyntaxErrorCode | null;

    /**
     * 0 after an error.
     */
    readonly itemCount: number;

    /**
     * Without the `~`.
     */
    itemStart(i: number): number;

    itemEnd(i: number): number;

    isItemNegated(i: number): boolean;

    /**
     * Only after `readDomainList`, else a `TypeError`.
     */
    itemKind(i: number): DomainItemKind;

    /**
     * The offset -1 stands for a valid list.
     */
    readonly errorStart: number;

    /**
     * The offset -1 stands for a valid list.
     */
    readonly errorEnd: number;

    release(): void;
}

// ---------------------------------------------------------------------------------------------------------------------
// Lines
//
// LF, CRLF and a lone CR end a line. FF, VT, NBSP, U+0085, U+2028 and U+2029 do not. The scanner, the list parser and
// the converters use these three functions.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Offset of the first line: 1 after a byte order mark, else 0.
 */
export function firstLineStart(source: string): number;

/**
 * Offset of the next LF or CR at or after `from`, else `source.length`.
 */
export function findLineEnd(source: string, from: number): number;

/**
 * Offset after the terminator at `at`. The result is `at` when no terminator starts there.
 */
export function skipLineBreak(source: string, at: number): number;
