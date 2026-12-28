/* eslint-disable no-param-reassign */

/**
 * @file Header of a network rule record. The layout is described in `constants.ts`.
 */

import {
    NR_FLAGS_OFFSET,
    NR_MODIFIER_COUNT_OFFSET,
    NR_PATTERN_END_OFFSET,
    NR_PATTERN_START_OFFSET,
    NR_SEPARATOR_INDEX_OFFSET,
} from './constants';

/**
 * Header of a network rule record.
 */
export class NetworkRuleHeader {
    /**
     * Writes the header with `0` modifiers. If the rule has a modifier list,
     * `ModifierListParser` sets the number after this.
     *
     * @param data Buffer of the parser context.
     * @param offset Offset of the record in the buffer.
     * @param flags Rule flags.
     * @param patternStart Source offset of the pattern.
     * @param patternEnd Source offset after the pattern.
     * @param separator Source offset of the `$`, or `NO_VALUE`.
     */
    public static write(
        data: Int32Array,
        offset: number,
        flags: number,
        patternStart: number,
        patternEnd: number,
        separator: number,
    ): void {
        data[offset + NR_FLAGS_OFFSET] = flags;
        data[offset + NR_PATTERN_START_OFFSET] = patternStart;
        data[offset + NR_PATTERN_END_OFFSET] = patternEnd;
        data[offset + NR_SEPARATOR_INDEX_OFFSET] = separator;
        data[offset + NR_MODIFIER_COUNT_OFFSET] = 0;
    }
}
