/**
 * @file FilterListScanner — structural scanning of filter lists.
 *
 * Splits the source into lines, then tokenizes the rule of every line and runs
 * the structural parser for it. Only plain network rules, e.g. `||example.com^`,
 * are read without tokens. Invokes a callback with the populated `ParserContext`.
 *
 * The buffers are reused for every rule, so scanning allocates little. Some rules
 * need helper values, e.g. `collectRegexValueRegions()` creates an array for
 * some rules with a regexp value. The callback may allocate too.
 */

/* eslint-disable no-bitwise */

import type { ParserCapacity } from '../ast-builder/capacity';
import {
    CapacityOverflowError,
    REGION_DOMAINS,
    REGION_MODIFIERS,
    REGION_SCRIPTLET_BODY,
    REGION_TOKENS,
} from '../errors/capacity-overflow-error';
import type { CapacityRegion } from '../errors/capacity-overflow-error';
import {
    MAX_DOMAIN_CAPACITY,
    MAX_MODIFIER_CAPACITY,
    MAX_SCRIPTLET_BODY_CAPACITY,
    MAX_TOKEN_CAPACITY,
} from '../limits';
import type { RuleParserOptions } from '../options/rule-parser-options';
import { findLineEnd } from '../shared/lines/find-line-end';
import { firstLineStart } from '../shared/lines/first-line-start';
import { skipLineBreak } from '../shared/lines/skip-line-break';
import { findRuleEnd, findRuleStart } from '../shared/rule-range';
import {
    createParserContext,
    CTX_STATUS_HARD_CAP,
    CTX_STATUS_OK,
    CTX_STATUS_OVERFLOW,
    initParserContext,
    resetCtxData,
    updateTokenArrays,
} from '../structural/context';
import type { ParserContext } from '../structural/context';
import { DEFAULT_DOMAIN_CAPACITY, DEFAULT_MODIFIER_CAPACITY } from '../structural/cosmetic/constants';
import { PlainNetworkRuleFastPath } from '../structural/network/plain-network-rule';
import { SeparatorFinder } from '../structural/network/separator-finder';
import { RuleKind, StructuralRuleParser } from '../structural/rule';
import { Tokenizer } from '../tokenizer/tokenizer';

/**
 * Error message used when the data buffer (modifiers / domains / scriptlet
 * body) overflows at current capacity and `grow` is `false`.
 */
const ERR_DATA_BUFFER_OVERFLOW = 'Parser data buffer overflow: rule too large for current capacity';

/**
 * Initial number of tokens that the buffers hold. Most rules have 5–50 tokens,
 * and the buffers grow for a longer one.
 */
const DEFAULT_TOKEN_CAPACITY = 2048;

/**
 * Callback type for the scanner.
 *
 * @param kind Structural classification of the rule.
 * @param lineStart Source offset where the line of the rule starts. White space
 *   before the rule is part of the line.
 * @param lineEnd Source offset where the line ends, without its line break.
 *   White space after the rule is part of the line.
 * @param ctx Parser context with `ctx.data` populated for this rule.
 *   Only valid during the callback — will be overwritten on the next rule.
 */
export type ScanCallback = (
    kind: RuleKind,
    lineStart: number,
    lineEnd: number,
    ctx: ParserContext,
) => void;

/**
 * Callback type for empty lines.
 *
 * @param lineStart Source offset where the empty line starts.
 * @param lineEnd Source offset where the empty line ends, without its line break.
 */
export type EmptyLineCallback = (lineStart: number, lineEnd: number) => void;

/**
 * Callback type for per-rule parse failures.
 *
 * Called when a rule cannot be parsed:
 * - the structural parser ({@link StructuralRuleParser.parse}) throws,
 * - an AST builder invoked from the rule callback throws,
 * - a parser buffer overflows its hard cap.
 *
 * The range of the line is passed so the caller can construct an
 * `InvalidRule` node. If the callback itself throws, the exception propagates
 * out of `scan()` (and out of `FilterListPipeline.parse()`).
 *
 * @param error The thrown error.
 * @param lineStart Source offset where the line of the rule starts.
 * @param lineEnd Source offset where the line ends, without its line break.
 */
export type ScanErrorCallback = (
    error: unknown,
    lineStart: number,
    lineEnd: number,
) => void;

/**
 * FilterListScanner — scans a filter list source structurally without
 * building AST nodes.
 *
 * Owns a `Tokenizer` and `ParserContext`, processes the source line by line,
 * and invokes a callback for each rule with `ctx.data` populated. Every rule is
 * parsed separately, so it is read exactly as if it was parsed alone. Only the
 * first `ctx.tokenCount` tokens in the buffers belong to the rule. A plain network
 * rule usually has none, see `PlainNetworkRuleFastPath`.
 *
 * @example
 * ```typescript
 * const scanner = new FilterListScanner();
 * scanner.scan(source, (kind, lineStart, lineEnd) => {
 *     console.log(kind, source.slice(lineStart, lineEnd));
 * }, () => {});
 * ```
 */
export class FilterListScanner {
    /**
     * Tokenizer instance (reused per rule).
     */
    private tokenizer: Tokenizer;

    /**
     * Parser context (reused per rule).
     */
    private ctx: ParserContext;

    /**
     * Whether buffers may grow dynamically.
     */
    private grow: boolean;

    /**
     * Default item (modifier) capacity for reset().
     */
    private defaultItemCap: number;

    /**
     * Default domain capacity for reset().
     */
    private defaultDomainCap: number;

    /**
     * Default scriptlet body capacity for reset().
     */
    private defaultScriptletCap: number;

    /**
     * Creates a new filter list scanner.
     *
     * @param capacity Optional capacity configuration.
     */
    constructor(capacity?: ParserCapacity) {
        const tokenCap = capacity?.tokenCapacity ?? DEFAULT_TOKEN_CAPACITY;
        const itemCap = capacity?.itemCapacity ?? DEFAULT_MODIFIER_CAPACITY;
        const domainCap = capacity?.secondaryCapacity ?? DEFAULT_DOMAIN_CAPACITY;
        this.grow = capacity?.grow ?? true;
        this.defaultItemCap = itemCap;
        this.defaultDomainCap = domainCap;
        this.tokenizer = new Tokenizer(tokenCap);
        this.ctx = createParserContext(tokenCap, itemCap, domainCap, undefined, this.grow, this.tokenizer);
        this.defaultScriptletCap = this.ctx.maxScriptletBody;
    }

    /**
     * Scan all rules in a filter list source string.
     *
     * For each rule:
     * 1. Tokenizes the line without its padding (reuses buffer).
     * 2. Runs the structural parser (populates `ctx.data`). For a plain network
     *    rule, `PlainNetworkRuleFastPath` usually does this without the first step.
     * 3. Invokes `onRule(kind, lineStart, lineEnd, ctx)` — caller reads `ctx.data` NOW.
     * 4. `ctx.data` is overwritten on the next rule.
     *
     * Empty lines invoke `onEmptyLine` instead of `onRule`.
     * Structural parse errors invoke `onRuleError` when provided; otherwise
     * they propagate as exceptions. The reported ranges cover the whole line
     * without its line break.
     *
     * LF, CRLF and a lone CR end a line, and nothing else. A leading byte order
     * mark is not part of the first line, and a line break at the end of the
     * source starts no new line.
     *
     * @param source Full filter list source string.
     * @param onRule Callback for each non-empty rule.
     * @param onEmptyLine Callback for each empty line.
     * @param onRuleError Optional callback for structural parse errors per rule.
     * @param options Structural parser options forwarded per-rule.
     */
    public scan(
        source: string,
        onRule: ScanCallback,
        onEmptyLine: EmptyLineCallback,
        onRuleError?: ScanErrorCallback,
        options?: RuleParserOptions,
    ): void {
        // Release the last list. A list with only blank lines and plain network
        // rules needs no tokens, so it does not replace the text of the tokenizer.
        initParserContext(this.ctx, source, null);
        this.tokenizer.source = '';

        const { length } = source;
        // Not shared between the scans, because a callback can start another one
        const separatorFinder = new SeparatorFinder(source);

        let lineStart = firstLineStart(source);

        while (lineStart < length) {
            const lineEnd = findLineEnd(source, lineStart);
            this.scanLine(source, lineStart, lineEnd, separatorFinder, onRule, onEmptyLine, onRuleError, options);
            lineStart = skipLineBreak(source, lineEnd);
        }
    }

    /**
     * Parses one line and invokes one of the callbacks.
     *
     * @param source Full filter list source string.
     * @param lineStart Inclusive start offset of the line.
     * @param lineEnd Offset of the line break, or the source length.
     * @param separatorFinder Finder for the source.
     * @param onRule Callback for a non-empty rule.
     * @param onEmptyLine Callback for an empty line.
     * @param onRuleError Optional callback for errors.
     * @param options Structural parser options.
     */
    private scanLine(
        source: string,
        lineStart: number,
        lineEnd: number,
        separatorFinder: SeparatorFinder,
        onRule: ScanCallback,
        onEmptyLine: EmptyLineCallback,
        onRuleError?: ScanErrorCallback,
        options?: RuleParserOptions,
    ): void {
        const start = findRuleStart(source, lineStart, lineEnd);
        if (start >= lineEnd) {
            onEmptyLine(lineStart, lineEnd);
            return;
        }
        const end = findRuleEnd(source, start, lineEnd);

        const { tokenizer, ctx } = this;

        try {
            if (
                !options?.ignoreNetwork
                && PlainNetworkRuleFastPath.tryParse(ctx, source, start, end, separatorFinder)
            ) {
                onRule(RuleKind.Network, lineStart, lineEnd, ctx);
                return;
            }

            const tokenCount = tokenizer.tokenizeRange(source, start, end, this.grow, lineStart);
            initParserContext(ctx, source, tokenizer, start);

            const kind = StructuralRuleParser.parse(ctx, 0, tokenCount, 0, options);
            const overflowError = FilterListScanner.checkCtxStatus(ctx);
            if (overflowError !== null) {
                throw overflowError;
            }

            onRule(kind, lineStart, lineEnd, ctx);
        } catch (error: unknown) {
            updateTokenArrays(ctx, tokenizer);
            if (!onRuleError) {
                throw error;
            }
            onRuleError(error, lineStart, lineEnd);
        }
    }

    /**
     * Return the hard cap for a given capacity region.
     *
     * @param region The capacity region.
     *
     * @returns The hard cap for the region.
     */
    private static hardCapForRegion(region: CapacityRegion): number {
        switch (region) {
            case REGION_TOKENS: return MAX_TOKEN_CAPACITY;
            case REGION_MODIFIERS: return MAX_MODIFIER_CAPACITY;
            case REGION_DOMAINS: return MAX_DOMAIN_CAPACITY;
            case REGION_SCRIPTLET_BODY: return MAX_SCRIPTLET_BODY_CAPACITY;
            default: return MAX_TOKEN_CAPACITY;
        }
    }

    /**
     * Check `ctx.status` after a `StructuralRuleParser.parse()` call and convert any
     * overflow condition into an `Error` (or `CapacityOverflowError`).
     *
     * Resets `ctx.status` and `ctx.overflowRegion` before returning so the
     * context is safe to reuse for the next rule.
     *
     * @param ctx The parser context to inspect.
     *
     * @returns `null` when the parse was clean; an `Error` instance when an
     *   overflow was detected.
     */
    private static checkCtxStatus(ctx: ParserContext): Error | null {
        if (ctx.status === CTX_STATUS_HARD_CAP) {
            const { overflowRegion } = ctx;
            // eslint-disable-next-line no-param-reassign
            ctx.status = CTX_STATUS_OK;
            // eslint-disable-next-line no-param-reassign
            ctx.overflowRegion = undefined;
            const region: CapacityRegion = overflowRegion ?? REGION_TOKENS;
            const hardCap = FilterListScanner.hardCapForRegion(region);
            return new CapacityOverflowError(region, hardCap + 1, hardCap);
        }
        if (ctx.status === CTX_STATUS_OVERFLOW) {
            // eslint-disable-next-line no-param-reassign
            ctx.status = CTX_STATUS_OK;
            return new Error(ERR_DATA_BUFFER_OVERFLOW);
        }
        return null;
    }

    /**
     * Release any extra memory grown during previous scans.
     * Shrinks all buffers back to constructor-time defaults and drops the
     * last scanned source, which is the whole filter list.
     */
    public reset(): void {
        this.tokenizer.reset();
        resetCtxData(
            this.ctx,
            this.defaultItemCap,
            this.defaultDomainCap,
            this.defaultScriptletCap,
            this.tokenizer,
        );
    }
}

/**
 * Test-only access to the reusable scanner buffers.
 *
 * @internal
 */
export const filterListScannerTestAccess = {
    /**
     * Returns the scanner context without changing its state.
     *
     * @param scanner Scanner to inspect.
     *
     * @returns Current parser context.
     */
    getContext(scanner: FilterListScanner): ParserContext {
        return (scanner as unknown as {
            /**
             * Private parser context.
             */
            ctx: ParserContext;
        }).ctx;
    },

    /**
     * Returns the tokenizer without changing its state.
     *
     * @param scanner Scanner to inspect.
     *
     * @returns Current tokenizer.
     */
    getTokenizer(scanner: FilterListScanner): Tokenizer {
        return (scanner as unknown as {
            /**
             * Private tokenizer.
             */
            tokenizer: Tokenizer;
        }).tokenizer;
    },
};
