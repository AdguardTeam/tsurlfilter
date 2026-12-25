import { RULE_INDEX_NONE } from '../../rules/rule';
import { copyString } from '../../utils/copy-string';
import { findNextLineBreakIndex } from '../../utils/string-utils';

import { type FilterListSourceMap } from './schema';

/**
 * Finds the text of a line in the source of a filter list. It does not check whether the line is a valid rule.
 *
 * @param lineStartIndex Start of the line.
 * @param source Raw filter list source.
 *
 * @returns Text of the line with the white space in it, also if it has only white space, or `null` if the line is empty
 * or if the index is at or after the end of the source.
 */
export const getRuleSourceText = (lineStartIndex: number, source: string): string | null => {
    // The rule is the last line of the source if no line break follows it.
    const [lineEndIndex] = findNextLineBreakIndex(source, lineStartIndex);

    if (lineStartIndex >= lineEndIndex) {
        return null;
    }

    return copyString(source.slice(lineStartIndex, lineEndIndex));
};

/**
 * Helper function to get the rule source index (line start index in the source) from the source map by the rule index.
 *
 * @param ruleIdx Rule index.
 * @param sourceMap Source map.
 *
 * @returns Rule source index or RULE_INDEX_NONE (-1).
 *
 * @note Similar to `Array.prototype.indexOf`, we return -1 if the rule index is not found.
 */
export const getRuleSourceIndex = (ruleIdx: number, sourceMap: FilterListSourceMap): number => {
    return sourceMap[ruleIdx] ?? RULE_INDEX_NONE;
};
