/**
 * @file Parameter list AST builder.
 *
 * Converts the flat {@link Int32Array} buffer produced by
 * the parameter list parser into a {@link ParameterList} AST node.
 */

import { NodeType, type Parameter, type ParameterList } from '../../nodes';
import { COMMA } from '../../shared/constants';
import { QuoteType, QuoteUtils } from '../../shared/quotes';
import {
    PL_COUNT,
    PL_FLAG_TRANSFORM,
    PL_HEADER,
    PL_LIST_END,
    PL_LIST_START,
    PL_PARAM_END,
    PL_PARAM_FLAGS,
    PL_PARAM_START,
    PL_STRIDE,
} from '../../structural/misc/parameter-list';

/**
 * AST builder for parameter list nodes.
 *
 * Reads the flat buffer written by the parameter list parser
 * and constructs a {@link ParameterList} node with optional source locations.
 */
export class ParameterListAstBuilder {
    /**
     * Builds a {@link ParameterList} node from a parsed buffer.
     *
     * @param source Original source string.
     * @param buf Buffer written by the parameter list parser.
     * @param isLocIncluded Whether to attach source locations to nodes.
     *
     * @returns ParameterList AST node.
     */
    public static parse(source: string, buf: Int32Array, isLocIncluded: boolean): ParameterList {
        const count = buf[PL_COUNT];
        const listStart = buf[PL_LIST_START];
        const listEnd = buf[PL_LIST_END];

        const result: ParameterList = {
            type: NodeType.ParameterList,
            children: [],
        };

        if (isLocIncluded) {
            result.start = listStart;
            result.end = listEnd;
        }

        for (let i = 0; i < count; i += 1) {
            const pidx = PL_HEADER + i * PL_STRIDE;
            const start = buf[pidx + PL_PARAM_START];
            const end = buf[pidx + PL_PARAM_END];
            const flags = buf[pidx + PL_PARAM_FLAGS];

            if (start === -1) {
                result.children.push(null);
            } else {
                // Extract quote type from bits 0-1
                const quoteTypeCode = flags & 0x03;
                let quoteType: QuoteType;
                if (quoteTypeCode === 1) {
                    quoteType = QuoteType.Single;
                } else if (quoteTypeCode === 2) {
                    quoteType = QuoteType.Double;
                } else if (quoteTypeCode === 3) {
                    quoteType = QuoteType.Backtick;
                } else {
                    quoteType = QuoteType.None;
                }

                // Extract transform flag from bit 2
                const needsTransform = (flags & PL_FLAG_TRANSFORM) !== 0;

                // Get raw source text
                let value = source.slice(start, end);

                // Unquote and unescape
                if (quoteType !== QuoteType.None) {
                    // Strip bounding quotes and unescape the quote character
                    value = QuoteUtils.removeQuotesAndUnescape(value);
                }

                // Unescape separator characters if transform flag is set
                if (needsTransform) {
                    value = QuoteUtils.unescapeSingleEscapedOccurrences(value, COMMA);
                }

                const node: Parameter = {
                    type: NodeType.Parameter,
                    value,
                    quoteType,
                };

                if (isLocIncluded) {
                    // Location includes the quotes in the original source
                    node.start = start;
                    node.end = end;
                }

                result.children.push(node);
            }
        }

        return result;
    }
}
