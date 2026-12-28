/**
 * @file Contract of the entry `@adguard/agtree/converter` in 6.0.0. Nothing here is implemented or exported yet.
 *
 * The functions over texts, lists and nodes are also exported from the root entry. `StructuralConverter`,
 * `RuleConversion` and `ListConversionBuilder` need cursors, so they are only here.
 *
 * Lifetimes: a result of `StructuralConverter` and all its forms are valid together, until the next `convert()` or
 * `release()`, or until the parser or scanner of the input advances, whichever comes first. One converter serves one
 * scan at a time. A form that is kept longer is not detected and reads other data. A `ListConversion` and
 * `RuleConversion.text` own their strings and hold no reference to the source.
 */

import { type InvalidCursor, type RuleCursor } from './cursor';

import { type AnyRule, type DeepReadonly, type ParserLimits } from './index';

/**
 * Syntax to convert to.
 */
export const ConversionTarget: {
    readonly AdGuard: 'AdGuard';
    readonly UblockOrigin: 'UblockOrigin';
};
export type ConversionTarget = typeof ConversionTarget[keyof typeof ConversionTarget];

/**
 * Outcome for one rule.
 */
export const ConversionStatus: {
    /**
     * The rule stays as it is. This does not mean that it is valid for the target.
     */
    readonly Unchanged: 0;
    /**
     * The rule was translated without a known loss. The target may still not support a modifier of it.
     */
    readonly Converted: 1;
    /**
     * The rule was translated, and something was dropped or widened. The diagnostic says where.
     */
    readonly Lossy: 2;
    /**
     * The target has no form for the rule.
     */
    readonly Unsupported: 3;
    /**
     * The rule is not valid.
     */
    readonly Invalid: 4;
};
export type ConversionStatus = typeof ConversionStatus[keyof typeof ConversionStatus];

/**
 * Reason of a diagnostic.
 */
export const ConversionDiagnosticCode: {
    readonly UnsupportedForTarget: 'UnsupportedForTarget';
    readonly LossyRemap: 'LossyRemap';
    /**
     * Any syntax error. The range is that of the error, and `parseRule` on the line gives its code and text.
     */
    readonly InvalidRule: 'InvalidRule';
    /**
     * The rule was kept as written, because a limit stopped the conversion.
     */
    readonly KeptUnchanged: 'KeptUnchanged';
};
export type ConversionDiagnosticCode = typeof ConversionDiagnosticCode[keyof typeof ConversionDiagnosticCode];

/**
 * Outcome of {@link StructuralConverter.convert}.
 */
export interface RuleConversion {
    readonly status: ConversionStatus;
    /**
     * Number of forms: 1 for `Unchanged`, at least 1 for `Converted` and `Lossy`, 0 for `Unsupported` and `Invalid`
     * and after `release()`.
     */
    readonly count: number;
    /**
     * Form `k`, the same object on every call. For `Unchanged` it is the input itself. Else its `source` is `text`, and
     * it has the options of the input with the dialect AdGuard, so `materialize` treats it like a parsed rule. Another
     * index than `[0, count)` is a `RangeError`.
     */
    get(k: number): RuleCursor;
    /**
     * All forms, each followed by LF. Empty unless the rule was converted.
     */
    readonly text: string;
    /**
     * `null` for `Converted`, and for `Unchanged` unless the rule was kept because of a limit.
     */
    readonly diagnosticCode: ConversionDiagnosticCode | null;
    /**
     * Relative to the first character of the rule. The value -1 stands for the whole rule.
     */
    readonly diagnosticStart: number;
    /**
     * Relative to the first character of the rule. The value -1 stands for the whole rule.
     */
    readonly diagnosticEnd: number;
}

/**
 * Converts parsed rules to AdGuard syntax, without nodes.
 */
export class StructuralConverter {
    constructor(limits?: ParserLimits);

    /**
     * Converts the current rule of the cursor. It returns the same object on every call and never throws because of the
     * rule. The result does not depend on the options of the input, but the input must have been parsed with all
     * dialects, else it is a `TypeError`. An {@link InvalidCursor} gives `Invalid` with the range of its error. The
     * cursor of a skipped rule is a `TypeError`. A form that would not parse as AdGuard syntax is never returned.
     */
    convert(cursor: RuleCursor | InvalidCursor): RuleConversion;

    /**
     * Drops every reference to a text and shrinks the buffers. The converter can be used again.
     */
    release(): void;
}

/**
 * Why a rule was not converted exactly.
 */
export interface RuleTextDiagnostic {
    readonly code: ConversionDiagnosticCode;
    /**
     * Relative to the first character of the trimmed rule. The value -1 stands for the whole rule.
     */
    readonly start: number;
    /**
     * Relative to the first character of the trimmed rule. The value -1 stands for the whole rule.
     */
    readonly end: number;
}

/**
 * The same for a line of a list.
 */
export interface ConversionDiagnostic extends RuleTextDiagnostic {
    /**
     * Number of the line, from 0.
     */
    readonly line: number;
}

/**
 * Outcome for a list, as plain data. `structuredClone` keeps it, and so do storages that work in the same way, such as
 * IndexedDB. `JSON` does not, because it writes a typed array as an object with the keys `0`, `1`, ….
 */
export interface ListConversion {
    readonly format: 2;
    readonly target: ConversionTarget;
    /**
     * Result of {@link getConverterFingerprint} of the converter that created this.
     */
    readonly fingerprint: string;
    /**
     * Number that the caller gave, to find the source again.
     */
    readonly sourceTag: number;
    readonly lineCount: number;
    /**
     * Lines whose status is not `Unchanged`, ascending.
     */
    readonly lines: Int32Array;
    /**
     * Number of forms per entry of `lines`.
     */
    readonly formCounts: Int32Array;
    /**
     * Status per entry of `lines`.
     */
    readonly status: Uint8Array;
    /**
     * All forms in the order of the lines, each followed by LF.
     */
    readonly forms: string;
    /**
     * Form `j` ends here, before its LF. It starts at 0, or one after the end of form `j - 1`.
     */
    readonly formEnds: Int32Array;
    readonly diagnostics: readonly ConversionDiagnostic[];
}

/**
 * Options of {@link ListConversionBuilder} and {@link convertFilterList}.
 */
export interface ListConversionOptions {
    /**
     * Default 0.
     */
    readonly sourceTag?: number;
}

/**
 * Collects the results of a {@link StructuralConverter} for a list.
 */
export class ListConversionBuilder {
    constructor(options?: ListConversionOptions);

    /**
     * Copies a result. Lines must ascend strictly, else it is a `RangeError`. An `Unchanged` result adds nothing to
     * `lines`, only its diagnostic if it has one.
     */
    add(line: number, conversion: RuleConversion): void;

    /**
     * Returns the result and starts again. `lineCount` must be greater than every added line.
     */
    finish(lineCount: number): ListConversion;
}

/**
 * Common fields of the outcome for one rule.
 */
export interface ConversionOutcomeBase {
    readonly status: ConversionStatus;
    /**
     * `null` for `Converted`, and for `Unchanged` unless the rule was kept because of a limit. Every other status has
     * one.
     */
    readonly diagnostic: RuleTextDiagnostic | null;
}

/**
 * Outcome for the text of a rule.
 */
export interface RuleTextConversion extends ConversionOutcomeBase {
    /**
     * The rules that replace the text: one for `Unchanged`, the trimmed text, at least one for `Converted` and `Lossy`,
     * and none for `Unsupported` and `Invalid`. If a rule calls several scriptlets, their rules have the same order. In
     * all other cases, the order has no meaning, but it is always the same for the same rule.
     */
    readonly forms: readonly string[];
}

/**
 * Outcome for the node of a rule.
 */
export interface RuleNodeConversion extends ConversionOutcomeBase {
    /**
     * The rules that replace the node, with the same number and order as {@link RuleTextConversion.forms}. For
     * `Unchanged` it is the input node itself, so the nodes are readonly. `cloneNode` gives a copy that can be changed.
     */
    readonly result: readonly DeepReadonly<AnyRule>[];
}

/**
 * Converts a list to AdGuard syntax.
 */
export function convertFilterList(text: string, options?: ListConversionOptions): ListConversion;

/**
 * Converts one rule to AdGuard syntax. It never throws because of the rule.
 */
export function convertRuleText(text: string): RuleTextConversion;

/**
 * Converts a node. It never changes the input. It never throws because of the rule, except for a node that
 * `generateRule` refuses, which is a `TypeError`. To AdGuard syntax it converts the generated text, read with the
 * default options, so `syntax` of the node does not matter. To uBlock Origin syntax, a rule with a `CssInvalid` is
 * `Invalid`.
 */
export function convertRule(node: DeepReadonly<AnyRule>, target: ConversionTarget): RuleNodeConversion;

/**
 * Forms of a line: `null` for `Unchanged`, an empty list for `Unsupported` and `Invalid`.
 */
export function getConvertedForms(conversion: ListConversion, line: number): readonly string[] | null;

/**
 * Writes the converted list. `text` is the text that was converted, and its terminators are kept: each form ends with
 * the one of its line. On a last line without a terminator, LF separates the forms. A line without forms, `Unsupported`
 * or `Invalid`, stays as it is.
 */
export function listConversionToText(conversion: ListConversion, text: string): string;

/**
 * Hash of the converter, its data and targets, and the tokenizer and structural parser that it uses. If a stored result
 * has another fingerprint, it is out of date. Changes of the validator or the generator do not change the hash.
 */
export function getConverterFingerprint(): string;

/**
 * English text for a code.
 */
export function getConversionMessage(code: ConversionDiagnosticCode): string;

/**
 * Names of all modifiers that the conversion to AdGuard syntax replaces with the modifier `name` or its negation, for
 * example `inline-font` and `inline-script` for `csp`, or `1p`, `3p` and `first-party` for `third-party`. Some of them
 * are not aliases in the compatibility tables. The array is empty if there are none.
 */
export function getModifierAliases(name: string): readonly string[];

/**
 * Result of {@link parseConversionSourceMap}.
 */
export interface StoredConversionSourceMap {
    /**
     * Text of every line that was converted, in the order of the list.
     */
    readonly originals: readonly string[];
    /**
     * Origin of every line that the conversion wrote. The key is the offset of its first character in the converted
     * list, from 0. The value is the index of the original line in `originals`, from 0. The forms of one line have the
     * same value. Lines that were not converted have no key.
     */
    readonly conversions: Readonly<Record<number, number>>;
}

/**
 * Reads conversion data that version 5 stored. It throws a `TypeError` for other data, for a key of `conversions` that
 * is not an integer from 0, and for a value that is not an index of `originals`. Only version 6 has this function.
 */
export function parseConversionSourceMap(value: unknown): StoredConversionSourceMap;
