/**
 * @file FilterListPipeline — full pipeline for parsing filter lists into AST.
 *
 * Wraps `FilterListScanner` and dispatches to per-rule AST builders.
 * Supports tolerant mode (invalid rules → `InvalidRule` nodes).
 */

import type { ParserCapacity } from '../ast-builder/capacity';
import { CommentAstBuilder } from '../ast-builder/comment/comment';
import { CssInjectionAstBuilder } from '../ast-builder/cosmetic/css-injection';
import { ElementHidingAstBuilder } from '../ast-builder/cosmetic/element-hiding';
import { HtmlFilteringAstBuilder } from '../ast-builder/cosmetic/html-filtering';
import { JsInjectionAstBuilder } from '../ast-builder/cosmetic/js-injection';
import { ScriptletInjectionAstBuilder } from '../ast-builder/cosmetic/scriptlet-injection';
import { UboCssInjectionAstBuilder } from '../ast-builder/cosmetic/ubo-css-injection';
import { HostRuleAstBuilder } from '../ast-builder/network/host-rule';
import { NetworkRuleAstBuilder } from '../ast-builder/network/network-rule';
import { ProductCode } from '../compatibility-tables/platform';
import { FilterListScanner } from '../cursor/filter-list-scanner';
import {
    type AnyRule,
    type EmptyRule,
    type FilterList,
    type InvalidRule,
    type InvalidRuleError,
    NodeType,
    type RawRule,
    RuleCategory,
} from '../nodes';
import { BOM, CR, LF } from '../shared/constants';
import { asError } from '../shared/error';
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
} from '../structural/cosmetic/constants';
import { isHostRuleCandidate } from '../structural/network/host-candidate';
import { RuleKind } from '../structural/rule';
import { SYNTAX_ALL, SYNTAX_UNKNOWN } from '../vocabulary/syntax-flags';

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
 * Owns a `FilterListScanner` and dispatches to per-rule AST builders.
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
                children.push(FilterListPipeline.buildRuleAst(kind, lineStart, lineEnd, ctx, options));
            },
            (lineStart: number, lineEnd: number) => {
                children.push(FilterListPipeline.createEmptyRule(lineStart, lineEnd, options));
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
     * Build an AST node from a scanned rule's ctx.data.
     *
     * @param kind Structural classification of the rule.
     * @param lineStart Source offset where the line of the rule starts.
     * @param lineEnd Source offset where the line ends, without its line break.
     * @param ctx Parser context with populated data.
     * @param options Parse options.
     *
     * @returns Parsed rule AST node.
     */
    private static buildRuleAst(
        kind: RuleKind,
        lineStart: number,
        lineEnd: number,
        ctx: ParserContext,
        options?: FilterListParseOptions,
    ): AnyRule {
        const { source } = ctx;

        // Handle ignored rules.
        if (kind === RuleKind.Network && options?.ignoreNetwork) {
            return FilterListPipeline.createIgnoredRule(
                source,
                lineStart,
                lineEnd,
                RuleCategory.Network,
                options,
            );
        }
        if (kind === RuleKind.Cosmetic && options?.ignoreCosmetic) {
            return FilterListPipeline.createIgnoredRule(
                source,
                lineStart,
                lineEnd,
                RuleCategory.Cosmetic,
                options,
            );
        }

        switch (kind) {
            case RuleKind.Comment: {
                const result = CommentAstBuilder.parse(source, ctx.data, 0, options);
                if (options?.isLocIncluded) {
                    result.start = lineStart;
                    result.end = lineEnd;
                }
                return result;
            }

            case RuleKind.Network: {
                // Honour `parseHostRules` exactly like `RuleParserPipeline`,
                // so the two pipelines produce the same AST for a host-shaped
                // line (F-010): `127.0.0.1 example.com` is a `HostRule` with
                // the option enabled and a `NetworkRule` otherwise.
                if (options?.parseHostRules && isHostRuleCandidate(ctx)) {
                    const hostRule = HostRuleAstBuilder.parse(source, options, lineStart, lineEnd);
                    if (hostRule) {
                        return hostRule;
                    }
                }

                const result = NetworkRuleAstBuilder.parse(source, ctx.data, 0, options);
                if (options?.isLocIncluded) {
                    result.start = lineStart;
                    result.end = lineEnd;
                }
                return result;
            }

            case RuleKind.Cosmetic: {
                const { data, maxMods, maxDomains } = ctx;
                const result = FilterListPipeline.dispatchCosmetic(source, data, 0, maxMods, maxDomains, options, ctx);
                if (options?.isLocIncluded) {
                    result.start = lineStart;
                    result.end = lineEnd;
                }
                return result;
            }

            default: {
                // Exhaustiveness guard — TypeScript should catch this at compile time.
                const unhandled: never = kind;
                throw new Error(`Unknown rule kind: ${unhandled}`);
            }
        }
    }

    /**
     * Dispatch cosmetic rules to the correct AST builder.
     * Mirrors `RuleParserPipeline.dispatchCosmetic`.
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
    private static dispatchCosmetic(
        source: string,
        data: Int32Array,
        dataOffset: number,
        maxMods: number,
        maxDomains: number,
        options?: FilterListParseOptions,
        ctx?: ParserContext,
    ) {
        const flags = data[dataOffset + CR_FLAGS_OFFSET];
        const sepKind = (flags >>> CR_SEP_KIND_SHIFT) & CR_SEP_KIND_MASK;

        // #%# / #@%# — ADG scriptlet or JS injection
        if (sepKind === CR_SEP_KIND_ADG_JS) {
            if (flags & CR_FLAG_BODY_ADG_SCRIPTLET) {
                // eslint-disable-next-line max-len
                return ScriptletInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, ProductCode.Adg, options);
            }
            return JsInjectionAstBuilder.parse(source, data, dataOffset, maxMods, options);
        }

        // #$# / #@$# / #$?# / #@$?# — ADG CSS injection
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
        if (flags & CR_FLAG_BODY_UBO_SCRIPTLET) {
            if (options?.parseUboSpecificRules === false) {
                throw new Error('uBO scriptlet rules are disabled by parseUboSpecificRules option');
            }
            // eslint-disable-next-line max-len
            return ScriptletInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, ProductCode.Ubo, options);
        }

        // ## / #@# / #?# / #@?# with :style() or :remove() body — uBO CSS injection
        if (flags & CR_FLAG_BODY_UBO_CSS_INJECTION) {
            return UboCssInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, options);
        }

        // Default: element hiding
        return ElementHidingAstBuilder.parse(source, data, dataOffset, maxMods, options);
    }

    /**
     * Create an EmptyRule node.
     *
     * @param start Source start offset.
     * @param end Source end offset.
     * @param options Parse options.
     *
     * @returns EmptyRule AST node.
     */
    private static createEmptyRule(
        start: number,
        end: number,
        options?: FilterListParseOptions,
    ): EmptyRule {
        const result: EmptyRule = {
            type: NodeType.EmptyRule,
            category: RuleCategory.Empty,
            syntax: SYNTAX_ALL,
        };
        if (options?.isLocIncluded) {
            result.start = start;
            result.end = end;
        }
        return result;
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
     * Create an ignored rule (for `ignoreNetwork` / `ignoreCosmetic` options).
     *
     * @param source Full source string.
     * @param start Source start offset.
     * @param end Source end offset.
     * @param kind The rule kind detected before parsing was skipped.
     * @param options Parse options.
     *
     * @returns RawRule AST node.
     */
    private static createIgnoredRule(
        source: string,
        start: number,
        end: number,
        kind: typeof RuleCategory.Network | typeof RuleCategory.Cosmetic,
        options?: FilterListParseOptions,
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
