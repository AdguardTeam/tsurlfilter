/**
 * @file Hint comment AST parser.
 *
 * Builds {@link HintCommentRule} nodes from parsed data.
 */

import {
    CommentRuleType,
    type Hint,
    type HintCommentRule,
    NodeType,
    RuleCategory,
} from '../../nodes';
import type { ParseOptions } from '../../options/parse-options';
import {
    CM_HINT_COUNT_OFFSET,
    CM_HINT_RECORDS_OFFSET,
    HINT_FIELD_NAME_END,
    HINT_FIELD_NAME_START,
    HINT_FIELD_PARAMS_END,
    HINT_FIELD_PARAMS_START,
    HINT_RECORD_STRIDE,
    MAX_HINT_COUNT,
} from '../../structural/comment/hint';
import { findTokenAt, type ParserContext } from '../../structural/context';
import { ParameterListParser, PL_BUFFER_SIZE } from '../../structural/misc/parameter-list';
import { SYNTAX_ADG } from '../../vocabulary/syntax-flags';
import { ParameterListAstBuilder } from '../misc/parameter-list';
import { ValueAstBuilder } from '../misc/value';

/**
 * Builds {@link HintCommentRule} AST nodes from parsed data.
 */
export class HintCommentAstBuilder {
    /**
     * Builds a {@link HintCommentRule} node from the record and the tokens of the rule.
     *
     * @param ctx Parser context, after `HintCommentParser.parse`.
     * @param dataOffset Offset within `ctx.data` where the comment header starts.
     * @param options Parse options.
     *
     * @returns HintCommentRule AST node.
     */
    public static parse(
        ctx: ParserContext,
        dataOffset = 0,
        options: ParseOptions = {},
    ): HintCommentRule {
        const { source, data } = ctx;
        const isLocIncluded = options.isLocIncluded ?? false;
        // Never read past the fixed comment-record capacity, even if a caller
        // builds from a buffer the parser did not write (defensive bound).
        const count = Math.min(data[dataOffset + CM_HINT_COUNT_OFFSET], MAX_HINT_COUNT);
        const children: Hint[] = new Array(count);
        let params: Int32Array | undefined;
        let ti = 0;

        for (let i = 0; i < count; i += 1) {
            const base = dataOffset + CM_HINT_RECORDS_OFFSET + i * HINT_RECORD_STRIDE;
            const nameStart = data[base + HINT_FIELD_NAME_START];
            const nameEnd = data[base + HINT_FIELD_NAME_END];
            const paramsStart = data[base + HINT_FIELD_PARAMS_START];
            const paramsEnd = data[base + HINT_FIELD_PARAMS_END];

            const name = ValueAstBuilder.parse(source, nameStart, nameEnd, isLocIncluded);

            const hint: Hint = {
                type: NodeType.Hint,
                name,
            };

            if (paramsStart !== -1) {
                // The parentheses are not part of the list
                const listStart = paramsStart + 1;
                const listEnd = paramsEnd - 1;
                const startTi = findTokenAt(ctx, ti, listStart);
                ti = findTokenAt(ctx, startTi, listEnd);

                params ??= new Int32Array(PL_BUFFER_SIZE);
                ParameterListParser.parse(ctx, startTi, ti, listStart, listEnd, params);
                hint.params = ParameterListAstBuilder.parse(source, params, isLocIncluded);
            }

            if (isLocIncluded) {
                hint.start = nameStart;
                hint.end = paramsStart !== -1 ? paramsEnd : nameEnd;
            }

            children[i] = hint;
        }

        const result: HintCommentRule = {
            type: CommentRuleType.HintCommentRule,
            category: RuleCategory.Comment,
            syntax: SYNTAX_ADG,
            children,
        };

        if (isLocIncluded) {
            result.start = 0;
            result.end = source.length;
        }

        return result;
    }
}
