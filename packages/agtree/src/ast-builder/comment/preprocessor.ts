/**
 * @file Preprocessor comment AST parser.
 *
 * Builds {@link PreProcessorCommentRule} nodes from parsed data.
 */

import { CommentRuleType, type PreProcessorCommentRule, RuleCategory } from '../../nodes';
import type { ParseOptions } from '../../options/parse-options';
import {
    CM_PREP_LE_DATA_OFFSET,
    CM_PREP_NAME_END_OFFSET,
    CM_PREP_NAME_START_OFFSET,
    CM_PREP_PARAMS_END_OFFSET,
    CM_PREP_PARAMS_START_OFFSET,
    CM_PREP_PL_DATA_OFFSET,
    PreprocessorDirective,
} from '../../structural/comment/preprocessor';
import {
    combineSyntax,
    SYNTAX_ADG,
    SYNTAX_UBO,
    type SyntaxFlags,
} from '../../vocabulary/syntax-flags';
import { LogicalExpressionAstBuilder } from '../misc/logical-expression';
import { ParameterListAstBuilder } from '../misc/parameter-list';
import { ValueAstBuilder } from '../misc/value';

/**
 * Syntaxes of the directives.
 *
 * @see https://adguard.com/kb/general/ad-filtering/create-own-filters/#pre-processor-directives
 * @see https://github.com/nickspaargaren/no-google/wiki/AdGuard-Specific-Syntax#pre-processor-directives
 */
const DIRECTIVE_SYNTAX: Readonly<Record<PreprocessorDirective, SyntaxFlags>> = {
    [PreprocessorDirective.If]: combineSyntax(SYNTAX_ADG, SYNTAX_UBO),
    [PreprocessorDirective.Else]: combineSyntax(SYNTAX_ADG, SYNTAX_UBO),
    [PreprocessorDirective.Endif]: combineSyntax(SYNTAX_ADG, SYNTAX_UBO),
    [PreprocessorDirective.Include]: combineSyntax(SYNTAX_ADG, SYNTAX_UBO),
    [PreprocessorDirective.SafariCbAffinity]: SYNTAX_ADG,
};

/**
 * Builds {@link PreProcessorCommentRule} AST nodes from parsed data.
 *
 * For `!#if` directives the `params` field is an `AnyExpressionNode` built
 * from the logical-expression node tree embedded in `data` at
 * {@link CM_PREP_LE_DATA_OFFSET} by `PreprocessorCommentParser.parse`.
 * For `!#safari_cb_affinity` the `params` field is a `ParameterList` built
 * from the parameter-list buffer embedded at {@link CM_PREP_PL_DATA_OFFSET}.
 */
export class PreprocessorCommentAstBuilder {
    /**
     * Builds a {@link PreProcessorCommentRule} node from parsed buffer data.
     *
     * @param source Original source string.
     * @param data Buffer written by `PreprocessorCommentParser.parse`.
     * @param dataOffset Offset within `data` where the comment header starts.
     * @param options Parse options.
     *
     * @returns PreProcessorCommentRule AST node.
     */
    public static parse(
        source: string,
        data: Int32Array,
        dataOffset = 0,
        options: ParseOptions = {},
    ): PreProcessorCommentRule {
        const nameStart = data[dataOffset + CM_PREP_NAME_START_OFFSET];
        const nameEnd = data[dataOffset + CM_PREP_NAME_END_OFFSET];
        const paramsStart = data[dataOffset + CM_PREP_PARAMS_START_OFFSET];
        const paramsEnd = data[dataOffset + CM_PREP_PARAMS_END_OFFSET];

        const name = ValueAstBuilder.parse(source, nameStart, nameEnd, options.isLocIncluded ?? false);

        // The parser accepts only the names of the known directives
        const directive = source.slice(nameStart, nameEnd) as PreprocessorDirective;

        const result: PreProcessorCommentRule = {
            type: CommentRuleType.PreProcessorCommentRule,
            category: RuleCategory.Comment,
            syntax: DIRECTIVE_SYNTAX[directive],
            name,
        };

        if (paramsStart !== -1 && paramsStart < paramsEnd) {
            if (directive === PreprocessorDirective.If) {
                result.params = LogicalExpressionAstBuilder.parse(
                    source,
                    data.subarray(dataOffset + CM_PREP_LE_DATA_OFFSET),
                    options.isLocIncluded ?? false,
                );
            } else if (directive === PreprocessorDirective.SafariCbAffinity) {
                result.params = ParameterListAstBuilder.parse(
                    source,
                    data.subarray(dataOffset + CM_PREP_PL_DATA_OFFSET),
                    options.isLocIncluded ?? false,
                );
            } else {
                // eslint-disable-next-line max-len
                result.params = ValueAstBuilder.parse(source, paramsStart, paramsEnd, options.isLocIncluded ?? false);
            }
        }

        if (options.isLocIncluded) {
            result.start = 0;
            result.end = source.length;
        }

        return result;
    }
}
