/* eslint-disable no-param-reassign */

/**
 * @file Parser context — shared state passed through the parser chain.
 *
 * All parsers (network-rule → modifier-list → modifier → value) operate
 * on the same context. This avoids parameter threading and keeps the
 * chaining ergonomic, and the buffers are reused for every rule.
 */

import type { CapacityRegion, GrowableRegion } from '../errors/capacity-overflow-error';
import {
    CapacityOverflowError,
    REGION_DOMAINS,
    REGION_MODIFIERS,
    REGION_SCRIPTLET_BODY,
    REGION_TOKENS,
} from '../errors/capacity-overflow-error';
import {
    MAX_DOMAIN_CAPACITY,
    MAX_MODIFIER_CAPACITY,
    MAX_SCRIPTLET_BODY_CAPACITY,
    MAX_TOKEN_CAPACITY,
} from '../limits';
import { RegexLiteralFinder, skipRegexFlags } from '../shared/regex-pattern';
import { TokenType } from '../tokenizer/token-types';
import type { Tokenizer } from '../tokenizer/tokenizer';

import { CM_COMMENT_MIN_DATA_SLOTS } from './comment/types';
import {
    CR_MODIFIER_RECORDS_OFFSET,
    slDataOffset as crSlDataOffset,
    DEFAULT_DOMAIN_CAPACITY,
    DEFAULT_MODIFIER_CAPACITY,
    DOMAIN_RECORD_STRIDE,
    EH_UBO_MODS_DATA_SLOTS,
    MAX_MODIFIER_RECORD_STRIDE,
    SCRIPTLET_BODY_DATA_CAPACITY,
} from './cosmetic/constants';
import { isSeparatorStart } from './cosmetic/separator';
import { SL_MIN_DATA_SLOTS } from './css/selector-list/constants';
import { NR_MODIFIER_RECORDS_OFFSET } from './network/constants';

/**
 * Parse status: success — structural data in `data` is complete.
 */
export const CTX_STATUS_OK = 0;

/**
 * Parse status: recoverable overflow (`grow === false`). A structural parser
 * ran out of buffer capacity. The data already written remains usable but is
 * truncated.
 */
export const CTX_STATUS_OVERFLOW = 1;

/**
 * Parse status: hard-cap overflow. Growth required would exceed the module
 * hard cap. The pipeline parser will throw {@link CapacityOverflowError}
 * and clear this to {@link CTX_STATUS_OK}.
 */
export const CTX_STATUS_HARD_CAP = 2;

/**
 * Offset where the shared domain-records region begins, relative to the rule
 * header.
 *
 * Domain records are only written for cosmetic rules, whose header is larger
 * than the network header ({@link CR_MODIFIER_RECORDS_OFFSET} = 7 slots vs
 * {@link NR_MODIFIER_RECORDS_OFFSET} = 5). Using the cosmetic size for both
 * layouts keeps network rules correct (their header simply ends earlier) and
 * prevents the last cosmetic modifier record from overlapping the first
 * domain record when a small capacity makes the regions adjacent.
 *
 * The offset also reserves the records of the uBO modifiers, because their
 * parser does not grow the modifier region.
 */
export const DATA_HEADER_SIZE = EH_UBO_MODS_DATA_SLOTS
    + Math.max(NR_MODIFIER_RECORDS_OFFSET, CR_MODIFIER_RECORDS_OFFSET);

/**
 * Hard cap of every region.
 */
const HARD_CAPS: Readonly<Record<CapacityRegion, number>> = {
    [REGION_TOKENS]: MAX_TOKEN_CAPACITY,
    [REGION_MODIFIERS]: MAX_MODIFIER_CAPACITY,
    [REGION_DOMAINS]: MAX_DOMAIN_CAPACITY,
    [REGION_SCRIPTLET_BODY]: MAX_SCRIPTLET_BODY_CAPACITY,
};

/**
 * Default initial number of tokens per rule.
 * Shared default across network and comment rules.
 */
const DEFAULT_TOKEN_CAPACITY = 1024;

/**
 * Shared parser context.
 *
 * Holds references to tokenizer output buffers, the source string,
 * and the output Int32Array. All parsers read tokens and write
 * structural indices through this single object.
 */
export interface ParserContext {
    /**
     * Original source string.
     */
    source: string;

    /**
     * Source offset for the first token (usually 0).
     */
    sourceStart: number;

    /**
     * Token types buffer (from tokenizer).
     */
    types: Uint8Array;

    /**
     * Token end positions buffer (from tokenizer).
     */
    ends: Uint32Array;

    /**
     * Number of valid tokens in the buffer. It is `0` if the rule was read without
     * tokens, see `PlainNetworkRuleFastPath`.
     */
    tokenCount: number;

    /**
     * Output data buffer (Int32Array with structural indices).
     */
    data: Int32Array;

    /**
     * Number of modifiers that the buffer can hold now.
     */
    maxMods: number;

    /**
     * Number of domains that the buffer can hold now.
     */
    maxDomains: number;

    /**
     * Number of Int32 slots that the scriptlet body region has now.
     */
    maxScriptletBody: number;

    /**
     * Whether buffers may grow dynamically on overflow (up to the hard caps
     * defined in `src/limits.ts`). When `false` the parser preserves the
     * legacy behaviour: structural parsers set `status = 1` and bail.
     */
    grow: boolean;

    /**
     * The region that most recently triggered hard-cap overflow.
     * Set by structural parsers before writing `status = 2`. Cleared by the
     * pipeline parser after throwing {@link CapacityOverflowError}.
     */
    overflowRegion?: CapacityRegion;

    /**
     * Finds the end of the regexp values of the current source.
     */
    readonly regexFinder: RegexLiteralFinder;

    /**
     * Tells for each `]` token whether an AdGuard modifier list can end there. Only
     * the search for the end of the list uses it, and it grows when needed.
     */
    listEnds: Uint8Array;

    /**
     * Parse status code:
     *
     *   - `0` — Success. The structural data in `data` is complete.
     *   - `1` — Recoverable overflow (`grow === false`). A structural parser
     *           ran out of buffer capacity. The data already written remains
     *           usable but is truncated.
     *   - `2` — Hard-cap overflow. The growth required would exceed the module
     *           hard cap. The pipeline parser will throw
     *           {@link CapacityOverflowError} and clear this to `0`.
     *
     * Parsers MUST NOT throw for overflow; they MUST set this field and return
     * early. Lexical or semantic syntax errors are still reported via thrown
     * {@link AdblockSyntaxError}s.
     */
    status: 0 | 1 | 2;

    /**
     * Parse generation.
     *
     * Incremented every time the context starts or ends a parse
     * ({@link initParserContext}, {@link resetCtxData}). Data readers capture
     * the value they were created with and refuse to read afterwards, because
     * the next parse overwrites `data`, `types` and `source` in place — a
     * reader kept across a parse would silently return another rule's data
     * (F-042).
     */
    generation: number;
}

/**
 * Compute the total `ctx.data` length needed for given capacity triple.
 *
 * @param maxMods Number of modifier records.
 * @param maxDomains Number of domain records.
 * @param maxScriptletBody Number of scriptlet body slots.
 *
 * @returns Required `Int32Array` length.
 */
function computeDataLength(maxMods: number, maxDomains: number, maxScriptletBody: number): number {
    // The selector-list region is stored after the header/modifier/domain/
    // scriptlet regions, so a long selector cannot overwrite domain records
    // and a `[$...]` modifier list cannot shift it out of the buffer.
    const baseLength = Math.max(
        DATA_HEADER_SIZE
            + maxMods * MAX_MODIFIER_RECORD_STRIDE
            + maxDomains * DOMAIN_RECORD_STRIDE
            + maxScriptletBody,
        CM_COMMENT_MIN_DATA_SLOTS,
    );

    return baseLength + SL_MIN_DATA_SLOTS;
}

/**
 * Creates a pre-allocated ParserContext.
 *
 * @param tokenCapacity Initial number of tokens.
 * @param modifierCapacity Initial number of modifiers.
 * @param domainCapacity Initial number of domains.
 * @param scriptletBodyCapacity Initial number of scriptlet body Int32 slots.
 * @param grow Whether buffers may grow dynamically on overflow.
 * @param tokenizer Tokenizer that feeds the context. The context uses its token
 *   arrays. Without it, the context creates its own ones.
 *
 * @returns A new ParserContext ready for use.
 */
export function createParserContext(
    tokenCapacity = DEFAULT_TOKEN_CAPACITY,
    modifierCapacity = DEFAULT_MODIFIER_CAPACITY,
    domainCapacity = DEFAULT_DOMAIN_CAPACITY,
    scriptletBodyCapacity = SCRIPTLET_BODY_DATA_CAPACITY,
    grow = true,
    tokenizer?: Tokenizer,
): ParserContext {
    return {
        source: '',
        sourceStart: 0,
        types: tokenizer?.types ?? new Uint8Array(tokenCapacity),
        ends: tokenizer?.ends ?? new Uint32Array(tokenCapacity),
        tokenCount: 0,
        data: new Int32Array(computeDataLength(modifierCapacity, domainCapacity, scriptletBodyCapacity)),
        maxMods: modifierCapacity,
        maxDomains: domainCapacity,
        maxScriptletBody: scriptletBodyCapacity,
        grow,
        regexFinder: new RegexLiteralFinder(),
        listEnds: new Uint8Array(tokenCapacity),
        status: CTX_STATUS_OK,
        generation: 0,
    };
}

/**
 * Grow one of the three growable regions of `ctx.data` and update
 * `ctx.maxMods` / `ctx.maxDomains` / `ctx.maxScriptletBody` accordingly.
 *
 * The function reallocates `ctx.data` to a new `Int32Array`, copies the
 * already-written header + earlier regions into their correct positions in
 * the new layout, and updates the capacity fields on `ctx`.
 *
 * Regions are written sequentially:
 *  modifier records → domain records → scriptlet body.
 *
 * Growing a region that comes before another shifts the later regions to
 * higher offsets; the copy logic handles this correctly.
 *
 * @param ctx Parser context whose `data` buffer will be reallocated.
 * @param region Which region to grow ({@link REGION_MODIFIERS}, {@link REGION_DOMAINS},
 *   or {@link REGION_SCRIPTLET_BODY}).
 * @param needed Capacity that the caller needs (records for mod/domain; slots
 *   for scriptlet). The region at least doubles, up to its hard cap.
 * @param dataOffset Offset within `ctx.data` where the CR/NR header starts.
 *   Non-zero for `parseRange()` sub-parses; the header and every region are
 *   copied at the same offset in the new buffer.
 *
 * @returns `true` on success; `false` if `needed` exceeds the hard cap
 *          (caller should then set `ctx.overflowRegion` and `ctx.status = 2`).
 */
export function growCtxRegion(
    ctx: ParserContext,
    region: GrowableRegion,
    needed: number,
    dataOffset = 0,
): boolean {
    const oldMaxMods = ctx.maxMods;
    const oldMaxDomains = ctx.maxDomains;
    const oldMaxScriptlet = ctx.maxScriptletBody;

    let oldCapacity = oldMaxScriptlet;
    if (region === REGION_MODIFIERS) {
        oldCapacity = oldMaxMods;
    } else if (region === REGION_DOMAINS) {
        oldCapacity = oldMaxDomains;
    }

    const hardCap = HARD_CAPS[region];
    if (needed > hardCap) {
        return false;
    }

    const newCapacity = Math.min(Math.max(needed, oldCapacity * 2), hardCap);

    const newMaxMods = region === REGION_MODIFIERS ? newCapacity : oldMaxMods;
    const newMaxDomains = region === REGION_DOMAINS ? newCapacity : oldMaxDomains;
    const newMaxScriptlet = region === REGION_SCRIPTLET_BODY ? newCapacity : oldMaxScriptlet;

    const oldData = ctx.data;
    const newData = new Int32Array(dataOffset + computeDataLength(newMaxMods, newMaxDomains, newMaxScriptlet));

    // Preserve anything before the caller's header (sub-parser composition).
    if (dataOffset > 0) {
        newData.set(oldData.subarray(0, dataOffset), 0);
    }

    // Copy the header and the modifier records, which start at a fixed offset.
    const oldDomainStart = dataOffset + DATA_HEADER_SIZE + oldMaxMods * MAX_MODIFIER_RECORD_STRIDE;
    const newDomainStart = dataOffset + DATA_HEADER_SIZE + newMaxMods * MAX_MODIFIER_RECORD_STRIDE;
    newData.set(oldData.subarray(dataOffset, oldDomainStart), dataOffset);

    // Copy domain records — offset shifts when maxMods grew.
    const domSlots = oldMaxDomains * DOMAIN_RECORD_STRIDE;
    newData.set(oldData.subarray(oldDomainStart, oldDomainStart + domSlots), newDomainStart);

    // Copy scriptlet body region — offset shifts when maxMods or maxDomains grew.
    const oldScriptletStart = oldDomainStart + oldMaxDomains * DOMAIN_RECORD_STRIDE;
    const newScriptletStart = newDomainStart + newMaxDomains * DOMAIN_RECORD_STRIDE;
    newData.set(
        oldData.subarray(oldScriptletStart, oldScriptletStart + oldMaxScriptlet),
        newScriptletStart,
    );

    // Copy the selector-list region, which lives at the end of the buffer.
    const oldSelectorStart = oldData.length - SL_MIN_DATA_SLOTS;
    const newSelectorStart = newData.length - SL_MIN_DATA_SLOTS;
    newData.set(oldData.subarray(oldSelectorStart), newSelectorStart);

    ctx.data = newData;
    ctx.maxMods = newMaxMods;
    ctx.maxDomains = newMaxDomains;
    ctx.maxScriptletBody = newMaxScriptlet;
    return true;
}

/**
 * Gives the context the current token arrays of its tokenizer. A tokenizer that
 * grows creates new ones, and the old ones can be empty after that.
 *
 * @param ctx Parser context.
 * @param tokenizer Tokenizer that feeds the context.
 */
export function updateTokenArrays(ctx: ParserContext, tokenizer: Tokenizer): void {
    ctx.types = tokenizer.types;
    ctx.ends = tokenizer.ends;
}

/**
 * Shrink `ctx.data` back to the supplied default capacities and release what
 * the context holds on to from the last parse.
 *
 * Called by pipeline-parser `reset()` methods. The source string is dropped:
 * for a filter list it is the whole list, which would otherwise stay
 * reachable for as long as the parser lives. If the current capacities
 * already match the defaults, `ctx.data` is not reallocated.
 *
 * @param ctx Parser context to reset.
 * @param defaultMaxMods Default modifier capacity.
 * @param defaultMaxDomains Default domain capacity.
 * @param defaultMaxScriptlet Default scriptlet body capacity.
 * @param tokenizer Tokenizer that feeds the context, already reset. When
 * given, the context's token arrays are pointed at the tokenizer's current
 * ones, so a grown pair left over from the last parse is released too.
 */
export function resetCtxData(
    ctx: ParserContext,
    defaultMaxMods: number,
    defaultMaxDomains: number,
    defaultMaxScriptlet: number,
    tokenizer?: Tokenizer,
): void {
    if (
        ctx.maxMods !== defaultMaxMods
        || ctx.maxDomains !== defaultMaxDomains
        || ctx.maxScriptletBody !== defaultMaxScriptlet
    ) {
        ctx.data = new Int32Array(computeDataLength(defaultMaxMods, defaultMaxDomains, defaultMaxScriptlet));
        ctx.maxMods = defaultMaxMods;
        ctx.maxDomains = defaultMaxDomains;
        ctx.maxScriptletBody = defaultMaxScriptlet;
    }

    if (tokenizer) {
        updateTokenArrays(ctx, tokenizer);
    }

    // Release the buffer of a long rule
    if (ctx.listEnds.length > DEFAULT_TOKEN_CAPACITY) {
        ctx.listEnds = new Uint8Array(DEFAULT_TOKEN_CAPACITY);
    }

    ctx.source = '';
    ctx.sourceStart = 0;
    ctx.overflowRegion = undefined;
    ctx.status = CTX_STATUS_OK;
    ctx.tokenCount = 0;
    ctx.generation += 1;
}

/**
 * Initialize the context for a new parse.
 *
 * @param ctx Context to initialize.
 * @param source Source string.
 * @param tokens Tokenizer instance after calling tokenize(), or `null` if the
 *   parse needs no tokens.
 * @param sourceStart Source offset (default 0).
 */
export function initParserContext(
    ctx: ParserContext,
    source: string,
    tokens: Tokenizer | null,
    sourceStart = 0,
): void {
    ctx.source = source;
    ctx.sourceStart = sourceStart;
    if (tokens !== null) {
        ctx.types = tokens.types;
        ctx.ends = tokens.ends;
        ctx.tokenCount = tokens.tokenCount;
    } else {
        ctx.tokenCount = 0;
    }
    ctx.regexFinder.reset();
    ctx.status = CTX_STATUS_OK;
    ctx.generation += 1;
}

/**
 * Throws if the last structural parse ran out of capacity. The context is ready for the next rule after that.
 *
 * @param ctx Parser context.
 *
 * @throws CapacityOverflowError if a region would exceed its hard cap.
 * @throws Error if a buffer that may not grow is full.
 */
export function throwOnOverflow(ctx: ParserContext): void {
    const { status, overflowRegion } = ctx;
    if (status === CTX_STATUS_OK) {
        return;
    }

    ctx.status = CTX_STATUS_OK;
    ctx.overflowRegion = undefined;

    if (status === CTX_STATUS_HARD_CAP) {
        const region = overflowRegion ?? REGION_TOKENS;
        throw new CapacityOverflowError(region, HARD_CAPS[region] + 1, HARD_CAPS[region]);
    }

    throw new Error('Parser data buffer overflow: rule too large for current capacity');
}

/**
 * Returns the source-string start index of a token.
 * Token `i` starts where token `i-1` ended. Token 0 starts at `sourceStart`.
 *
 * @param ctx Parser context.
 * @param ti Token index.
 *
 * @returns Source start index of the token.
 */
export function tokenStart(ctx: ParserContext, ti: number): number {
    return ti === 0 ? ctx.sourceStart : ctx.ends[ti - 1];
}

/**
 * Finds the token that starts at a source offset.
 *
 * @param ctx Parser context.
 * @param ti Token index where the search starts.
 * @param offset Source offset where a token starts, or the end of the last token.
 *
 * @returns Token index, or the number of the tokens for the end of the last one.
 */
export function findTokenAt(ctx: ParserContext, ti: number, offset: number): number {
    while (tokenStart(ctx, ti) < offset) {
        ti += 1;
    }
    return ti;
}

/**
 * Skip a single whitespace token if present.
 * The tokenizer groups consecutive whitespace into one token,
 * so skipping one Whitespace token is sufficient.
 *
 * @param ctx Parser context.
 * @param ti Current token index.
 * @param end Exclusive upper bound. Tokens at or after it are never read.
 *
 * @returns Token index after optional whitespace.
 */
export function skipWs(ctx: ParserContext, ti: number, end: number): number {
    return ti < end && ctx.types[ti] === TokenType.Whitespace ? ti + 1 : ti;
}

/**
 * Skips the flags directly after the closing `/` of a regexp literal, e.g. the
 * `i` in `/example/i`, and the white space after them.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the closing `/`.
 * @param end Exclusive upper bound. Tokens at or after it are never read.
 *
 * @returns Token index of the first token after the literal.
 */
export function skipRegexFlagsAndWs(ctx: ParserContext, slashTi: number, end: number): number {
    const { source, ends } = ctx;
    const flagsEnd = skipRegexFlags(source, ends[slashTi], ends[end - 1]);
    let ti = slashTi + 1;

    // Flags and other letters, e.g. `gz`, are one token
    while (ti < end && ends[ti] <= flagsEnd) {
        ti += 1;
    }

    return skipWs(ctx, ti, end);
}

/**
 * Checks whether a `/` closes a regexp domain: a `,` or a cosmetic separator
 * follows it, optionally after flags and white space, e.g. in `/a##b/i ##.ad`.
 *
 * @param ctx Parser context.
 * @param slashTi Token index of the `/`.
 * @param endTi Exclusive end of the rule.
 *
 * @returns Whether the token closes a regexp domain.
 */
export function endsRegexDomain(ctx: ParserContext, slashTi: number, endTi: number): boolean {
    const { types } = ctx;
    const ti = skipRegexFlagsAndWs(ctx, slashTi, endTi);
    return ti < endTi && (types[ti] === TokenType.Comma || isSeparatorStart(types, ti, endTi));
}

/**
 * Skip a single trailing whitespace token when scanning backward.
 * The tokenizer groups consecutive whitespace into one token,
 * so skipping one Whitespace token is sufficient.
 *
 * @param ctx Parser context.
 * @param ti Current token index (scanning backward from here).
 * @param low Inclusive lower bound — will not skip below this index.
 *
 * @returns Token index after optional backward whitespace skip.
 */
export function skipWsBack(ctx: ParserContext, ti: number, low: number): number {
    return ti >= low && ctx.types[ti] === TokenType.Whitespace ? ti - 1 : ti;
}

/**
 * Returns the index of the last token in `[startTi, endTi)` that is not Whitespace.
 * Returns `-1` if there are no non-whitespace tokens in the range.
 *
 * @param ctx Parser context.
 * @param startTi Start of range (inclusive).
 * @param endTi End of range (exclusive).
 *
 * @returns Index of last non-whitespace token, or `-1`.
 */
export function lastNonWs(ctx: ParserContext, startTi: number, endTi: number): number {
    let ti = endTi - 1;
    while (ti >= startTi && ctx.types[ti] === TokenType.Whitespace) {
        ti -= 1;
    }
    return ti >= startTi ? ti : -1;
}

/**
 * Advance to the next occurrence of `tokenType`, or to `end`.
 *
 * @param ctx Parser context.
 * @param ti Current token index.
 * @param end Token count boundary.
 * @param tokenType Token type to stop at.
 *
 * @returns Token index at the found token or `end`.
 */
export function skipUntil(ctx: ParserContext, ti: number, end: number, tokenType: number): number {
    const { types } = ctx;
    while (ti < end && types[ti] !== tokenType) {
        ti += 1;
    }
    return ti;
}

/**
 * Finds the last token of a type in `[startTi, endTi)`.
 *
 * `types.lastIndexOf()` has no lower bound. If the rule has no such token, it
 * reads all tokens before the rule, and these can be a whole filter list.
 *
 * @param ctx Parser context.
 * @param startTi Start of range (inclusive).
 * @param endTi End of range (exclusive).
 * @param tokenType Token type to find.
 *
 * @returns Index of the last token of the type, or `-1`.
 */
export function findLastToken(ctx: ParserContext, startTi: number, endTi: number, tokenType: number): number {
    const { types } = ctx;
    for (let ti = endTi - 1; ti >= startTi; ti -= 1) {
        if (types[ti] === tokenType) {
            return ti;
        }
    }
    return -1;
}

/**
 * Computes the offset where domain records begin in ctx.data.
 *
 * @param ctx Parser context.
 *
 * @returns Domain records offset.
 */
export function domainRecordsOffset(ctx: ParserContext): number {
    return DATA_HEADER_SIZE + ctx.maxMods * MAX_MODIFIER_RECORD_STRIDE;
}

/**
 * Computes the absolute domain-records offset for a header at `dataOffset`.
 *
 * Shared by the cosmetic AST builders so the header size and the maximum
 * modifier stride cannot drift between files.
 *
 * @param dataOffset Offset within `ctx.data` where the CR header starts.
 * @param maxMods Number of modifier records that the buffer can hold.
 *
 * @returns Absolute offset of the first domain record.
 */
export function domainRecordsOffsetFor(dataOffset: number, maxMods: number): number {
    return dataOffset + DATA_HEADER_SIZE + maxMods * MAX_MODIFIER_RECORD_STRIDE;
}

/**
 * Computes the offset where scriptlet body data begins in ctx.data.
 * This is right after the domain records region.
 *
 * @param ctx Parser context.
 *
 * @returns Scriptlet body data offset.
 */
export function scriptletBodyDataOffset(ctx: ParserContext): number {
    return domainRecordsOffset(ctx) + ctx.maxDomains * DOMAIN_RECORD_STRIDE;
}

/**
 * Computes the offset where the cosmetic body's selector-list region
 * begins in `ctx.data`. This is the data offset passed to
 * {@link SelectorListParser.parse} when invoked from a cosmetic body
 * parser (e.g. ADG/uBO HTML filtering).
 *
 * Only the record of an HTML filtering rule uses the region. The builder of CSS
 * injection rules writes the selectors and declarations there, so that it does
 * not change the record of its rule.
 *
 * The region occupies the last {@link SL_MIN_DATA_SLOTS} slots of the buffer,
 * regardless of whether the rule carries an AdGuard `[$…]` modifier list.
 * The buffer therefore reserves the cosmetic rule header and earlier regions
 * before this tail region.
 *
 * @param ctx Parser context.
 *
 * @returns Selector list data offset within `ctx.data`.
 */
export function selectorListDataOffset(ctx: ParserContext): number {
    return crSlDataOffset(ctx.data);
}

/**
 * Returns `true` when the source substring `[start, end)` equals `target`,
 * without allocating a slice.
 *
 * @param source Source string.
 * @param start Start index (inclusive).
 * @param end End index (exclusive).
 * @param target String to compare against.
 *
 * @returns Whether the region exactly equals `target`.
 */
export function regionEquals(source: string, start: number, end: number, target: string): boolean {
    const len = end - start;

    if (len !== target.length) {
        return false;
    }

    for (let i = 0; i < len; i += 1) {
        if (source.charCodeAt(start + i) !== target.charCodeAt(i)) {
            return false;
        }
    }

    return true;
}

/**
 * Returns `true` when the source substring `[start, end)` equals `target`
 * under ASCII case-insensitive comparison, without allocating a slice.
 *
 * **Important**: `target` MUST be all-lowercase for correct results, because
 * the comparison folds only the source character to lowercase via `| 0x20`.
 *
 * @param source Source string.
 * @param start Start index (inclusive).
 * @param end End index (exclusive).
 * @param target Lowercase string to compare against.
 *
 * @returns Whether the region equals `target` (case-insensitive, ASCII only).
 */
export function regionEqualsCI(source: string, start: number, end: number, target: string): boolean {
    const len = end - start;

    if (len !== target.length) {
        return false;
    }

    for (let i = 0; i < len; i += 1) {
        // eslint-disable-next-line no-bitwise
        if ((source.charCodeAt(start + i) | 0x20) !== target.charCodeAt(i)) {
            return false;
        }
    }

    return true;
}
