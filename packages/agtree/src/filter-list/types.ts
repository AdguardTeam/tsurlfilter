/**
 * @file Types for the filter-list scanner and pipeline.
 */

import type { ParseOptions } from '../ast-builder/options';
import type { RuleKind } from '../parser/classifier';

import type { ScanErrorCallback } from './scanner';

/**
 * Information about a scanned rule, passed to the scanner callback.
 *
 * The `ParserContext.data` buffer is populated with the structural parse
 * result for this rule and is only valid during the callback invocation.
 */
export interface ScannedRuleInfo {
    /**
     * Structural classification of the rule.
     */
    kind: RuleKind;

    /**
     * Source offset where the line of the rule starts. White space before the
     * rule is part of the line.
     */
    lineStart: number;

    /**
     * Source offset where the line of the rule ends, without its line break.
     * White space after the rule is part of the line.
     */
    lineEnd: number;
}

/**
 * Options for `FilterListPipeline.parse()`.
 *
 * Extends the standard `ParseOptions` with filter-list-specific flags.
 */
export interface FilterListParseOptions extends ParseOptions {
    /**
     * When `true` (default), syntax errors in individual rules produce
     * `InvalidRule` nodes instead of throwing.
     * When `false`, the first syntax error throws immediately.
     */
    tolerant?: boolean;

    /**
     * Optional callback invoked for every rule that fails to parse in
     * tolerant mode, before the rule is wrapped into an `InvalidRule` node.
     * Receives structural parser errors, AST builder errors, and parser
     * buffer overflows. If the callback throws, the exception propagates out
     * of `parse()`.
     */
    onParseError?: ScanErrorCallback;
}
