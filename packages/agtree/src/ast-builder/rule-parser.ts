/**
 * @file High-level rule parser pipeline — public API wrapping the full pipeline.
 *
 * Owns the tokenizer buffers and parser context, reusing them across
 * calls for optimal performance.
 */

import { AdblockSyntaxError } from '../errors/adblock-syntax-error';
import { type AnyRule } from '../nodes';
import type { ParseOptions } from '../options/parse-options';
import { findLineEnd } from '../shared/lines/find-line-end';
import { firstLineStart } from '../shared/lines/first-line-start';
import { skipLineBreak } from '../shared/lines/skip-line-break';
import { findRuleEnd, findRuleStart, isBlankLine } from '../shared/rule-range';
import {
    createParserContext,
    initParserContext,
    resetCtxData,
    throwOnOverflow,
    updateTokenArrays,
} from '../structural/context';
import type { ParserContext } from '../structural/context';
import { DEFAULT_DOMAIN_CAPACITY, DEFAULT_MODIFIER_CAPACITY } from '../structural/cosmetic/constants';
import { isHostRuleCandidate } from '../structural/network/host-candidate';
import { PlainNetworkRuleFastPath } from '../structural/network/plain-network-rule';
import { RuleKind, StructuralRuleParser } from '../structural/rule';
import { Tokenizer } from '../tokenizer/tokenizer';

import type { ParserCapacity } from './capacity';
import { RuleAstBuilder } from './rule';

/**
 * Initial number of tokens that the buffers hold. They grow for a longer rule.
 */
const DEFAULT_TOKEN_CAPACITY = 1024;

/**
 * Creates the error for a rule with a line break in it.
 *
 * @param source Rule source text.
 * @param offset Offset of the line break.
 *
 * @returns Error with the range of the line break.
 */
function createLineBreakError(source: string, offset: number): AdblockSyntaxError {
    return new AdblockSyntaxError('A rule cannot contain a line break', offset, skipLineBreak(source, offset));
}

/**
 * Result of a structural-only parse. `ctx` is the shared buffer and is valid
 * only until the next parse/parseStructural call on this pipeline.
 */
export interface StructuralParseResult {
    /**
     * The classified rule kind.
     */
    kind: RuleKind;

    /**
     * Whether a network-classified rule is a host-rule candidate.
     */
    isHostCandidate: boolean;

    /**
     * The populated (shared) parser context.
     */
    ctx: ParserContext;
}

/**
 * High-level parser for adblock rules.
 *
 * Wraps the three-step pipeline (tokenize → parse → build AST) and
 * reuses internal buffers for performance. Automatically determines whether
 * the input is a comment, network, cosmetic, or empty rule.
 *
 * Supported cosmetic rule types:
 * - Element hiding (##, #@#, #?#, #@?#)
 * - Scriptlet injection (ADG #%#//scriptlet, UBO ##+js, ABP #$#)
 * - JS injection (ADG #%# without //scriptlet prefix).
 *
 * @example
 * ```typescript
 * const parser = new RuleParserPipeline();
 * const ast = parser.parse('||example.org^$script');   // NetworkRule
 * const cmt = parser.parse('! Title: My List');        // MetadataCommentRule
 * const emp = parser.parse('');                        // EmptyRule
 * ```
 */
export class RuleParserPipeline {
    /**
     * Tokenizer instance.
     */
    private tokenizer: Tokenizer;

    /**
     * Parser context.
     */
    private ctx: ParserContext;

    /**
     * Whether buffers may grow dynamically on overflow.
     */
    private grow: boolean;

    /**
     * Default modifier capacity (used by {@link reset} to restore original size).
     */
    private defaultItemCap: number;

    /**
     * Default domain capacity (used by {@link reset} to restore original size).
     */
    private defaultDomainCap: number;

    /**
     * Default scriptlet body capacity (used by {@link reset} to restore original size).
     */
    private defaultScriptletCap: number;

    /**
     * Creates a new rule parser.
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
        const scriptletCap = undefined; // use default (SCRIPTLET_BODY_DATA_CAPACITY)
        this.ctx = createParserContext(tokenCap, itemCap, domainCap, scriptletCap, this.grow, this.tokenizer);
        this.defaultScriptletCap = this.ctx.maxScriptletBody;
    }

    /**
     * Release any extra memory that was grown during previous parses and
     * reset internal state so the parser is ready for a new filter list.
     *
     * After calling this method, the parser's tokenizer and context buffers
     * shrink back to their constructor-supplied default capacities. Call this
     * at filter-list boundaries to prevent unbounded memory growth when
     * processing rules with unusually large domain/modifier lists.
     *
     * The last parsed source is released as well, so the parser does not keep
     * a (possibly very large) string alive between filter lists.
     *
     * It is safe to call this method at any time — including before the first
     * parse or multiple times in a row.
     */
    public reset(): void {
        this.tokenizer.reset();
        resetCtxData(this.ctx, this.defaultItemCap, this.defaultDomainCap, this.defaultScriptletCap, this.tokenizer);
    }

    /**
     * Parses an adblock rule string into an AST node.
     *
     * White space around the rule, also a line break, is not part of the rule.
     * The location of the node covers it, except for a byte order mark at the
     * start of the source.
     *
     * @param source Rule source string.
     * @param options Parsing options (location, raws).
     *
     * @returns Parsed rule AST node.
     *
     * @throws AdblockSyntaxError (or its subclasses) for syntactically invalid
     *   rule input, and for a line break inside the rule.
     * @throws CapacityOverflowError on hard-cap overflow.
     * @throws Error when a buffer overflows with growth disabled, and for a rule
     *   type that the options disable.
     */
    public parse(source: string, options?: ParseOptions): AnyRule {
        const start = findRuleStart(source, 0, source.length);
        if (start === source.length) {
            this.loadBlank(source);
            return RuleAstBuilder.buildEmpty(firstLineStart(source), source.length, options);
        }

        const kind = this.loadRule(source, start, options);
        // Only a text that does not start with its rule can have a byte order mark
        const lineStart = start === 0 ? 0 : firstLineStart(source);
        return RuleAstBuilder.build(this.ctx, kind, lineStart, source.length, options);
    }

    /**
     * Reads the structural data of a rule WITHOUT building an AST. A plain
     * network rule usually has no tokens, see `PlainNetworkRuleFastPath`.
     *
     * @param source Rule source string.
     * @param options Parsing options.
     *
     * @returns Structural classification and the populated (shared) context.
     *
     * @throws CapacityOverflowError on hard-cap overflow.
     * @throws Error when the token buffer overflows with growth disabled.
     * @throws AdblockSyntaxError (or its subclasses) for syntactically invalid
     *   rule input, and for a line break inside the rule.
     */
    public parseStructural(source: string, options?: ParseOptions): StructuralParseResult {
        const start = findRuleStart(source, 0, source.length);
        if (start === source.length) {
            // Empty lines surface as Comment so callers skip them
            // (RuleFactory maps Comment → null). `parseFromCurrentCtx` on this
            // result produces an `EmptyRule`, matching `parse` (see its empty-input
            // guard).
            this.loadBlank(source);
            return { kind: RuleKind.Comment, isHostCandidate: false, ctx: this.ctx };
        }

        const kind = this.loadRule(source, start, options);
        const isHostCandidate = kind === RuleKind.Network && isHostRuleCandidate(this.ctx);
        return { kind, isHostCandidate, ctx: this.ctx };
    }

    /**
     * Builds an AST node from the structural data already loaded in `this.ctx`
     * by the immediately-preceding {@link parseStructural} call on this same
     * pipeline. Skips tokenization and the structural parse, so it must be
     * called before any other parse on this pipeline.
     *
     * @param source Rule source string (must match the `parseStructural` input).
     * @param kind Rule kind returned by `parseStructural`.
     * @param options Parsing options. `isLocIncluded`, `parseCssSelectorList` and
     *   `parseCssDeclarationList` can differ from the options of `parseStructural`.
     *   `ignoreNetwork` and `ignoreCosmetic` can be `true` only here, and
     *   `parseHtmlFilteringRuleBodies` can be `true` only in `parseStructural`. The
     *   other way round, the structural parser has not written the data that this
     *   method reads, so the node has parts of an older rule, or it has an empty
     *   body. All other options must be the same.
     * @param knownHostCandidate Optional pre-computed host-candidate flag from
     *   the preceding `parseStructural` result. When omitted, the host-candidate
     *   gate is re-run on the shared context.
     *
     * @returns Parsed rule AST node.
     *
     * @throws Error for a scriptlet rule of a syntax that the options disable.
     *   `parseStructural` does not report the scriptlets of uBlock Origin.
     */
    public parseFromCurrentCtx(
        source: string,
        kind: RuleKind,
        options?: ParseOptions,
        knownHostCandidate?: boolean,
    ): AnyRule {
        if (isBlankLine(source)) {
            return RuleAstBuilder.buildEmpty(firstLineStart(source), source.length, options);
        }

        return RuleAstBuilder.build(
            this.ctx,
            kind,
            firstLineStart(source),
            source.length,
            options,
            knownHostCandidate,
        );
    }

    /**
     * Loads a blank text into the context. After this, the parser does not hold the
     * text of the last rule, and the readers of this rule are stale. `ctx.data`
     * still has the record of the rule.
     *
     * @param source Blank text.
     */
    private loadBlank(source: string): void {
        initParserContext(this.ctx, source, null);
        this.tokenizer.source = '';
    }

    /**
     * Loads the structural data of the rule in `source` into the context.
     *
     * @param source Rule source string. It must not be blank.
     * @param start Offset of the first character of the rule.
     * @param options Parsing options.
     *
     * @returns Rule kind.
     *
     * @throws AdblockSyntaxError if the rule is invalid or contains a line break.
     * @throws CapacityOverflowError on hard-cap overflow.
     * @throws Error when growing is disabled and a buffer overflows.
     */
    private loadRule(source: string, start: number, options?: ParseOptions): RuleKind {
        const end = findRuleEnd(source, start, source.length);

        if (!options?.ignoreNetwork && PlainNetworkRuleFastPath.tryParse(this.ctx, source, start, end)) {
            // The tokenizer did not get this rule, so it still has the last text
            this.tokenizer.source = '';
            return RuleKind.Network;
        }

        try {
            this.tokenizer.tokenizeRange(source, start, end, this.grow);
        } catch (error: unknown) {
            updateTokenArrays(this.ctx, this.tokenizer);
            // A text with several lines can have too many tokens for one rule
            const lineEnd = findLineEnd(source, start);
            throw lineEnd < end ? createLineBreakError(source, lineEnd) : error;
        }

        // The tokenizer has read every character, so a search for the line end
        // here would only make the parsing of a rule slower
        const { lineBreakOffset } = this.tokenizer;
        if (lineBreakOffset !== -1) {
            updateTokenArrays(this.ctx, this.tokenizer);
            throw createLineBreakError(source, lineBreakOffset);
        }

        initParserContext(this.ctx, source, this.tokenizer, start);
        const kind = StructuralRuleParser.parse(this.ctx, 0, this.ctx.tokenCount, 0, options);
        throwOnOverflow(this.ctx);

        return kind;
    }

    /**
     * Parse a sub-range of an already-tokenized context into a rule AST node.
     *
     * The caller must have already run the tokenizer and `initParserContext`
     * so that `ctx` is fully populated. This method runs the structural parser
     * over the specified token range and builds the AST.
     *
     * @param ctx Parser context with tokenizer output already loaded.
     * @param startTi Inclusive start token index.
     * @param endTi Exclusive end token index.
     * @param dataOffset Offset within ctx.data to write structural data. Must
     *   be `0` for cosmetic rules: their structural parsers write the header
     *   and sub-regions at fixed offsets.
     * @param options Parsing options (location, raws).
     *
     * @returns Parsed rule AST node.
     */
    // eslint-disable-next-line class-methods-use-this
    public parseRange(
        ctx: ParserContext,
        startTi: number,
        endTi: number,
        dataOffset: number,
        options?: ParseOptions,
    ): AnyRule {
        const kind = StructuralRuleParser.parse(
            ctx,
            startTi,
            endTi,
            dataOffset,
            options,
        );

        throwOnOverflow(ctx);

        const start = startTi > 0 ? ctx.ends[startTi - 1] : ctx.sourceStart;
        // `ignoreNetwork` also skips an empty range
        const end = endTi > 0 ? ctx.ends[endTi - 1] : ctx.sourceStart;
        const isHostCandidate = options?.parseHostRules && isHostRuleCandidate(ctx, startTi, endTi);

        return RuleAstBuilder.build(ctx, kind, start, end, options, isHostCandidate, dataOffset);
    }
}

/**
 * Test-only access to the reusable parser buffers.
 *
 * @internal
 */
export const ruleParserTestAccess = {
    /**
     * Returns the parser context without changing its state.
     *
     * @param parser Parser to inspect.
     *
     * @returns Current parser context.
     */
    getContext(parser: RuleParserPipeline): ParserContext {
        return (parser as unknown as {
            /**
             * Private parser context.
             */
            ctx: ParserContext;
        }).ctx;
    },

    /**
     * Returns the tokenizer without changing its state.
     *
     * @param parser Parser to inspect.
     *
     * @returns Current tokenizer.
     */
    getTokenizer(parser: RuleParserPipeline): Tokenizer {
        return (parser as unknown as {
            /**
             * Private tokenizer.
             */
            tokenizer: Tokenizer;
        }).tokenizer;
    },
};
