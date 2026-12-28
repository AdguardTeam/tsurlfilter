/**
 * @file Attribute selector AST builder.
 *
 * Builds an AttributeSelector AST node from a parsed child record.
 * Produces either an AttributeSelectorWithoutValue (name only) or
 * AttributeSelectorWithValue (name + operator + value + optional flag).
 */

import type {
    AttributeSelector,
    AttributeSelectorFlagValue,
    AttributeSelectorOperatorValue,
    AttributeSelectorWithoutValue,
    AttributeSelectorWithValue,
    Value,
} from '../../../nodes';
import { NodeType } from '../../../nodes';
import { DOUBLE_QUOTE, SINGLE_QUOTE } from '../../../shared/constants';
import { QuoteType } from '../../../shared/quotes';
import {
    CHILD_FIELD_0,
    CHILD_FIELD_1,
    CHILD_FIELD_2,
    CHILD_FIELD_3,
    CHILD_FIELD_4,
    CHILD_FIELD_5,
    CHILD_FIELD_6,
    CHILD_FIELD_7,
    CHILD_FIELD_SOURCE_END,
    CHILD_FIELD_SOURCE_START,
    NO_VALUE,
} from '../../../structural/css/selector-list/constants';
import { ValueAstBuilder } from '../../misc/value';

/**
 * Build an AttributeSelector AST node from a parsed child record.
 *
 * When `data[base + CHILD_FIELD_2] === NO_VALUE` (no operator), produces an
 * `AttributeSelectorWithoutValue` (name only). Otherwise, produces an
 * `AttributeSelectorWithValue` with name, operator, value, and — when
 * `data[base + CHILD_FIELD_6] !== NO_VALUE` — an optional flag sub-node.
 *
 * For quoted attribute values the parser stores offsets that already
 * exclude the surrounding quote characters, so `source.slice()` yields the
 * unquoted content directly.
 *
 * In a double-quoted value, the legacy AdGuard `""` escape is decoded to a
 * single `"`, and single-quoted values keep `""` as two literal double
 * quotes. This decoding applies to AdGuard HTML filtering mode only: only
 * `AdgHtmlFilteringParser` runs `SelectorListParser` with `isAdg`. Other
 * selector lists keep no `""` in a value, because the standard scanner
 * processes both quote characters itself.
 *
 * @see {@link https://kb.adguard.com/en/general/how-to-create-your-own-ad-filters#tag-content}
 *
 * @param source Original source string.
 * @param data Int32Array buffer with parsed data.
 * @param base Absolute base index of the child record in data.
 * @param isLocIncluded Whether to include start/end on the node.
 *
 * @returns AttributeSelector AST node.
 */
export function buildAttributeSelector(
    source: string,
    data: Int32Array,
    base: number,
    isLocIncluded: boolean,
): AttributeSelector {
    const srcStart = data[base + CHILD_FIELD_SOURCE_START];
    const srcEnd = data[base + CHILD_FIELD_SOURCE_END];

    const nameStart = data[base + CHILD_FIELD_0];
    const nameEnd = data[base + CHILD_FIELD_1];
    const name = ValueAstBuilder.parse(source, nameStart, nameEnd, isLocIncluded);

    // No operator → attribute presence selector: [attr]
    if (data[base + CHILD_FIELD_2] === NO_VALUE) {
        const node: AttributeSelectorWithoutValue = {
            type: NodeType.AttributeSelector,
            name,
        };

        if (isLocIncluded) {
            node.start = srcStart;
            node.end = srcEnd;
        }

        return node;
    }

    // Has operator → attribute value selector: [attr=val] / [attr~="val" i]
    const operatorStart = data[base + CHILD_FIELD_2];
    const operatorEnd = data[base + CHILD_FIELD_3];
    const valueStart = data[base + CHILD_FIELD_4];
    const valueEnd = data[base + CHILD_FIELD_5];
    const flagStart = data[base + CHILD_FIELD_6];

    const operator = ValueAstBuilder.parse(
        source,
        operatorStart,
        operatorEnd,
        isLocIncluded,
    ) as Value<AttributeSelectorOperatorValue>;

    const value = ValueAstBuilder.parse(source, valueStart, valueEnd, isLocIncluded);

    // Value offsets exclude the quotes, so the opening quote is at
    // `valueStart - 1`. The legacy AdGuard `""` escape applies to
    // double-quoted values only; see the function JSDoc.
    if (source[valueStart - 1] === DOUBLE_QUOTE) {
        value.value = value.value.replace(/""/g, DOUBLE_QUOTE);
    }

    const node: AttributeSelectorWithValue = {
        type: NodeType.AttributeSelector,
        name,
        operator,
        value,
    };

    if (source[valueStart - 1] === SINGLE_QUOTE) {
        node.quoteType = QuoteType.Single;
    }

    if (flagStart !== NO_VALUE) {
        const flagEnd = data[base + CHILD_FIELD_7];
        node.flag = ValueAstBuilder.parse(
            source,
            flagStart,
            flagEnd,
            isLocIncluded,
        ) as Value<AttributeSelectorFlagValue>;
    }

    if (isLocIncluded) {
        node.start = srcStart;
        node.end = srcEnd;
    }

    return node;
}
