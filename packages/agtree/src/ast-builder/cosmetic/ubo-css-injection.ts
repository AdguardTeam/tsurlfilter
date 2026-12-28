/* eslint-disable no-bitwise */

/**
 * @file CSS injection cosmetic rule AST builder for uBO rules.
 *
 * Builds `CssInjectionRule` AST nodes from parsed data produced by
 * `ElementHidingParser.parse()` when the body contains `:style()` or
 * `:remove()` action operators.
 *
 * The data layout reuses the cosmetic header + uBO modifier records
 * (stride 7) at `CR_UBO_MODS_OFFSET`. Body fields come from records:
 * `:matches-media()` → `mediaQueryList`, `:matches-path()` → `modifiers`,
 * `:style()` → `declarationList`, `:remove()` → `remove: true`.
 */

import {
    CosmeticRuleType,
    ListNodeType,
    NodeType,
    RuleCategory,
} from '../../nodes';
import type {
    CssDeclarationList,
    CssInjectionRule,
    CssInjectionRuleBody,
    DomainList,
    Modifier,
    ModifierList,
    Raw,
    SelectorList,
    Value,
} from '../../nodes';
import { type ParseOptions } from '../../options/parse-options';
import { COMMA } from '../../shared/constants';
import { trimCssText } from '../../shared/css-text';
import { domainRecordsOffsetFor, findTokenAt, selectorListDataOffset } from '../../structural/context';
import type { ParserContext } from '../../structural/context';
import {
    CR_BODY_END,
    CR_BODY_START,
    CR_BODY_START_TI,
    CR_DOMAIN_COUNT,
    CR_FLAG_EXCEPTION,
    CR_FLAGS_OFFSET,
    CR_MODIFIER_COUNT_OFFSET,
    CR_SEP_LEN_MASK,
    CR_SEP_LEN_SHIFT,
    CR_SEP_SOURCE_START,
    CR_UBO_MODS_OFFSET,
    UBO_MOD_FIELD_FLAGS,
    UBO_MOD_FIELD_NAME_END,
    UBO_MOD_FIELD_NAME_START,
    UBO_MOD_FIELD_SRC_END,
    UBO_MOD_FIELD_SRC_START,
    UBO_MOD_FIELD_VALUE_END,
    UBO_MOD_FIELD_VALUE_START,
    UBO_MODIFIER_RECORD_STRIDE,
} from '../../structural/cosmetic/constants';
import { DeclarationListParser } from '../../structural/css/declaration-list';
import { DEFAULT_MAX_DECLARATIONS } from '../../structural/css/declaration-list/constants';
import { SelectorListParser } from '../../structural/css/selector-list';
import { DEFAULT_MAX_CHILDREN, DEFAULT_MAX_COMPLEX } from '../../structural/css/selector-list/constants';
import { MODIFIER_FLAG_NEGATED, NO_VALUE } from '../../structural/network/constants';
import { SYNTAX_UBO } from '../../vocabulary/syntax-flags';
import { UboPseudoName } from '../../vocabulary/ubo-selector-common';
import { DomainListAstBuilder } from '../misc/domain-list';

import { tryCssSubParse } from './css-sub-parse';
import { DeclarationListAstBuilder } from './declaration-list/declaration-list';
import { SelectorListAstBuilder } from './selector-list/selector-list';

/**
 * CSS injection cosmetic rule AST builder for uBO `:style()` / `:remove()` rules.
 *
 * Handles element-hiding-separator rules (`##`, `#@#`, `#?#`, `#@?#`)
 * whose body contains `:style()` or `:remove()` action operators.
 */
export class UboCssInjectionAstBuilder {
    /**
     * Parse a uBO CSS injection rule from parsed data.
     *
     * @param ctx Parser context that holds the record and the tokens of the rule.
     * @param dataOffset Offset within `ctx.data` where the cosmetic rule header starts.
     * @param options Parse options.
     *
     * @returns CssInjectionRule AST node.
     */
    public static parse(ctx: ParserContext, dataOffset = 0, options: ParseOptions = {}): CssInjectionRule {
        const {
            isLocIncluded = false,
            parseCssSelectorList = false,
            parseCssDeclarationList = false,
        } = options;
        const { source, data } = ctx;

        const flags = data[dataOffset + CR_FLAGS_OFFSET];
        const exception = (flags & CR_FLAG_EXCEPTION) !== 0;
        const sepSourceStart = data[dataOffset + CR_SEP_SOURCE_START];
        const sepLen = (flags >>> CR_SEP_LEN_SHIFT) & CR_SEP_LEN_MASK;
        const sepSourceEnd = sepSourceStart + sepLen;
        const bodyStart = data[dataOffset + CR_BODY_START];
        const bodyEnd = data[dataOffset + CR_BODY_END];
        const uboModCount = data[dataOffset + CR_MODIFIER_COUNT_OFFSET];

        const domainCount = data[dataOffset + CR_DOMAIN_COUNT];
        const domainRecordsOffset = domainRecordsOffsetFor(dataOffset, ctx.maxMods);
        const domains: DomainList = DomainListAstBuilder.parse(
            source,
            data,
            domainCount,
            domainRecordsOffset,
            COMMA,
            isLocIncluded,
        ) || {
            type: ListNodeType.DomainList,
            separator: COMMA,
            children: [],
        };

        // --- separator ---
        const separator: Value = {
            type: NodeType.Value,
            value: source.slice(sepSourceStart, sepSourceEnd),
        };
        if (isLocIncluded) {
            separator.start = sepSourceStart;
            separator.end = sepSourceEnd;
        }

        // --- walk uBO modifier records, segregate by name ---
        const matchesPathModifiers: Modifier[] = [];
        let mediaQueryListNode: Value | undefined;
        let mediaQueryNegated = false;
        let styleValueStart = NO_VALUE;
        let styleValueEnd = NO_VALUE;
        let remove = false;

        // The selector is the text around the modifiers. The last modifier is `:style()` or `:remove()`, and
        // nothing follows it.
        let selector = '';
        let selectorStart = bodyStart;

        // The structural parser rejects `:matches-path()` and `:matches-media()` without a value
        for (let i = 0; i < uboModCount; i += 1) {
            const base = dataOffset + CR_UBO_MODS_OFFSET + i * UBO_MODIFIER_RECORD_STRIDE;
            const nameStart = data[base + UBO_MOD_FIELD_NAME_START];
            const nameEnd = data[base + UBO_MOD_FIELD_NAME_END];
            const modFlags = data[base + UBO_MOD_FIELD_FLAGS];
            const valueStart = data[base + UBO_MOD_FIELD_VALUE_START];
            const valueEnd = data[base + UBO_MOD_FIELD_VALUE_END];
            const srcStart = data[base + UBO_MOD_FIELD_SRC_START];
            const srcEnd = data[base + UBO_MOD_FIELD_SRC_END];

            const modName = source.slice(nameStart, nameEnd);

            selector += source.slice(selectorStart, srcStart);
            selectorStart = srcEnd;

            switch (modName) {
                case UboPseudoName.MatchesPath: {
                    const isException = (modFlags & MODIFIER_FLAG_NEGATED) !== 0;
                    const nameNode: Value = { type: NodeType.Value, value: modName };
                    const valueNode: Value = {
                        type: NodeType.Value,
                        value: source.slice(valueStart, valueEnd),
                    };
                    const modifier: Modifier = {
                        type: NodeType.Modifier,
                        name: nameNode,
                        exception: isException || undefined,
                        value: valueNode,
                    };
                    if (isLocIncluded) {
                        nameNode.start = nameStart;
                        nameNode.end = nameEnd;
                        valueNode.start = valueStart;
                        valueNode.end = valueEnd;
                        modifier.start = srcStart;
                        modifier.end = srcEnd;
                    }
                    matchesPathModifiers.push(modifier);
                    break;
                }

                case UboPseudoName.MatchesMedia: {
                    mediaQueryListNode = { type: NodeType.Value, value: source.slice(valueStart, valueEnd) };
                    if (isLocIncluded) {
                        mediaQueryListNode.start = valueStart;
                        mediaQueryListNode.end = valueEnd;
                    }
                    mediaQueryNegated = (modFlags & MODIFIER_FLAG_NEGATED) !== 0;
                    break;
                }

                case UboPseudoName.Style: {
                    styleValueStart = valueStart;
                    styleValueEnd = valueEnd;
                    break;
                }

                case UboPseudoName.Remove: {
                    remove = true;
                    break;
                }

                default:
                    // Unknown modifier — should not happen because the structural
                    // parser only records known uBO modifiers.
                    break;
            }
        }

        const selectorList = (parseCssSelectorList
            ? UboCssInjectionAstBuilder.buildSelectorList(ctx, dataOffset, isLocIncluded)
            : null) ?? UboCssInjectionAstBuilder.buildRaw(trimCssText(selector), bodyStart, bodyEnd, isLocIncluded);

        const body: CssInjectionRuleBody = {
            type: NodeType.CssInjectionRuleBody,
            selectorList,
        };
        if (mediaQueryListNode) {
            body.mediaQueryList = mediaQueryListNode;
            if (mediaQueryNegated) {
                body.mediaQueryNegated = true;
            }
        }
        if (remove) {
            body.remove = true;
        } else if (styleValueStart === NO_VALUE) {
            // An empty `:style()` has no list of declarations and no location
            body.declarationList = { type: NodeType.Raw, value: '' };
        } else {
            body.declarationList = (parseCssDeclarationList
                ? UboCssInjectionAstBuilder.buildDeclarationList(
                    ctx,
                    data[dataOffset + CR_BODY_START_TI],
                    styleValueStart,
                    styleValueEnd,
                    isLocIncluded,
                )
                : null) ?? UboCssInjectionAstBuilder.buildRaw(
                source.slice(styleValueStart, styleValueEnd),
                styleValueStart,
                styleValueEnd,
                isLocIncluded,
            );
        }
        if (isLocIncluded) {
            body.start = bodyStart;
            body.end = bodyEnd;
        }

        let modifiers: ModifierList | undefined;
        if (matchesPathModifiers.length > 0) {
            modifiers = {
                type: NodeType.ModifierList,
                children: matchesPathModifiers,
            };
            if (isLocIncluded) {
                // Span across the whole body (matches the legacy parser shape).
                modifiers.start = bodyStart;
                modifiers.end = bodyEnd;
            }
        }

        // The key exists only when there are modifiers, and it stands before the
        // domains in the JSON of the node, so it cannot be added afterwards. A spread
        // is several times slower than a literal.
        const rule: CssInjectionRule = modifiers
            ? {
                category: RuleCategory.Cosmetic,
                type: CosmeticRuleType.CssInjectionRule,
                syntax: SYNTAX_UBO,
                exception,
                modifiers,
                domains,
                separator,
                body,
            }
            : {
                category: RuleCategory.Cosmetic,
                type: CosmeticRuleType.CssInjectionRule,
                syntax: SYNTAX_UBO,
                exception,
                domains,
                separator,
                body,
            };
        if (isLocIncluded) {
            rule.start = 0;
            rule.end = source.length;
        }
        return rule;
    }

    /**
     * Parses the selector on the tokens of the rule. The parser skips the modifiers, so all locations are those
     * of the rule.
     *
     * @param ctx Parser context.
     * @param dataOffset Offset of the rule header in `ctx.data`.
     * @param isLocIncluded Whether to include location info.
     *
     * @returns Selector list, or `null` if the text is not a selector that AGTree can parse. The location of the
     * list is the whole rule body.
     */
    private static buildSelectorList(
        ctx: ParserContext,
        dataOffset: number,
        isLocIncluded: boolean,
    ): SelectorList | null {
        const { source, data } = ctx;
        const startTi = data[dataOffset + CR_BODY_START_TI];
        const modifiers: number[] = [];
        let ti = startTi;

        for (let i = 0; i < data[dataOffset + CR_MODIFIER_COUNT_OFFSET]; i += 1) {
            const base = dataOffset + CR_UBO_MODS_OFFSET + i * UBO_MODIFIER_RECORD_STRIDE;
            ti = findTokenAt(ctx, ti, data[base + UBO_MOD_FIELD_SRC_START]);
            modifiers.push(ti);
            ti = findTokenAt(ctx, ti, data[base + UBO_MOD_FIELD_SRC_END]);
            modifiers.push(ti);
        }

        return tryCssSubParse(ctx, () => {
            // This region is not part of the record of a CSS injection rule
            const cssOffset = selectorListDataOffset(ctx);
            SelectorListParser.parse(
                ctx,
                startTi,
                ti,
                cssOffset,
                DEFAULT_MAX_COMPLEX,
                DEFAULT_MAX_CHILDREN,
                false,
                modifiers,
            );
            return SelectorListAstBuilder.parse(
                source,
                data,
                cssOffset,
                DEFAULT_MAX_COMPLEX,
                data[dataOffset + CR_BODY_START],
                data[dataOffset + CR_BODY_END],
                { isLocIncluded },
            );
        });
    }

    /**
     * Parses the value of `:style()` on the tokens of the rule.
     *
     * @param ctx Parser context.
     * @param bodyStartTi Token index where the rule body starts.
     * @param valueStart Start offset of the value.
     * @param valueEnd End offset of the value.
     * @param isLocIncluded Whether to include location info.
     *
     * @returns List of declarations, or `null` if the text is not a valid list.
     */
    private static buildDeclarationList(
        ctx: ParserContext,
        bodyStartTi: number,
        valueStart: number,
        valueEnd: number,
        isLocIncluded: boolean,
    ): CssDeclarationList | null {
        const startTi = findTokenAt(ctx, bodyStartTi, valueStart);
        const endTi = findTokenAt(ctx, startTi, valueEnd);

        return tryCssSubParse(ctx, () => {
            // The nodes of the selectors exist already, so their region is free again
            const cssOffset = selectorListDataOffset(ctx);
            DeclarationListParser.parse(ctx, startTi, endTi, cssOffset, DEFAULT_MAX_DECLARATIONS);
            return DeclarationListAstBuilder.parse(
                ctx.source,
                ctx.data,
                cssOffset,
                DEFAULT_MAX_DECLARATIONS,
                valueStart,
                valueEnd,
                { isLocIncluded },
            );
        });
    }

    /**
     * Build a `Raw` node carrying the given text and, optionally, its source
     * range.
     *
     * @param value Raw text.
     * @param start Source start offset.
     * @param end Source end offset.
     * @param isLocIncluded Whether to include location info.
     *
     * @returns Raw AST node.
     */
    private static buildRaw(value: string, start: number, end: number, isLocIncluded: boolean): Raw {
        const node: Raw = {
            type: NodeType.Raw,
            value,
        };
        if (isLocIncluded) {
            node.start = start;
            node.end = end;
        }
        return node;
    }
}
