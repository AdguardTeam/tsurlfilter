/* eslint-disable jsdoc/require-description-complete-sentence */
/**
 * @file Metadata comment parser.
 *
 * Handles `! Header: value` and `# Header: value` rules.
 * Records the marker, header name, and value bounds in `ctx.data`.
 *
 * ## Data Layout
 * [0] KIND - CommentKind.Metadata
 * [1] MARKER_START - Source offset of ! or # marker
 * [2] HEADER_START - Start of header name
 * [3] HEADER_END - End of header name
 * [4] VALUE_START - Start of value (after colon)
 * [5] VALUE_END - End of value
 * [6] MARKER_IS_HASH - 1 if marker is `#`, 0 if `!`.
 *
 * @see {@link https://help.eyeo.com/adblockplus/how-to-write-filters#special-comments}
 */

import { CHAR_HYPHEN, CHAR_SPACE } from '../../tokenizer/char-codes';
import { TokenType } from '../../tokenizer/token-types';
import type { ParserContext } from '../context';
import { lastNonWs, skipWs, tokenStart } from '../context';
import type { StructuralParser } from '../types';

import { CM_KIND, CommentKind } from './types';

/**
 * Buffer offset: marker position (! Or #).
 */
export const CM_META_MARKER_OFFSET = 1;

/**
 * Buffer offset: start of header name.
 */
export const CM_META_HEADER_START_OFFSET = 2;

/**
 * Buffer offset: end of header name.
 */
export const CM_META_HEADER_END_OFFSET = 3;

/**
 * Buffer offset: start of value (after colon).
 */
export const CM_META_VALUE_START_OFFSET = 4;

/**
 * Buffer offset: end of value.
 */
export const CM_META_VALUE_END_OFFSET = 5;

/**
 * Buffer offset: 1 if the marker character is `#`, 0 if `!`.
 */
export const CM_META_MARKER_IS_HASH = 6;

/**
 * Known metadata header names in lowercase, grouped by their first letter. Between
 * the words, uBlock Origin accepts spaces or a hyphen, so a space here stands for
 * both, e.g. for `Diff-Path` and `Diff Path`.
 */
const HEADERS_BY_FIRST_LETTER: ReadonlyMap<number, readonly string[]> = new Map([
    ['checksum'],
    ['description', 'diff expires', 'diff name', 'diff path'],
    ['expires'],
    ['homepage'],
    ['last modified', 'lastmodified', 'licence', 'license'],
    ['redirect'],
    ['title', 'time updated', 'timeupdated'],
    ['version'],
].map((headers) => [headers[0].charCodeAt(0), headers]));

/**
 * The bit that differs between the cases of an ASCII letter.
 */
const CASE_BIT = 0x20;

/**
 * Compares a text with a header name.
 *
 * @param source Source string.
 * @param start Offset where the text begins.
 * @param header Lowercase header name.
 *
 * @returns End offset of the header, or `-1` if the text is different.
 */
function matchHeader(source: string, start: number, header: string): number {
    let offset = start;

    for (let i = 0; i < header.length; i += 1) {
        const expected = header.charCodeAt(i);
        const code = source.charCodeAt(offset);

        if (expected !== CHAR_SPACE) {
            // eslint-disable-next-line no-bitwise
            if ((code | CASE_BIT) !== expected) {
                return -1;
            }
            offset += 1;
        } else if (code === CHAR_HYPHEN) {
            offset += 1;
        } else if (code === CHAR_SPACE) {
            while (source.charCodeAt(offset) === CHAR_SPACE) {
                offset += 1;
            }
        } else {
            return -1;
        }
    }

    return offset;
}

/**
 * Finds the end of a known metadata header name.
 *
 * This is not a regexp, because the engine keeps the last matched string, i.e.
 * the whole filter list, in memory.
 *
 * @param source Source string.
 * @param start Offset where the header candidate begins.
 *
 * @returns End offset of the header, or `-1` if there is no known header.
 */
export function matchMetadataHeaderEnd(source: string, start: number): number {
    // eslint-disable-next-line no-bitwise
    const headers = HEADERS_BY_FIRST_LETTER.get(source.charCodeAt(start) | CASE_BIT);
    if (!headers) {
        return -1;
    }

    for (const header of headers) {
        const end = matchHeader(source, start, header);
        if (end !== -1) {
            return end;
        }
    }

    return -1;
}

/**
 * Whether the comment at `start` is a metadata comment (`! Header: value`).
 *
 * The header name alone is not enough: `! Title of the list` is a plain
 * comment in 4.x, and the generator used to add a colon to it, changing the
 * list text (F-077). A metadata comment needs a `:` after the header name,
 * with optional spaces or tabs in between.
 *
 * @param source Source string holding the comment.
 * @param start Offset of the first character after the `!`/`#` marker and
 *   its whitespace.
 * @param end Exclusive end offset of the comment.
 *
 * @returns `true` if the comment is a metadata comment.
 */
export function isMetadataComment(source: string, start: number, end = source.length): boolean {
    const headerEnd = matchMetadataHeaderEnd(source, start);

    if (headerEnd === -1) {
        return false;
    }

    let i = headerEnd;
    while (i < end && (source[i] === ' ' || source[i] === '\t')) {
        i += 1;
    }

    return i < end && source[i] === ':';
}

/**
 * Parser for metadata comment rules (`! Header: value`).
 */
export class MetadataCommentParser implements StructuralParser {
    /**
     * Fills `ctx.data` with metadata structural indices.
     *
     * Assumes the caller has already confirmed the rule is a metadata comment
     * with {@link isMetadataComment}.
     *
     * @param ctx Parser context (tokenizer output must be loaded).
     * @param startTi Inclusive start token index. Defaults to 0.
     * @param endTi Exclusive end token index. Defaults to ctx.tokenCount.
     * @param dataOffset Offset within ctx.data to write output. Defaults to 0.
     */
    public static parse(ctx: ParserContext, startTi = 0, endTi = ctx.tokenCount, dataOffset = 0): void {
        const { data, source } = ctx;

        // Skip leading whitespace, then consume marker
        let ti = skipWs(ctx, startTi, endTi);

        const markerTi = ti;
        const markerStart = tokenStart(ctx, ti);

        // skip `!` or `#`
        ti += 1;

        // Skip whitespace after marker
        ti = skipWs(ctx, ti, endTi);

        const headerStart = tokenStart(ctx, ti);

        const headerEnd = matchMetadataHeaderEnd(source, headerStart);

        while (ti < endTi && ctx.ends[ti] <= headerEnd) {
            ti += 1;
        }

        // Expect a Colon separator
        ti = skipWs(ctx, ti, endTi);

        if (ti < endTi && ctx.types[ti] === TokenType.Colon) {
            // skip `:`
            ti += 1;
        }

        // Skip whitespace before value
        ti = skipWs(ctx, ti, endTi);

        const valueTi = ti;
        const valueStart = tokenStart(ctx, ti);

        // Value end: last non-whitespace token's end position
        const lastTi = lastNonWs(ctx, valueTi, endTi);
        const valueEnd = lastTi >= 0 ? ctx.ends[lastTi] : valueStart;

        data[dataOffset + CM_KIND] = CommentKind.Metadata;
        data[dataOffset + CM_META_MARKER_OFFSET] = markerStart;
        data[dataOffset + CM_META_HEADER_START_OFFSET] = headerStart;
        data[dataOffset + CM_META_HEADER_END_OFFSET] = headerEnd;
        data[dataOffset + CM_META_VALUE_START_OFFSET] = valueStart;
        data[dataOffset + CM_META_VALUE_END_OFFSET] = valueEnd;
        data[dataOffset + CM_META_MARKER_IS_HASH] = ctx.types[markerTi] === TokenType.HashMark ? 1 : 0;
    }

    /**
     * Returns the source offset of the comment marker (`!` or `#`).
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source offset of the marker character.
     */
    public static markerStart(data: Int32Array): number {
        return data[CM_META_MARKER_OFFSET];
    }

    /**
     * Returns the source start of the metadata header name.
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source start offset of the header name.
     */
    public static headerStart(data: Int32Array): number {
        return data[CM_META_HEADER_START_OFFSET];
    }

    /**
     * Returns the exclusive source end of the metadata header name.
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source end offset of the header name.
     */
    public static headerEnd(data: Int32Array): number {
        return data[CM_META_HEADER_END_OFFSET];
    }

    /**
     * Returns the source start of the metadata value.
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source start offset of the value.
     */
    public static valueStart(data: Int32Array): number {
        return data[CM_META_VALUE_START_OFFSET];
    }

    /**
     * Returns the exclusive source end of the metadata value.
     *
     * @param data Buffer written by `parse`.
     *
     * @returns Source end offset of the value.
     */
    public static valueEnd(data: Int32Array): number {
        return data[CM_META_VALUE_END_OFFSET];
    }
}
