/**
 * @file Contract of the entry `@adguard/agtree/values` in 6.0.0. Nothing here is implemented or exported yet.
 *
 * The entry reads the syntax of modifier values: spans and codes. It does not unescape, change case, create a `RegExp`
 * or know products.
 */

import { type SyntaxErrorCode } from './index';

/**
 * Parts of a modifier value. Their ranges leave out the `/` around them and the `~` at the start of the value.
 */
export const ValuePart: {
    readonly Pattern: 'Pattern';
    readonly Replacement: 'Replacement';
    readonly Flags: 'Flags';
    /**
     * Value of `$removeparam` without the `~`, if it is not a regular expression.
     */
    readonly Literal: 'Literal';
};
export type ValuePart = typeof ValuePart[keyof typeof ValuePart];

/**
 * Reads one value at a time. The results are valid until the next read or `release()`. A range that is reversed,
 * negative, no integer or outside of the source is a `RangeError`.
 *
 * Some values that only uBlock Origin accepts are not split: a value in quotes (`"`, `'` or a backtick, the same at
 * both ends), `$replace=json:…` and `$replace=jsonl:…`. The result is always `UnexpectedToken`, although the parsers
 * accept the rule. A minor release may add support for them.
 */
export class ValueReader {
    /**
     * Reads a `$replace` value of the form `/pattern/replacement/flags`. The result `null` means that the text has this
     * form. A value that does not start with `/` is `UnexpectedToken`, and the range is its first character.
     *
     * The parts are always `Pattern`, `Replacement` and `Flags`, in this order. Each one can be empty: `/a/b/` has
     * `Flags` with an empty range at the end of the value.
     */
    readRegexSubstitution(source: string, start: number, end: number): SyntaxErrorCode | null;

    /**
     * Reads the value of `$removeparam`: an optional `~`, then `/pattern/flags` or a literal. The result `null` means
     * that the text has this form. A value in quotes is `UnexpectedToken`, and the range is the first quote. A `~`
     * alone is `EmptyValue`, and `/abc` is `UnterminatedRegex`. Any other literal is not checked: whether it can
     * contain `|` or `=` depends on the product.
     *
     * The parts are `Pattern` and `Flags` for a regular expression, in this order and also with empty flags, and one
     * `Literal` for a literal.
     */
    readRemoveParam(source: string, start: number, end: number): SyntaxErrorCode | null;

    /**
     * `false` after an error.
     */
    readonly isNegated: boolean;

    /**
     * 0 after an error, so there are never only some of the parts.
     */
    readonly partCount: number;

    partKind(i: number): ValuePart;

    partStart(i: number): number;

    partEnd(i: number): number;

    /**
     * Whether the part contains a backslash escape. The caller resolves it.
     */
    partHasEscapes(i: number): boolean;

    /**
     * The offset -1 stands for a valid value.
     */
    readonly errorStart: number;

    /**
     * The offset -1 stands for a valid value.
     */
    readonly errorEnd: number;

    release(): void;
}
