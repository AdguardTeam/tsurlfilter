/**
 * @file Types for the filter-list scanner and pipeline.
 */

import type { ScanErrorCallback } from '../cursor/filter-list-scanner';
import type { ParseOptions } from '../options/parse-options';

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
