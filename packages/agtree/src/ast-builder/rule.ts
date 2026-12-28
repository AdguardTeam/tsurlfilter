/**
 * @file Creates the AST node of any rule from its structural data.
 */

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
import { ProductCode } from '../vocabulary/product-codes';
import { SYNTAX_ALL, SYNTAX_UNKNOWN } from '../vocabulary/syntax-flags';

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
 * Creates the AST node of a rule. The parser of single rules and the parser of filter lists both use it.
 */
export class RuleAstBuilder {
    /**
     * Builds the node of the rule whose structural data is in the context.
     *
     * @param ctx Parser context.
     * @param kind Rule kind.
     * @param start Start offset of the rule.
     * @param end End offset of the rule.
     * @param options Parse options.
     * @param isHostCandidate Whether the rule can be a host rule, if the caller knows it.
     * @param dataOffset Offset of the rule header in `ctx.data`.
     *
     * @returns Rule node.
     *
     * @throws Error for a scriptlet rule of a syntax that the options disable. For all other rules, only the
     * structural parser checks these options.
     */
    public static build(
        ctx: ParserContext,
        kind: RuleKind,
        start: number,
        end: number,
        options?: ParseOptions,
        isHostCandidate?: boolean,
        dataOffset = 0,
    ): AnyRule {
        let result: AnyRule;

        switch (kind) {
            case RuleKind.Comment:
                result = CommentAstBuilder.parse(ctx, dataOffset, options);
                break;

            case RuleKind.Network:
                if (options?.ignoreNetwork) {
                    return RuleAstBuilder.buildIgnored(ctx.source, RuleCategory.Network, start, end, options);
                }
                result = (options?.parseHostRules && (isHostCandidate ?? isHostRuleCandidate(ctx))
                    ? HostRuleAstBuilder.parse(ctx.source, options, start, end)
                    : null) ?? NetworkRuleAstBuilder.parse(ctx.source, ctx.data, dataOffset, options);
                break;

            case RuleKind.Cosmetic:
                if (options?.ignoreCosmetic) {
                    return RuleAstBuilder.buildIgnored(ctx.source, RuleCategory.Cosmetic, start, end, options);
                }
                result = RuleAstBuilder.buildCosmetic(ctx, dataOffset, options);
                break;

            default: {
                // A new kind is a type error here
                const unhandled: never = kind;
                throw new Error(`Unknown rule kind: ${unhandled}`);
            }
        }

        if (options?.isLocIncluded) {
            result.start = start;
            result.end = end;
        }

        return result;
    }

    /**
     * Builds the node of an empty line.
     *
     * @param start Start offset of the line.
     * @param end End offset of the line.
     * @param options Parse options.
     *
     * @returns Empty rule node.
     */
    public static buildEmpty(start: number, end: number, options?: ParseOptions): EmptyRule {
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
     * Builds the node of a rule that `ignoreCosmetic` or `ignoreNetwork` skips.
     *
     * @param source Source text.
     * @param kind Category of the skipped rule.
     * @param start Start offset of the rule.
     * @param end End offset of the rule.
     * @param options Parse options.
     *
     * @returns Raw rule node.
     */
    private static buildIgnored(
        source: string,
        kind: typeof RuleCategory.Network | typeof RuleCategory.Cosmetic,
        start: number,
        end: number,
        options: ParseOptions,
    ): RawRule {
        const result: RawRule = {
            type: NodeType.RawRule,
            category: RuleCategory.Raw,
            syntax: SYNTAX_UNKNOWN,
            raw: source.slice(start, end),
            kind,
        };

        if (options.isLocIncluded) {
            result.start = start;
            result.end = end;
        }

        return result;
    }

    /**
     * Builds the node of a cosmetic rule. The flags of the record say which type it has.
     *
     * @param ctx Parser context.
     * @param dataOffset Offset of the rule header in `ctx.data`.
     * @param options Parse options.
     *
     * @returns Cosmetic rule node.
     *
     * @throws Error for a scriptlet rule of a syntax that the options disable. For all other rules, only the
     * structural parser checks these options.
     */
    private static buildCosmetic(
        ctx: ParserContext,
        dataOffset: number,
        options?: ParseOptions,
    ): ElementHidingRule | CssInjectionRule | ScriptletInjectionRule | JsInjectionRule | HtmlFilteringRule {
        const {
            source,
            data,
            maxMods,
            maxDomains,
        } = ctx;
        const flags = data[dataOffset + CR_FLAGS_OFFSET];
        let product: ProductCode;

        switch ((flags >>> CR_SEP_KIND_SHIFT) & CR_SEP_KIND_MASK) {
            case CR_SEP_KIND_ADG_JS:
                if ((flags & CR_FLAG_BODY_ADG_SCRIPTLET) === 0) {
                    return JsInjectionAstBuilder.parse(source, data, dataOffset, maxMods, options);
                }
                product = ProductCode.Adg;
                break;

            case CR_SEP_KIND_ADG_CSS_INJECTION:
                return CssInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, options, ctx);

            case CR_SEP_KIND_ADG_HTML_FILTERING:
            case CR_SEP_KIND_UBO_HTML_FILTERING:
                return HtmlFilteringAstBuilder.parse(source, data, dataOffset, maxMods, options);

            case CR_SEP_KIND_ABP_SNIPPET:
                if (options?.parseAbpSpecificRules === false) {
                    throw new Error('ABP snippet rules are disabled by parseAbpSpecificRules option');
                }
                product = ProductCode.Abp;
                break;

            default:
                if ((flags & CR_FLAG_BODY_UBO_SCRIPTLET) === 0) {
                    return (flags & CR_FLAG_BODY_UBO_CSS_INJECTION) !== 0
                        ? UboCssInjectionAstBuilder.parse(ctx, dataOffset, options)
                        : ElementHidingAstBuilder.parse(source, data, dataOffset, maxMods, options);
                }
                if (options?.parseUboSpecificRules === false) {
                    throw new Error('uBO scriptlet rules are disabled by parseUboSpecificRules option');
                }
                product = ProductCode.Ubo;
        }

        return ScriptletInjectionAstBuilder.parse(source, data, dataOffset, maxMods, maxDomains, product, options);
    }
}
