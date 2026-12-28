/**
 * @file FilterListPipeline — full pipeline for parsing filter lists into AST.
 *
 * Wraps `FilterListScanner` and builds the rules with `RuleAstBuilder`.
 * Supports tolerant mode (invalid rules → `InvalidRule` nodes).
 */

import type { ParserCapacity } from '../ast-builder/capacity';
import { RuleAstBuilder } from '../ast-builder/rule';
import { FilterListScanner } from '../cursor/filter-list-scanner';
import {
    type AnyRule,
    type FilterList,
    type InvalidRule,
    type InvalidRuleError,
    NodeType,
    RuleCategory,
} from '../nodes';
import { BOM, CR, LF } from '../shared/constants';
import { asError } from '../shared/error';
import type { ParserContext } from '../structural/context';
import { type RuleKind } from '../structural/rule';
import { SYNTAX_UNKNOWN } from '../vocabulary/syntax-flags';

import type { FilterListParseOptions } from './filter-list-options';

/**
 * When `options.tolerant` is omitted, the pipeline runs in tolerant mode:
 * rules that fail to parse are wrapped in `InvalidRule` nodes instead of
 * propagating the exception to the caller.
 */
const DEFAULT_TOLERANT = true;

/**
 * FilterListPipeline — parses a filter list source into a `FilterList` AST node.
 *
 * Owns a `FilterListScanner` and builds the rules with `RuleAstBuilder`.
 *
 * @example
 * ```typescript
 * const pipeline = new FilterListPipeline();
 * const ast = pipeline.parse(source);
 * // ast.children contains all parsed rules
 * ```
 */
export class FilterListPipeline {
    /**
     * Underlying scanner instance.
     */
    private scanner: FilterListScanner;

    /**
     * Creates a new filter list pipeline.
     *
     * @param capacity Optional capacity configuration forwarded to the scanner.
     */
    constructor(capacity?: ParserCapacity) {
        this.scanner = new FilterListScanner(capacity);
    }

    /**
     * Parse a filter list source string into a `FilterList` AST node.
     *
     * Every line is a child, also an empty or an invalid one. LF, CRLF and a
     * lone CR end a line. A line break at the end of the source starts no new
     * line, and an empty source has no lines. A byte order mark at the start of
     * the source is not part of the first rule, `byteOrderMark` keeps it.
     *
     * @param source Full filter list source string.
     * @param options Parse options (location, tolerant mode, etc.).
     *
     * @returns `FilterList` AST node with all rules as children.
     *
     * @throws If `tolerant` is `false` and a rule has a syntax error.
     */
    public parse(source: string, options?: FilterListParseOptions): FilterList {
        const tolerant = options?.tolerant ?? DEFAULT_TOLERANT;
        const children: AnyRule[] = [];

        this.scanner.scan(
            source,
            (kind: RuleKind, lineStart: number, lineEnd: number, ctx: ParserContext) => {
                // Errors thrown here (AST builder errors, capacity overflows)
                // are routed to the scanner's `onRuleError` callback in tolerant
                // mode, or propagate out of `parse()` in strict mode.
                children.push(RuleAstBuilder.build(ctx, kind, lineStart, lineEnd, options));
            },
            (lineStart: number, lineEnd: number) => {
                children.push(RuleAstBuilder.buildEmpty(lineStart, lineEnd, options));
            },
            tolerant
                ? (e: unknown, lineStart: number, lineEnd: number) => {
                    options?.onParseError?.(e, lineStart, lineEnd);
                    children.push(FilterListPipeline.createInvalidRule(
                        source,
                        lineStart,
                        lineEnd,
                        asError(e),
                        options,
                    ));
                }
                : undefined,
            options,
        );

        return FilterListPipeline.createFilterList(children, source, options);
    }

    /**
     * Create an InvalidRule node from an error.
     *
     * @param source Full source string.
     * @param lineStart Source offset where the line of the rule starts.
     * @param lineEnd Source offset where the line ends, without its line break.
     * @param error The error that occurred.
     * @param options Parse options.
     *
     * @returns InvalidRule AST node.
     */
    private static createInvalidRule(
        source: string,
        lineStart: number,
        lineEnd: number,
        error: Error,
        options?: FilterListParseOptions,
    ): InvalidRule {
        const errNode: InvalidRuleError = {
            type: NodeType.InvalidRuleError,
            name: error.name || 'SyntaxError',
            message: error.message,
        };
        if (options?.isLocIncluded) {
            errNode.start = lineStart;
            errNode.end = lineEnd;
        }
        const result: InvalidRule = {
            type: NodeType.InvalidRule,
            category: RuleCategory.Invalid,
            syntax: SYNTAX_UNKNOWN,
            raw: source.slice(lineStart, lineEnd),
            error: errNode,
        };
        if (options?.isLocIncluded) {
            result.start = lineStart;
            result.end = lineEnd;
        }
        return result;
    }

    /**
     * Create the final FilterList node.
     *
     * @param children Child rule nodes.
     * @param source Full source string.
     * @param options Parse options.
     *
     * @returns FilterList AST node.
     */
    private static createFilterList(
        children: AnyRule[],
        source: string,
        options?: FilterListParseOptions,
    ): FilterList {
        const result: FilterList = {
            type: NodeType.FilterList,
            children,
            byteOrderMark: source.startsWith(BOM),
            trailingLineBreak: source.endsWith(LF) || source.endsWith(CR),
        };
        if (options?.isLocIncluded) {
            result.start = 0;
            result.end = source.length;
        }
        return result;
    }

    /**
     * Release any extra memory grown during previous parses.
     * Shrinks all buffers back to constructor-time defaults and drops the
     * last parsed list, so the pipeline does not keep it alive. Call it when
     * a list is done with, before the pipeline is used for the next one.
     */
    public reset(): void {
        this.scanner.reset();
    }
}
