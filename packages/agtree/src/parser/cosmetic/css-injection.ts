/* eslint-disable no-bitwise, no-param-reassign */

/**
 * @file AdGuard CSS injection body structural parser.
 *
 * Parses CSS injection rule bodies of the forms:
 *   `selector { declarations }` and `@media prelude { selector { declarations } }`.
 *
 * Writes structural offsets to ctx.data without heap allocations. The only
 * exception is a regular expression in a raw Extended CSS argument, see
 * {@link findRawArgumentEnd}.
 */

import {
    cssCommentLength,
    cssStringLength,
    isCssStringUnterminated,
    skipCssText,
} from '../../css/tokenizer/css-token-mapping';
import { isCssIdentRun } from '../../css/tokenizer/css-token-utils';
import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import { TokenType } from '../../tokenizer/token-types';
import type { ParserContext } from '../context';
import {
    lastNonWs,
    regionEquals,
    regionEqualsCI,
    skipUntil,
    skipWs,
    tokenStart,
} from '../context';
import { findRawArgumentEnd, NOT_RAW_ARGUMENT, UNCLOSED_RAW_ARGUMENT } from '../css/extended-css-argument';
import type { StructuralParser } from '../types';

import {
    CSS_INJ_CLOSE_BRACE_TI,
    CSS_INJ_DL_END_TI,
    CSS_INJ_DL_SOURCE_END,
    CSS_INJ_DL_SOURCE_START,
    CSS_INJ_DL_START_TI,
    CSS_INJ_FLAG_HAS_MEDIA,
    CSS_INJ_FLAG_REMOVE,
    CSS_INJ_FLAGS,
    CSS_INJ_MEDIA_CLOSE_BRACE_TI,
    CSS_INJ_MEDIA_OPEN_BRACE_TI,
    CSS_INJ_MEDIA_QUERY_END,
    CSS_INJ_MEDIA_QUERY_START,
    CSS_INJ_MIN_DATA_SLOTS,
    CSS_INJ_OPEN_BRACE_TI,
    CSS_INJ_SL_END_TI,
    CSS_INJ_SL_SOURCE_END,
    CSS_INJ_SL_SOURCE_START,
    CSS_INJ_SL_START_TI,
} from './constants';

const MEDIA_KEYWORD = 'media';
const EMPTY_DECLARATION_LIST_ERROR = 'CSS injection declaration list is empty';

/**
 * Scan forward for an OpenBrace token at a target brace depth, skipping CSS
 * comments, and CSS strings via {@link cssStringLength} (handles bad-string,
 * unterminated strings, and `Escaped` tokens correctly).
 *
 * An unterminated string is tolerated only inside parentheses, where a
 * real-world `:contains(blockId: 'R-A)` typo lives: there the opening quote
 * is treated as a delimiter so the declaration block's brace is still found.
 * Outside parentheses the whole unterminated string is skipped, so a stray
 * quote cannot make an ABP snippet (e.g. `log 'a{b`) look like CSS injection.
 *
 * @param ctx Parser context.
 * @param startTi Start token index.
 * @param endTi Exclusive end.
 * @param targetDepth The brace depth level at which to match (0 = first brace).
 *
 * @returns Token index of matching OpenBrace, or -1.
 */
function findOpenBrace(
    ctx: ParserContext,
    startTi: number,
    endTi: number,
    targetDepth: number,
): number {
    const { types } = ctx;
    let depth = 0;
    // Parenthesis depth: braces inside pseudo-class arguments (e.g.
    // `:contains(/[\w\W]{30,}/)`) must not be treated as the declaration
    // block, so only braces at parenthesis depth 0 are considered.
    let parenDepth = 0;
    // Do not scan to the end again after an unclosed raw argument: this keeps
    // the scan linear.
    let hasUnclosedRawArgument = false;
    let ti = startTi;
    while (ti < endTi) {
        // Skip CSS strings (Quote/Apostrophe delimited) — reuse the shared
        // utility so we correctly handle Escaped tokens, bad-string (LineBreak),
        // and unterminated strings.
        const strLen = cssStringLength(types, ti, endTi);
        if (strLen > 0) {
            // See the JSDoc above for why the unterminated-string tolerance is
            // limited to parenthesis arguments.
            if (parenDepth > 0 && isCssStringUnterminated(types, ti, strLen)) {
                ti += 1;
                continue;
            }
            ti += strLen;
            continue;
        }
        const tt = types[ti];
        if (tt === TokenType.OpenParen) {
            const rawArgumentEndTi: number = hasUnclosedRawArgument
                ? NOT_RAW_ARGUMENT
                : findRawArgumentEnd(ctx, ti, endTi);
            if (rawArgumentEndTi >= 0) {
                ti = rawArgumentEndTi + 1;
                continue;
            }
            hasUnclosedRawArgument ||= rawArgumentEndTi === UNCLOSED_RAW_ARGUMENT;
            parenDepth += 1;
        } else if (tt === TokenType.CloseParen) {
            if (parenDepth > 0) {
                parenDepth -= 1;
            }
        } else if (parenDepth === 0) {
            const commentLength = tt === TokenType.Slash ? cssCommentLength(types, ti, endTi) : 0;
            if (commentLength > 0) {
                ti += commentLength;
                continue;
            }
            if (tt === TokenType.OpenBrace) {
                if (depth === targetDepth) {
                    return ti;
                }
                depth += 1;
            } else if (tt === TokenType.CloseBrace) {
                depth -= 1;
            }
        }
        ti += 1;
    }
    return -1;
}

/**
 * Scan forward for a CloseBrace token at a target brace depth, skipping CSS
 * comments, and CSS strings via {@link cssStringLength}.
 *
 * Like {@link findOpenBrace}, an unterminated string is tolerated only inside
 * parentheses: in `@media` mode the outer close-brace scan crosses the
 * selector, and an unterminated `:contains(blockId: 'R-A)` quote must not hide
 * the wrapper's closing brace. Outside parentheses the unterminated string is
 * skipped as a whole, so a `}` inside it (e.g. `content: '}'`) cannot close
 * the declaration block.
 *
 * @param ctx Parser context.
 * @param startTi Start token index (should be after the corresponding OpenBrace).
 * @param endTi Exclusive end.
 * @param targetDepth The brace depth at which to stop (e.g. 0 for outermost close).
 *
 * @returns Token index of matching CloseBrace, or -1.
 */
function findCloseBrace(
    ctx: ParserContext,
    startTi: number,
    endTi: number,
    targetDepth: number,
): number {
    const { types } = ctx;
    let depth = targetDepth + 1; // we are inside the brace we want to close
    // Parenthesis depth: braces inside pseudo-class arguments must be ignored.
    let parenDepth = 0;
    // Do not scan to the end again after an unclosed raw argument: this keeps
    // the scan linear.
    let hasUnclosedRawArgument = false;
    let ti = startTi;
    while (ti < endTi) {
        // Skip CSS strings — see the JSDoc above for the parenthesis-limited
        // unterminated-string tolerance.
        const strLen = cssStringLength(types, ti, endTi);
        if (strLen > 0) {
            if (parenDepth > 0 && isCssStringUnterminated(types, ti, strLen)) {
                ti += 1;
                continue;
            }
            ti += strLen;
            continue;
        }
        const tt = types[ti];
        if (tt === TokenType.OpenParen) {
            const rawArgumentEndTi: number = hasUnclosedRawArgument
                ? NOT_RAW_ARGUMENT
                : findRawArgumentEnd(ctx, ti, endTi);
            if (rawArgumentEndTi >= 0) {
                ti = rawArgumentEndTi + 1;
                continue;
            }
            hasUnclosedRawArgument ||= rawArgumentEndTi === UNCLOSED_RAW_ARGUMENT;
            parenDepth += 1;
        } else if (tt === TokenType.CloseParen) {
            if (parenDepth > 0) {
                parenDepth -= 1;
            }
        } else if (parenDepth === 0) {
            const commentLength = tt === TokenType.Slash ? cssCommentLength(types, ti, endTi) : 0;
            if (commentLength > 0) {
                ti += commentLength;
                continue;
            }
            if (tt === TokenType.OpenBrace) {
                depth += 1;
            } else if (tt === TokenType.CloseBrace) {
                depth -= 1;
                if (depth === targetDepth) {
                    return ti;
                }
            }
        }
        ti += 1;
    }
    return -1;
}

/**
 * Reject any non-whitespace tokens between a closing brace and the end of the
 * scanned range.
 *
 * The CSS injection parser stores source offsets, not the trailing tokens, so
 * silently dropping content such as `#$#.a { color: red } garbage` would
 * break round-trip fidelity.
 *
 * @param ctx Parser context.
 * @param closeBraceTi Token index of the closing brace.
 * @param endTi Exclusive end of the range to check.
 *
 * @throws Error if the range contains anything but whitespace.
 */
function assertNoTrailingContent(ctx: ParserContext, closeBraceTi: number, endTi: number): void {
    const trailingStartTi = skipWs(ctx, closeBraceTi + 1, endTi);
    if (trailingStartTi >= endTi) {
        return;
    }

    const trailingEndTi = lastNonWs(ctx, trailingStartTi, endTi);
    throw new AdblockSyntaxError(
        'Unexpected content after the declaration block',
        tokenStart(ctx, trailingStartTi),
        ctx.ends[trailingEndTi],
    );
}

/**
 * Skips white space and CSS comments.
 *
 * @param types Token types.
 * @param ti Token index.
 * @param endTi Exclusive end of the range.
 *
 * @returns Index of the first other token, or `endTi`.
 */
function skipWsAndComments(types: Uint8Array, ti: number, endTi: number): number {
    while (ti < endTi) {
        const length = types[ti] === TokenType.Whitespace ? 1 : cssCommentLength(types, ti, endTi);
        if (length === 0) {
            return ti;
        }
        ti += length;
    }
    return endTi;
}

/**
 * Checks whether a token is the given word, and not a part of a longer name,
 * e.g. of `true-ish`.
 *
 * @param ctx Parser context.
 * @param ti Token index.
 * @param endTi Exclusive end of the range.
 * @param word Word to compare with.
 *
 * @returns Whether the token is the word.
 */
function isWord(ctx: ParserContext, ti: number, endTi: number, word: string): boolean {
    return ti < endTi
        && ctx.types[ti] === TokenType.Letter
        && regionEquals(ctx.source, tokenStart(ctx, ti), ctx.ends[ti], word)
        && (ti + 1 >= endTi || !isCssIdentRun(ctx.types[ti + 1]));
}

/**
 * Checks whether a removal declaration ends at a token. An `!important` can
 * stand before the end.
 *
 * @param ctx Parser context.
 * @param ti Token index after the value.
 * @param endTi Exclusive end of the declaration list.
 *
 * @returns Whether the declaration has no other text.
 */
function isRemovalEnd(ctx: ParserContext, ti: number, endTi: number): boolean {
    const { types, source, ends } = ctx;

    let next = skipWsAndComments(types, ti, endTi);
    if (next < endTi && types[next] === TokenType.ExclamationMark) {
        next = skipWsAndComments(types, next + 1, endTi);
        if (next >= endTi || !regionEqualsCI(source, tokenStart(ctx, next), ends[next], 'important')) {
            return false;
        }
        next = skipWsAndComments(types, next + 1, endTi);
    }

    return next >= endTi || types[next] === TokenType.Semicolon;
}

/**
 * Checks whether a declaration list has the removal declaration `remove: true`.
 *
 * Only a whole declaration counts, so `content: 'remove: true'` and
 * `(remove: true)` do not remove the element. The declaration can have an
 * `!important`. A longer value, e.g. `true-ish`, is an ordinary declaration.
 *
 * @param ctx Parser context.
 * @param dlStartTi Declaration list start token index.
 * @param dlEndTi Declaration list end token index (exclusive).
 *
 * @returns `true` if `remove: true` was found.
 *
 * @throws Error if `remove:` is followed by a value other than `true`.
 */
function detectRemoveTrue(
    ctx: ParserContext,
    dlStartTi: number,
    dlEndTi: number,
): boolean {
    const { types, ends, source } = ctx;

    let depth = 0;
    let isDeclarationStart = true;

    for (let ti = dlStartTi; ti < dlEndTi; ti += 1) {
        // Text in a string or in a comment is not a property, e.g.
        // `content: 'remove: true'`.
        const textEndTi = skipCssText(types, ti, dlEndTi);
        if (textEndTi > ti) {
            isDeclarationStart &&= cssCommentLength(types, ti, dlEndTi) > 0;
            ti = textEndTi - 1;
            continue;
        }

        const type = types[ti];
        if (type === TokenType.Whitespace) {
            continue;
        }

        if (isDeclarationStart && isWord(ctx, ti, dlEndTi, 'remove')) {
            const colonTi = skipWsAndComments(types, ti + 1, dlEndTi);

            if (colonTi < dlEndTi && types[colonTi] === TokenType.Colon) {
                const valueTi = skipWsAndComments(types, colonTi + 1, dlEndTi);
                if (isWord(ctx, valueTi, dlEndTi, 'true') && isRemovalEnd(ctx, valueTi + 1, dlEndTi)) {
                    return true;
                }

                if (valueTi < dlEndTi && types[valueTi] !== TokenType.Letter) {
                    throw new AdblockSyntaxError(
                        "Invalid 'remove' property value: the 'remove' property only accepts the value 'true'",
                        tokenStart(ctx, valueTi),
                        ends[valueTi],
                    );
                }

                if (valueTi < dlEndTi && !(valueTi + 1 < dlEndTi && isCssIdentRun(types[valueTi + 1]))) {
                    const valueStart = tokenStart(ctx, valueTi);
                    const nextTi = skipUntil(ctx, valueTi, dlEndTi, TokenType.Semicolon);
                    const valueEnd = ends[lastNonWs(ctx, valueTi, nextTi)];
                    throw new AdblockSyntaxError(
                        `Invalid 'remove' property value '${source.slice(valueStart, valueEnd)}': `
                        + "the 'remove' property only accepts the value 'true'",
                        valueStart,
                        valueEnd,
                    );
                }
            }
        }

        if (type === TokenType.OpenParen || type === TokenType.OpenSquare || type === TokenType.OpenBrace) {
            depth += 1;
        } else if (type === TokenType.CloseParen || type === TokenType.CloseSquare || type === TokenType.CloseBrace) {
            depth = Math.max(0, depth - 1);
        }
        isDeclarationStart = type === TokenType.Semicolon && depth === 0;
    }

    return false;
}

/**
 * Check if the token at `ti` starts an `@media` keyword.
 * Expects AtSign followed by Letter tokens spelling "media" (case-insensitive).
 *
 * @param ctx Parser context.
 * @param ti Token index of potential AtSign.
 * @param endTi Token limit.
 *
 * @returns Number of tokens consumed (AtSign + ident), or 0 if not @media.
 */
function matchAtMedia(ctx: ParserContext, ti: number, endTi: number): number {
    const { types, ends, source } = ctx;

    if (ti >= endTi || types[ti] !== TokenType.AtSign) {
        return 0;
    }

    // After @ we expect a letter token. The tokenizer may produce one Letter
    // token for the whole word "media" since consecutive letters are grouped.
    const identTi = ti + 1;
    if (identTi >= endTi || types[identTi] !== TokenType.Letter) {
        return 0;
    }

    const identStart = ends[ti]; // ident starts where @ ends
    const identEnd = ends[identTi];

    if (!regionEqualsCI(source, identStart, identEnd, MEDIA_KEYWORD)) {
        return 0;
    }

    return 2; // consumed AtSign + Letter
}

/**
 * Rejects an at-rule where a selector must stand. Only `@media` is supported.
 *
 * @param ctx Parser context.
 * @param ti Token index where the selector starts.
 * @param endTi Exclusive end of the range.
 *
 * @throws {AdblockSyntaxError} If the text at `ti` is an at-rule.
 */
function rejectAtRule(ctx: ParserContext, ti: number, endTi: number): void {
    if (ti >= endTi || ctx.types[ti] !== TokenType.AtSign) {
        return;
    }

    let nameEndTi = ti + 1;
    while (nameEndTi < endTi && isCssIdentRun(ctx.types[nameEndTi])) {
        nameEndTi += 1;
    }

    const start = tokenStart(ctx, ti);
    const end = ctx.ends[nameEndTi - 1];
    throw new AdblockSyntaxError(
        matchAtMedia(ctx, ti, endTi) > 0
            ? "A nested '@media' is not supported"
            : `Unsupported at-rule '${ctx.source.slice(start, end)}', only '@media' is supported`,
        start,
        end,
    );
}

/**
 * Checks whether a text starts as an ABP snippet call: a snippet name and then
 * white space, a `;` or the end.
 *
 * @param ctx Parser context.
 * @param startTi First token of the body.
 * @param endTi Exclusive end of the body.
 *
 * @returns Whether the text can be a snippet call.
 */
function startsWithSnippetName(ctx: ParserContext, startTi: number, endTi: number): boolean {
    const { types } = ctx;
    let ti = startTi;

    // Letter, Hyphen, Digit and Underscore
    while (ti < endTi && types[ti] <= TokenType.Underscore) {
        ti += 1;
    }

    return ti > startTi && (ti >= endTi || types[ti] === TokenType.Whitespace || types[ti] === TokenType.Semicolon);
}

/**
 * Checks whether the body of a `#$#` rule is a CSS injection, and not an ABP
 * snippet call.
 *
 * A CSS injection ends with the block of its rule. A body that starts with an
 * at-rule is also handled as CSS, and so is a body that opens a block without
 * closing it, if it does not start as a snippet call. The CSS parser reports
 * the error of these. The arguments of a snippet can contain any brace, e.g.
 * `hide-if-contains /[/{]/ .ad`.
 *
 * @param ctx Parser context.
 * @param startTi First token of the body.
 * @param endTi Exclusive end of the body.
 *
 * @returns Whether the CSS injection parser owns the body.
 */
export function isCssInjectionBody(ctx: ParserContext, startTi: number, endTi: number): boolean {
    const { types } = ctx;

    if (startTi < endTi && types[startTi] === TokenType.AtSign) {
        return true;
    }

    const lastTi = lastNonWs(ctx, startTi, endTi);
    if (lastTi > startTi && types[lastTi] === TokenType.CloseBrace) {
        return findOpenBrace(ctx, startTi, endTi, 0) !== -1;
    }

    if (startsWithSnippetName(ctx, startTi, endTi)) {
        return false;
    }

    // Look for a block without a closing brace
    let depth = 0;
    for (let ti = startTi; ti < endTi; ti += 1) {
        const type = types[ti];
        if (type === TokenType.OpenBrace) {
            depth += 1;
        } else if (type === TokenType.CloseBrace) {
            depth = Math.max(0, depth - 1);
        } else if (type === TokenType.Quote || type === TokenType.Apostrophe) {
            ti += cssStringLength(types, ti, endTi) - 1;
        } else if (type === TokenType.Slash) {
            ti += Math.max(cssCommentLength(types, ti, endTi) - 1, 0);
        }
    }

    return depth > 0;
}

/**
 * Structural parser for AdGuard CSS injection rule bodies.
 *
 * Handles:
 * - `selector { declarations }` — plain CSS rule
 * - `@media prelude { selector { declarations } }` — @media wrapped.
 *
 * Writes 15-slot CSS injection header to ctx.data at dataOffset.
 * It allocates only for a regular expression in a raw Extended CSS argument.
 *
 * Returns `true` when the body was successfully parsed as CSS injection.
 * The parser of `##` rules passes `false` as `required`: if the body has no
 * block, the result is `false` without any output, and the rule is an element
 * hiding rule. The bodies of `#$#` rules are checked with
 * {@link isCssInjectionBody} first, so they always need a block.
 */
export class AdgCssInjectionParser implements StructuralParser {
    /**
     * Minimum ctx.data slots required.
     */
    public static readonly MIN_DATA_SLOTS = CSS_INJ_MIN_DATA_SLOTS;

    /**
     * Parse a CSS injection body.
     *
     * @param ctx Parser context with token data loaded.
     * @param startTi Inclusive start token index. Defaults to 0.
     * @param endTi Exclusive end token index. Defaults to ctx.tokenCount.
     * @param dataOffset Offset in ctx.data to write output. Defaults to 0.
     * @param required When `true` (default), throws if the body has no
     *   opening brace. When `false`, returns `false` instead, so that
     *   `##selector` can be read as an element hiding rule.
     *
     * @returns `true` if the body was parsed as CSS injection, `false` if
     *   `required` is `false` and no top-level brace was found.
     */
    public static parse(
        ctx: ParserContext,
        startTi = 0,
        endTi = ctx.tokenCount,
        dataOffset = 0,
        required = true,
    ): boolean {
        const { types, ends, data } = ctx;
        const bodyStart = startTi > 0 ? ends[startTi - 1] : ctx.sourceStart;
        const bodyEnd = endTi > 0 && endTi <= ctx.tokenCount ? ends[endTi - 1] : bodyStart;

        // Skip leading whitespace
        const ti = skipWs(ctx, startTi, endTi);
        if (ti >= endTi) {
            throw new AdblockSyntaxError('CSS injection body is empty', bodyStart, bodyEnd);
        }

        // Detect @media prefix
        const atMediaLen = matchAtMedia(ctx, ti, endTi);
        let ruleStartTi: number; // token index where the CSS rule begins
        let outerCloseBraceTi = -1; // @media closing brace

        if (atMediaLen > 0) {
            // --- @media mode ---
            // @media always means CSS injection — even with required=false we
            // commit here.

            // Initialize header now (we're committed to CSS injection)
            data[dataOffset + CSS_INJ_FLAGS] = CSS_INJ_FLAG_HAS_MEDIA;
            data[dataOffset + CSS_INJ_MEDIA_QUERY_START] = -1;
            data[dataOffset + CSS_INJ_MEDIA_QUERY_END] = -1;
            data[dataOffset + CSS_INJ_MEDIA_OPEN_BRACE_TI] = -1;
            data[dataOffset + CSS_INJ_MEDIA_CLOSE_BRACE_TI] = -1;

            const afterKeyword = ti + atMediaLen; // past @media
            const mqStartTi = skipWs(ctx, afterKeyword, endTi);

            // Find outer open brace: @media prelude { ... }
            const outerOpenBraceTi = findOpenBrace(ctx, mqStartTi, endTi, 0);
            if (outerOpenBraceTi < 0) {
                throw new AdblockSyntaxError(
                    'Missing opening brace after @media prelude',
                    tokenStart(ctx, mqStartTi),
                    bodyEnd,
                );
            }

            data[dataOffset + CSS_INJ_MEDIA_OPEN_BRACE_TI] = outerOpenBraceTi;

            // Media query list = tokens between @media keyword and outer {
            const mqEndTi = lastNonWs(ctx, mqStartTi, outerOpenBraceTi);
            if (mqEndTi < 0) {
                throw new AdblockSyntaxError(
                    'Media query list is empty',
                    tokenStart(ctx, mqStartTi),
                    ends[outerOpenBraceTi],
                );
            }

            // Write media query source boundaries (trimmed)
            data[dataOffset + CSS_INJ_MEDIA_QUERY_START] = tokenStart(ctx, mqStartTi);
            data[dataOffset + CSS_INJ_MEDIA_QUERY_END] = ends[mqEndTi];

            // Find outer close brace
            outerCloseBraceTi = findCloseBrace(ctx, outerOpenBraceTi + 1, endTi, 0);
            if (outerCloseBraceTi < 0) {
                throw new AdblockSyntaxError(
                    'Missing closing brace for @media block',
                    ends[outerOpenBraceTi],
                    bodyEnd,
                );
            }

            data[dataOffset + CSS_INJ_MEDIA_CLOSE_BRACE_TI] = outerCloseBraceTi;

            // The inner CSS rule is between outer { and outer }
            ruleStartTi = skipWs(ctx, outerOpenBraceTi + 1, endTi);
        } else {
            ruleStartTi = ti;
        }

        // --- Parse CSS rule: selector { declarations } ---

        rejectAtRule(ctx, ruleStartTi, endTi);

        // Find the rule's open brace
        const innerOpenBraceTi = findOpenBrace(ctx, ruleStartTi, endTi, 0);
        if (innerOpenBraceTi < 0) {
            // No brace found. If not required (and no @media), return false
            // so the caller can read the body as an element hiding rule.
            if (!required && atMediaLen === 0) {
                return false;
            }
            throw new AdblockSyntaxError(
                'Missing opening brace in CSS injection body',
                tokenStart(ctx, ruleStartTi),
                bodyEnd,
            );
        }

        // We found a brace — if we haven't initialized the header yet
        // (non-@media path), do it now.
        if (atMediaLen === 0) {
            data[dataOffset + CSS_INJ_FLAGS] = 0;
            data[dataOffset + CSS_INJ_MEDIA_QUERY_START] = -1;
            data[dataOffset + CSS_INJ_MEDIA_QUERY_END] = -1;
            data[dataOffset + CSS_INJ_MEDIA_OPEN_BRACE_TI] = -1;
            data[dataOffset + CSS_INJ_MEDIA_CLOSE_BRACE_TI] = -1;
        }

        data[dataOffset + CSS_INJ_OPEN_BRACE_TI] = innerOpenBraceTi;

        // Selector list = tokens before inner open brace (trimmed)
        const slEndTi = lastNonWs(ctx, ruleStartTi, innerOpenBraceTi);
        if (slEndTi < 0) {
            throw new AdblockSyntaxError(
                'CSS injection selector list is empty',
                tokenStart(ctx, ruleStartTi),
                ends[innerOpenBraceTi],
            );
        }

        const slStartTi = skipWs(ctx, ruleStartTi, endTi);
        data[dataOffset + CSS_INJ_SL_SOURCE_START] = tokenStart(ctx, slStartTi);
        data[dataOffset + CSS_INJ_SL_SOURCE_END] = ends[slEndTi];
        data[dataOffset + CSS_INJ_SL_START_TI] = slStartTi;
        data[dataOffset + CSS_INJ_SL_END_TI] = slEndTi + 1;

        // Find the rule's close brace
        // When inside @media, search only up to outer close brace
        const closeBraceEndTi = outerCloseBraceTi >= 0 ? outerCloseBraceTi : endTi;
        const innerCloseBraceTi = findCloseBrace(ctx, innerOpenBraceTi + 1, closeBraceEndTi, 0);
        if (innerCloseBraceTi < 0) {
            throw new AdblockSyntaxError(
                'Missing closing brace in CSS injection body',
                ends[innerOpenBraceTi],
                outerCloseBraceTi >= 0 ? ends[outerCloseBraceTi] : bodyEnd,
            );
        }

        data[dataOffset + CSS_INJ_CLOSE_BRACE_TI] = innerCloseBraceTi;

        // Declaration list = tokens between inner { and inner } (trimmed).
        // A trailing colon (e.g. `display: none !important:`) stays part of
        // the declaration list on purpose: it is visible to consumers (AGLint)
        // and matches AGTree v4 behavior.
        const dlCandidateStartTi = skipWs(ctx, innerOpenBraceTi + 1, endTi);
        const dlEndTi = lastNonWs(ctx, dlCandidateStartTi, innerCloseBraceTi);

        // A block with only `;` and comments has no declaration either
        let firstTextTi = skipWsAndComments(types, dlCandidateStartTi, innerCloseBraceTi);
        while (firstTextTi < innerCloseBraceTi && types[firstTextTi] === TokenType.Semicolon) {
            firstTextTi = skipWsAndComments(types, firstTextTi + 1, innerCloseBraceTi);
        }

        if (firstTextTi >= innerCloseBraceTi) {
            throw new AdblockSyntaxError(
                EMPTY_DECLARATION_LIST_ERROR,
                ends[innerOpenBraceTi],
                ends[innerCloseBraceTi],
            );
        }

        const dlStartTi = dlCandidateStartTi;
        data[dataOffset + CSS_INJ_DL_SOURCE_START] = tokenStart(ctx, dlStartTi);
        data[dataOffset + CSS_INJ_DL_SOURCE_END] = ends[dlEndTi];
        data[dataOffset + CSS_INJ_DL_START_TI] = dlStartTi;
        data[dataOffset + CSS_INJ_DL_END_TI] = dlEndTi + 1;

        // Detect remove: true
        if (detectRemoveTrue(ctx, dlStartTi, dlEndTi + 1)) {
            data[dataOffset + CSS_INJ_FLAGS] |= CSS_INJ_FLAG_REMOVE;
        }

        // Tokens after the rule's closing brace are not part of the rule and
        // would be silently dropped on generation — reject them instead.
        // Inside @media the wrapped rule must be the only content of the block.
        if (outerCloseBraceTi >= 0) {
            assertNoTrailingContent(ctx, innerCloseBraceTi, outerCloseBraceTi);
        }
        assertNoTrailingContent(ctx, outerCloseBraceTi >= 0 ? outerCloseBraceTi : innerCloseBraceTi, endTi);

        return true;
    }
}
