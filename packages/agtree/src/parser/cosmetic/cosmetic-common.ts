/* eslint-disable no-bitwise, no-param-reassign */

/**
 * @file Shared cosmetic rule parser logic.
 *
 * Extracts common header-writing logic used by element-hiding, scriptlet,
 * and JS injection parsers. Zero heap allocations.
 */

import { AdblockSyntaxError } from '../../errors/adblock-syntax-error';
import { TokenType } from '../../tokenizer/token-types';
import { RuleClassifier } from '../classifier';
import type { ParserContext } from '../context';
import { CTX_STATUS_OVERFLOW, skipWs, tokenStart } from '../context';
import { DomainListParser } from '../misc/domain-list';
import { ModifierListParser } from '../misc/modifier-list';
import { findAdgModifierListEnd, hasAdgModifierList } from '../misc/modifier-list-end';

import {
    CR_BODY_END,
    CR_BODY_START,
    CR_BODY_START_TI,
    CR_FLAG_EXCEPTION,
    CR_FLAG_HAS_ADG_MODS,
    CR_FLAGS_OFFSET,
    CR_MODIFIER_RECORDS_OFFSET,
    CR_SEP_LEN_MASK,
    CR_SEP_LEN_SHIFT,
    CR_SEP_SOURCE_START,
} from './constants';

/**
 * Character code of `@`, used to detect the exception marker inside a cosmetic
 * rule separator (e.g. `#@#`, `#@$#`).
 */
const AT_SIGN = 0x40;

/**
 * Preparse the common cosmetic rule header fields and write them to ctx.data.
 *
 * Handles:
 * 1. Unpacking separator kind/index from the classifier result.
 * 2. Detecting and parsing `[$…]` AdGuard modifier list prefix.
 * 3. Parsing the comma-separated domain list.
 * 4. Computing bodyStart (skip separator tokens + whitespace).
 * 5. Validating body is non-empty.
 * 6. Writing the header fields (flags, sepSourceStart, domainCount, bodyStart, bodyEnd, modCount, bodyStartTi).
 *
 * @param ctx Parser context.
 * @param classified Packed classifier result (separator kind + index).
 * @param ruleTypeName Human-readable rule type name for error messages.
 * @param startTi Inclusive token index where the rule starts. Defaults to 0.
 * @param endTi Exclusive token index where the rule ends. Defaults to `ctx.tokenCount`.
 *
 * @throws {Error} If body is empty or structure is invalid.
 */
export function parseCommonCosmeticHeader(
    ctx: ParserContext,
    classified: number,
    ruleTypeName: string,
    startTi = 0,
    endTi = ctx.tokenCount,
): void {
    const { types, source } = ctx;

    // Unpack separator token index and token count
    const sepTokenIndex = RuleClassifier.cosmeticSepIndex(classified);
    const sepTokens = RuleClassifier.cosmeticSepTokenCount(classified);

    // Compute separator source position and length
    const sepSourceStart = tokenStart(ctx, sepTokenIndex);
    const sepSourceEnd = ctx.ends[sepTokenIndex + sepTokens - 1];
    const sepLen = sepSourceEnd - sepSourceStart;

    // Detect AdGuard modifier list prefix: [$...]. Leading whitespace is
    // insignificant, so skip it before looking for the bracket.
    const headerStartTi = skipWs(ctx, startTi, endTi);
    let domainStartTi = headerStartTi;
    let hasAdgMods = false;

    // The first check saves a call for the most rules
    if (types[headerStartTi] === TokenType.OpenSquare && hasAdgModifierList(ctx, headerStartTi, endTi)) {
        const closeBracketTi = findAdgModifierListEnd(ctx, headerStartTi + 2, endTi);

        if (closeBracketTi < 0 || closeBracketTi >= sepTokenIndex) {
            throw new AdblockSyntaxError(
                'Unclosed AdGuard modifier list: missing ]',
                tokenStart(ctx, headerStartTi),
                sepSourceEnd,
            );
        }

        // Preparse modifier list (up to closeBracketTi, exclusive)
        if (closeBracketTi === headerStartTi + 2) {
            throw new AdblockSyntaxError(
                'AdGuard modifier list [$...] is empty',
                tokenStart(ctx, headerStartTi),
                ctx.ends[closeBracketTi],
            );
        }

        ModifierListParser.parse(ctx, headerStartTi + 2, CR_MODIFIER_RECORDS_OFFSET, 0, closeBracketTi);
        if (ctx.status === CTX_STATUS_OVERFLOW) {
            throw new AdblockSyntaxError(
                'Too many modifiers in AdGuard modifier list',
                tokenStart(ctx, headerStartTi + 1),
                ctx.ends[closeBracketTi],
            );
        }

        hasAdgMods = true;
        domainStartTi = skipWs(ctx, closeBracketTi + 1, endTi);
    }

    const domainEndTi = sepTokenIndex;

    // Parse domain list (comma-separated)
    DomainListParser.parse(
        ctx,
        domainStartTi,
        domainEndTi,
        TokenType.Comma,
    );

    // Body starts after separator (skip all separator tokens)
    const bodyCandidateTi = sepTokenIndex + sepTokens;
    const bodyStartTi = skipWs(ctx, bodyCandidateTi, endTi);

    // Validate body is non-empty
    if (bodyStartTi >= endTi) {
        throw new AdblockSyntaxError(
            `${ruleTypeName} has empty body`,
            sepSourceStart,
            endTi > 0 ? ctx.ends[endTi - 1] : sepSourceEnd,
        );
    }

    const bodyStart = tokenStart(ctx, bodyStartTi);

    // Find trimmed body end by tracking last non-whitespace token
    let trimmedEnd = bodyStart;
    for (let ti = bodyStartTi; ti < endTi; ti += 1) {
        if (types[ti] !== TokenType.Whitespace) {
            trimmedEnd = tokenStart(ctx, ti + 1);
        }
    }

    if (trimmedEnd <= bodyStart) {
        throw new AdblockSyntaxError(
            `${ruleTypeName} has empty body`,
            sepSourceStart,
            endTi > 0 ? ctx.ends[endTi - 1] : sepSourceEnd,
        );
    }

    // Pack flags — determine exception from the separator containing '@'.
    // Scan only the separator's own characters ([sepSourceStart, sepSourceEnd)).
    // Using `source.indexOf('@', sepSourceStart)` would scan to the end of the
    // entire filter list when no '@' is present, making conversion of N
    // exception-free cosmetic rules Θ(N²).
    let flags = 0;
    for (let i = sepSourceStart; i < sepSourceEnd; i += 1) {
        if (source.charCodeAt(i) === AT_SIGN) {
            flags |= CR_FLAG_EXCEPTION;
            break;
        }
    }
    flags |= (sepLen & CR_SEP_LEN_MASK) << CR_SEP_LEN_SHIFT;
    if (hasAdgMods) {
        flags |= CR_FLAG_HAS_ADG_MODS;
    }

    // Write header
    ctx.data[CR_FLAGS_OFFSET] = flags;
    ctx.data[CR_SEP_SOURCE_START] = sepSourceStart;
    // ctx.data[CR_DOMAIN_COUNT]: already written by DomainListParser.parse()
    ctx.data[CR_BODY_START] = bodyStart;
    // ctx.data[CR_MODIFIER_COUNT_OFFSET]: already written by ModifierListParser.parse() (or 0 from init)
    ctx.data[CR_BODY_END] = trimmedEnd;
    ctx.data[CR_BODY_START_TI] = bodyStartTi;
}
