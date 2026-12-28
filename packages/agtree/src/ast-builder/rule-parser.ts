/**
 * @file High-level rule parser pipeline — public API wrapping the full pipeline.
 *
 * Owns the tokenizer buffers and parser context, reusing them across
 * calls for optimal performance.
 */

import { ProductCode } from '../compatibility-tables/platform';
import { AdblockSyntaxError } from '../errors/adblock-syntax-error';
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
import {
    type AnyRule,
    type CssInjectionRule,
    type ElementHidingRule,
    type EmptyRule,
    type HtmlFilteringRule,
    type JsInjectionRule,
    NodeType,
    type RawRule,
    RuleCategory,
    type ScriptletInjectionRule,
} from '../nodes';
import type { ParseOptions } from '../options/parse-options';
import { findLineEnd } from '../shared/lines/find-line-end';
import { firstLineStart } from '../shared/lines/first-line-start';
import { skipLineBreak } from '../shared/lines/skip-line-break';
import { findRuleEnd, findRuleStart, isBlankLine } from '../shared/rule-range';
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
import {
    CR_FLAG_BODY_ADG_SCRIPTLET,
    CR_FLAG_BODY_UBO_CSS_INJECTION,
    CR_FLAG_BODY_UBO_SCRIPTLET,
    CR_FLAGS_OFFSET,
    CR_SEP_KIND_ABP_SNIPPET,
    CR_SEP_KIND_ADG_CSS_INJECTION,
    CR_SEP_KIND_ADG_HTML_FILTERING,
    CR_SEP_KIND_ADG_JS,
    CR_SEP_KIND_MASK,
    CR_SEP_KIND_SHIFT,
    CR_SEP_KIND_UBO_HTML_FILTERING,
    DEFAULT_DOMAIN_CAPACITY,
    DEFAULT_MODIFIER_CAPACITY,
} from '../structural/cosmetic/constants';
import { isHostRuleCandidate } from '../structural/network/host-candidate';
import { PlainNetworkRuleFastPath } from '../structural/network/plain-network-rule';
import { RuleKind, StructuralRuleParser } from '../structural/rule';
import { Tokenizer } from '../tokenizer/tokenizer';
import { SYNTAX_ALL, SYNTAX_UNKNOWN } from '../vocabulary/syntax-flags';

import type { ParserCapacity } from './capacity';
import { CommentAstBuilder } from './comment/comment';
import { CssInjectionAstBuilder } from './cosmetic/css-injection';
import { ElementHidingAstBuilder } from './cosmetic/element-hiding';
import { HtmlFilteringAstBuilder } from './cosmetic/html-filtering';
import { JsInjectionAstBuilder } from './cosmetic/js-injection';
import { ScriptletInjectionAstBuilder } from './cosmetic/scriptlet-injection';
import { UboCssInjectionAstBuilder } from './cosmetic/ubo-css-injection';
import { HostRuleAstBuilder } from './network/host-rule';
import { NetworkRuleAstBuilder } from './network/network-rule';

/**
 * Initial number of tokens that the buffers hold. They grow for a longer rule.
 */
const DEFAULT_TOKEN_CAPACITY = 1024;

/**
 * Error message emitted when the data buffer overflows after a successful tokenizer pass.
 */
const ERR_DATA_BUFFER_OVERFLOW = 'Parser data buffer overflow: rule too large for current capacity';

/**
 * Get the hard cap for a given capacity region.
 *
 * @param region The overflow region.
 *
 * @returns The corresponding hard cap constant.
 */
function hardCapForRegion(region: CapacityRegion): number {
    switch (region) {
        case REGION_TOKENS: return MAX_TOKEN_CAPACITY;
        case REGION_MODIFIERS: return MAX_MODIFIER_CAPACITY;
        case REGION_DOMAINS: return MAX_DOMAIN_CAPACITY;
        case REGION_SCRIPTLET_BODY: return MAX_SCRIPTLET_BODY_CAPACITY;
        default: {
            // Exhaustiveness guard: TypeScript will error here if CapacityRegion gains a new member.
            const unhandled: never = region;
            throw new Error(`Unhandled capacity region: ${unhandled}`);
        }
    }
}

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
 * Creates a RawRule node for a rule that was intentionally skipped
 * by the `ignoreCosmetic` or `ignoreNetwork` option.
 *
 * @param source Rule source text.
 * @param kind The rule kind detected before parsing was skipped.
 * @param options Parse options (for location).
 * @param start Source start offset (default 0).
 * @param end Source end offset (default source.length).
 *
 * @returns RawRule AST node.
 */
function createIgnoredRule(
    source: string,
    kind: typeof RuleCategory.Network | typeof RuleCategory.Cosmetic,
    options?: ParseOptions,
    start = 0,
    end = source.length,
): RawRule {
    const result: RawRule = {
        type: NodeType.RawRule,
        category: RuleCategory.Raw,
        syntax: SYNTAX_UNKNOWN,
        raw: source.slice(start, end),
        kind,
    };
    if (options?.isLocIncluded) {
        result.start = start;
        result.end = end;
    }
    return result;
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
            return RuleParserPipeline.createEmptyRule(source, options);
        }

        return this.buildAst(source, this.loadRule(source, start, options), options);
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
     * @param options Parsing options.
     * @param knownHostCandidate Optional pre-computed host-candidate flag from
     *   the preceding `parseStructural` result. When omitted, the host-candidate
     *   gate is re-run on the shared context.
     *
     * @returns Parsed rule AST node.
     *
     * @throws For unsupported cosmetic rule types.
     */
    public parseFromCurrentCtx(
        source: string,
        kind: RuleKind,
        options?: ParseOptions,
        knownHostCandidate?: boolean,
    ): AnyRule {
        if (isBlankLine(source)) {
            return RuleParserPipeline.createEmptyRule(source, options);
        }

        return this.buildAst(source, kind, options, knownHostCandidate);
    }

    /**
     * Creates an `EmptyRule` node for empty or whitespace-only input.
     *
     * @param source Rule source string.
     * @param options Parsing options.
     *
     * @returns EmptyRule AST node.
     */
    private static createEmptyRule(source: string, options?: ParseOptions): EmptyRule {
        const result: EmptyRule = {
            type: NodeType.EmptyRule,
            category: RuleCategory.Empty,
            syntax: SYNTAX_ALL,
        };

        if (options?.isLocIncluded) {
            result.start = firstLineStart(source);
            result.end = source.length;
        }

        return result;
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
        this.surfaceStructuralOverflow();

        return kind;
    }

    /**
     * Throws on structural overflow and resets the context status.
     *
     * @throws CapacityOverflowError on hard-cap overflow.
     * @throws Error on data-buffer overflow.
     */
    private surfaceStructuralOverflow(): void {
        if (this.ctx.status === CTX_STATUS_HARD_CAP) {
            const { overflowRegion } = this.ctx;
            this.ctx.status = CTX_STATUS_OK;
            this.ctx.overflowRegion = undefined;
            const region = overflowRegion ?? REGION_TOKENS;
            throw new CapacityOverflowError(region, hardCapForRegion(region) + 1, hardCapForRegion(region));
        }
        if (this.ctx.status === CTX_STATUS_OVERFLOW) {
            this.ctx.status = CTX_STATUS_OK;
            throw new Error(ERR_DATA_BUFFER_OVERFLOW);
        }
    }

    /**
     * Builds an AST node from the structural data already loaded in `this.ctx`.
     *
     * @param source Rule source string.
     * @param kind Rule kind (from the preceding structural parse).
     * @param options Parsing options.
     * @param knownHostCandidate Optional pre-computed host-candidate flag.
     *   Avoids re-running the host-candidate gate when the caller already has
     *   the classification result.
     *
     * @returns Parsed rule AST node.
     */
    private buildAst(
        source: string,
        kind: RuleKind,
        options?: ParseOptions,
        knownHostCandidate?: boolean,
    ): AnyRule {
        let result: AnyRule;

        switch (kind) {
            case RuleKind.Comment:
                result = CommentAstBuilder.parse(source, this.ctx.data, 0, options);
                break;

            case RuleKind.Network:
                if (options?.ignoreNetwork) {
                    return createIgnoredRule(source, RuleCategory.Network, options, firstLineStart(source));
                }
                result = (options?.parseHostRules && (knownHostCandidate ?? isHostRuleCandidate(this.ctx))
                    ? HostRuleAstBuilder.parse(source, options)
                    : null) ?? NetworkRuleAstBuilder.parse(source, this.ctx.data, 0, options);
                break;

            case RuleKind.Cosmetic: {
                if (options?.ignoreCosmetic) {
                    return createIgnoredRule(source, RuleCategory.Cosmetic, options, firstLineStart(source));
                }
                const { data, maxMods, maxDomains } = this.ctx;
                result = RuleParserPipeline.dispatchCosmetic(source, data, 0, maxMods, maxDomains, options, this.ctx);
                break;
            }

            default:
                throw new Error(`Unknown rule kind: ${kind}`);
        }

        if (options?.isLocIncluded) {
            // The whole source without a byte order mark
            result.start = firstLineStart(source);
            result.end = source.length;
        }

        return result;
    }

    /**
     * Dispatch cosmetic rules to the correct AST builder based on integer
     * flags in the data buffer. No string operations — all dispatch
     * decisions use bit flags from `data[CR_FLAGS_OFFSET]`.
     *
     * @param source Source string.
     * @param data Parsed data buffer.
     * @param dataOffset Offset within `data` where the cosmetic rule header starts.
     * @param maxMods Number of modifier records that `data` can hold.
     * @param maxDomains Number of domain records that `data` can hold.
     * @param options Parse options.
     * @param ctx Optional parser context forwarded to builders that can
     *   perform direct token-based sub-parsing without re-tokenization.
     *
     * @returns Parsed cosmetic rule AST node.
     */
    // eslint-disable-next-line no-bitwise
    private static dispatchCosmetic(
        source: string,
        data: Int32Array,
        dataOffset: number,
        maxMods: number,
        maxDomains: number,
        options?: ParseOptions,
        ctx?: ParserContext,
    ): ElementHidingRule | CssInjectionRule | ScriptletInjectionRule | JsInjectionRule | HtmlFilteringRule {
        // Read flags set by the parser — all dispatch is integer-only
        // eslint-disable-next-line no-bitwise
        const flags = data[dataOffset + CR_FLAGS_OFFSET];
        // eslint-disable-next-line no-bitwise
        const sepKind = (flags >>> CR_SEP_KIND_SHIFT) & CR_SEP_KIND_MASK;

        // #%# / #@%# — ADG scriptlet or JS injection
        if (sepKind === CR_SEP_KIND_ADG_JS) {
            // eslint-disable-next-line no-bitwise
            if (flags & CR_FLAG_BODY_ADG_SCRIPTLET) {
                // eslint-disable-next-line max-len
                return ScriptletInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, ProductCode.Adg, options);
            }
            return JsInjectionAstBuilder.parse(source, data, dataOffset, maxMods, options);
        }

        // #$# / #@$# / #$?# / #@$?# — ADG CSS injection (body contains CSS block)
        if (sepKind === CR_SEP_KIND_ADG_CSS_INJECTION) {
            return CssInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, options, ctx);
        }

        // $$ / $@$ — ADG HTML filtering
        if (sepKind === CR_SEP_KIND_ADG_HTML_FILTERING) {
            return HtmlFilteringAstBuilder.parse(source, data, dataOffset, maxMods, options);
        }

        // ## / #@# with ^ prefix — uBO HTML filtering
        if (sepKind === CR_SEP_KIND_UBO_HTML_FILTERING) {
            return HtmlFilteringAstBuilder.parse(source, data, dataOffset, maxMods, options);
        }

        // #$# / #@$# — ABP snippet injection
        if (sepKind === CR_SEP_KIND_ABP_SNIPPET) {
            if (options?.parseAbpSpecificRules === false) {
                throw new Error('ABP snippet rules are disabled by parseAbpSpecificRules option');
            }
            // eslint-disable-next-line max-len
            return ScriptletInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, ProductCode.Abp, options);
        }

        // ## / #@# / #?# / #@?# — element hiding or uBO scriptlet
        // (sepKind === CR_SEP_KIND_ELEMENT_HIDING, which is 0 / default)
        // eslint-disable-next-line no-bitwise
        if (flags & CR_FLAG_BODY_UBO_SCRIPTLET) {
            if (options?.parseUboSpecificRules === false) {
                throw new Error('uBO scriptlet rules are disabled by parseUboSpecificRules option');
            }
            // eslint-disable-next-line max-len
            return ScriptletInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, ProductCode.Ubo, options);
        }

        // ## / #@# / #?# / #@?# with :style() or :remove() body — uBO CSS injection
        // eslint-disable-next-line no-bitwise
        if (flags & CR_FLAG_BODY_UBO_CSS_INJECTION) {
            return UboCssInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, options);
        }

        // Default: element hiding
        return ElementHidingAstBuilder.parse(source, data, dataOffset, maxMods, options);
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

        // Surface structural overflow loudly (see RuleParserPipeline.parse).
        if (ctx.status === CTX_STATUS_HARD_CAP) {
            const { overflowRegion } = ctx;
            ctx.status = CTX_STATUS_OK;
            ctx.overflowRegion = undefined;
            const region = overflowRegion ?? REGION_TOKENS;
            throw new CapacityOverflowError(region, hardCapForRegion(region) + 1, hardCapForRegion(region));
        }
        if (ctx.status === CTX_STATUS_OVERFLOW) {
            ctx.status = CTX_STATUS_OK;
            throw new Error(ERR_DATA_BUFFER_OVERFLOW);
        }

        const ruleStart = startTi > 0 ? ctx.ends[startTi - 1] : ctx.sourceStart;
        const ruleEnd = endTi > 0 ? ctx.ends[endTi - 1] : ctx.sourceStart;

        if (kind === RuleKind.Network && options?.ignoreNetwork) {
            return createIgnoredRule(ctx.source, RuleCategory.Network, options, ruleStart, ruleEnd);
        }
        if (kind === RuleKind.Cosmetic && options?.ignoreCosmetic) {
            return createIgnoredRule(ctx.source, RuleCategory.Cosmetic, options, ruleStart, ruleEnd);
        }

        switch (kind) {
            case RuleKind.Comment: {
                const result = CommentAstBuilder.parse(ctx.source, ctx.data, dataOffset, options);
                if (options?.isLocIncluded) {
                    result.start = ruleStart;
                    result.end = ruleEnd;
                }
                return result;
            }

            case RuleKind.Network: {
                const hostRule = options?.parseHostRules && isHostRuleCandidate(ctx, startTi, endTi)
                    ? HostRuleAstBuilder.parse(ctx.source, options, ruleStart, ruleEnd)
                    : null;
                const result = hostRule ?? NetworkRuleAstBuilder.parse(ctx.source, ctx.data, dataOffset, options);
                if (options?.isLocIncluded) {
                    result.start = ruleStart;
                    result.end = ruleEnd;
                }
                return result;
            }

            case RuleKind.Cosmetic: {
                const { source: src, maxMods, maxDomains } = ctx;
                // eslint-disable-next-line max-len
                const result = RuleParserPipeline.dispatchCosmetic(src, ctx.data, dataOffset, maxMods, maxDomains, options, ctx);
                if (options?.isLocIncluded) {
                    result.start = ruleStart;
                    result.end = ruleEnd;
                }
                return result;
            }

            default:
                throw new Error(`Unknown rule kind: ${kind}`);
        }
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
