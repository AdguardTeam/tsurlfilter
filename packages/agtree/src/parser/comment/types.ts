/**
 * @file Shared comment parser types.
 *
 * All comment parsers write to `ctx.data`. Slot 0 is always the
 * `CommentKind` discriminator. Subsequent slots are kind-specific and
 * defined in each parser's file.
 */

/**
 * Comment sub-type discriminator.
 * Stored in `ctx.data[CM_KIND]` by all comment parsers. The values are public,
 * so they do not change when a kind is removed: `4` is not used any more.
 */
export enum CommentKind {
    Simple = 0,
    Preprocessor = 1,
    Hint = 2,
    Metadata = 3,
    Agent = 5,
}

/**
 * Slot 0 in `ctx.data`: CommentKind discriminator (used by all comment parsers).
 */
export const CM_KIND = 0;

/**
 * Minimum `ctx.data` slots required by the fixed-size comment parsers.
 *
 * This is the larger of the hint record buffer (`2 + 240 * 4`) and the agent
 * record buffer (`2 + 480 * 2`). It also covers the preprocessor's 167-slot
 * union buffer. Keeping this floor independent of cosmetic capacities makes
 * comment limits deterministic for fresh and previously grown pipelines.
 */
export const CM_COMMENT_MIN_DATA_SLOTS = 962;
