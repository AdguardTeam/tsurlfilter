/**
 * @file Raw filter list → raw filter list converter.
 *
 * Walks the source line by line. Every line that is not blank gets one
 * structural parse via {@link RuleParserPipeline.parseStructural} (tokenize +
 * structural parse, no AST), and a second one only after a syntax error.
 * Non-candidate rules are copied verbatim without an AST; only conversion
 * candidates build an AST — from the SAME populated context via
 * {@link RuleParserPipeline.parseFromCurrentCtx}, so it needs no other
 * structural parse. Produces a {@link FilterListConversionResult} with a
 * reverse source map.
 *
 * @todo Implement `convertToUbo` and `convertToAbp`.
 */

import type { ParseOptions } from '../ast-builder/options';
import { RuleParserPipeline, type StructuralParseResult } from '../ast-builder/rule-parser';
import { ProductCode } from '../compatibility-tables';
import { AdblockSyntaxError } from '../errors/adblock-syntax-error';
import {
    isSelectorListCapacityError,
    SELECTOR_LIST_MAX_COMPLEX_MESSAGE,
} from '../parser/css/selector-list/selector-list';
import { LF } from '../utils/constants';
import { getErrorMessage } from '../utils/error';
import { findLineEnd } from '../utils/lines/find-line-end';
import { firstLineStart } from '../utils/lines/first-line-start';
import { skipLineBreak } from '../utils/lines/skip-line-break';
import { isBlankLine } from '../utils/rule-range';

import { BaseConverter } from './base-interfaces/base-converter';
import { isConversionCandidate } from './candidate-filter';
import { ConvertedRuleParser } from './converted-rule-parser';
import { type FilterListConversionError, FilterListConversionResult } from './filter-list-conversion-result';
import { CONVERTER_PARSE_OPTIONS, CONVERTER_PARSE_OPTIONS_RAW_HTML_BODIES } from './parse-options';
import { convertCategoryToAdg } from './rule';
import { createEmptyConversionSourceMap } from './source-map';

/**
 * Dedicated pipeline for whole-list conversion. Kept separate from the pipeline
 * used by RawRuleConverter so the two never clobber each other's shared context.
 */
const listParser = new RuleParserPipeline();

/**
 * Options for {@link RawFilterListConverter.convertToAdg}.
 */
export interface FilterListConvertOptions {
    /**
     * Tolerant mode: invalid/failed rules are kept verbatim and recorded in
     * `errors` instead of throwing. Defaults to `true`.
     */
    tolerant?: boolean;
}

/**
 * Raw filter list converter.
 */
export class RawFilterListConverter extends BaseConverter {
    /**
     * Converts a raw filter list to AdGuard format, producing a reverse source
     * map.
     *
     * @param rawFilterList Raw filter list text.
     * @param options Conversion options.
     *
     * @returns Conversion result whose `product` is `ProductCode.Adg`.
     *
     * @throws In strict mode (`tolerant: false`), rethrows the first rule error.
     */
    public static convertToAdg(
        rawFilterList: string,
        options: FilterListConvertOptions = {},
    ): FilterListConversionResult {
        const tolerant = options.tolerant ?? true;

        if (rawFilterList.length === 0) {
            return FilterListConversionResult.empty(ProductCode.Adg);
        }

        const parts: string[] = [];
        let convertedLength = 0;
        const sourceMap = createEmptyConversionSourceMap();
        const errors: FilterListConversionError[] = [];

        const append = (chunk: string): void => {
            parts.push(chunk);
            convertedLength += chunk.length;
        };

        const { length } = rawFilterList;
        let offset = firstLineStart(rawFilterList);

        // A byte order mark is not part of the first line
        append(rawFilterList.slice(0, offset));

        while (offset < length) {
            const lineBreakIndex = findLineEnd(rawFilterList, offset);
            const nextOffset = skipLineBreak(rawFilterList, lineBreakIndex);
            const line = rawFilterList.slice(offset, lineBreakIndex);
            const lineBreak = rawFilterList.slice(lineBreakIndex, nextOffset);

            // Blank lines are copied verbatim and never parsed.
            if (isBlankLine(rawFilterList, offset, lineBreakIndex)) {
                append(line + lineBreak);
                offset = nextOffset;
                continue;
            }

            // Set when the first parse failed only because a selector list of
            // an HTML filtering body does not fit the parser's fixed region.
            let selectorListOverflow = false;

            try {
                // Tokenize + structural parse, no AST
                let parseOptions: Readonly<ParseOptions> = CONVERTER_PARSE_OPTIONS;
                let structuralResult: StructuralParseResult;

                try {
                    structuralResult = listParser.parseStructural(line, parseOptions);
                } catch (error) {
                    // The parser rejects HTML filtering bodies it cannot
                    // parse, but the converter keeps such rules as-is when
                    // they contain special selectors. Retry with raw HTML
                    // filtering bodies so the tolerant fallback can run.
                    // Only HTML filtering body parsing changes, so other
                    // rules fail again and the original error is rethrown.
                    if (!(error instanceof AdblockSyntaxError)) {
                        throw error;
                    }

                    selectorListOverflow = isSelectorListCapacityError(error);
                    parseOptions = CONVERTER_PARSE_OPTIONS_RAW_HTML_BODIES;

                    try {
                        structuralResult = listParser.parseStructural(line, parseOptions);
                    } catch {
                        throw error;
                    }
                }

                const { kind, ctx } = structuralResult;

                if (!isConversionCandidate(kind, ctx)) {
                    // Non-candidate: verbatim copy, no AST
                    append(line + lineBreak);
                    offset = nextOffset;
                    continue;
                }

                // Candidate: build the AST from the SAME ctx (no re-tokenize),
                // then convert + generate.
                const ast = listParser.parseFromCurrentCtx(line, kind, parseOptions);
                const conversion = convertCategoryToAdg(ast);

                // A selector list over the parser's capacity is a degradation, not
                // a conversion error: the selectors stay as they were, but
                // callers should be able to report it (D-16). The domains of
                // the rule can still be converted.
                if (selectorListOverflow && tolerant) {
                    const kept = conversion.isConverted ? 'selectors were' : 'rule was';

                    errors.push({
                        rule: line,
                        offset,
                        message: `${SELECTOR_LIST_MAX_COMPLEX_MESSAGE} — the ${kept} kept unchanged`,
                    });
                }

                if (!conversion.isConverted) {
                    append(line + lineBreak);
                    offset = nextOffset;
                    continue;
                }

                // An error here must not leave a partial record in the source map
                const convertedLines = ConvertedRuleParser.generate(ast, conversion.result);

                const originalIndex = sourceMap.originals.length;
                sourceMap.originals.push(line);

                for (let i = 0; i < convertedLines.length; i += 1) {
                    const conversionIndex = convertedLength;
                    const convertedLine = convertedLines[i];

                    if (lineBreak.length > 0) {
                        append(convertedLine + lineBreak);
                    } else if (i < convertedLines.length - 1) {
                        // No final line break, but the last rule expanded to
                        // multiple lines: separate them with LF.
                        append(`${convertedLine}${LF}`);
                    } else {
                        append(convertedLine);
                    }

                    sourceMap.conversions[conversionIndex] = originalIndex;
                }
            } catch (e) {
                if (!tolerant) {
                    // Release the shared parser's grown buffers before the
                    // strict-mode error escapes, so a failed conversion does
                    // not keep peak memory allocated until the next success.
                    listParser.reset();
                    throw e;
                }
                errors.push({ rule: line, offset, message: getErrorMessage(e) });
                append(line + lineBreak);
            }

            offset = nextOffset;
        }

        // Shrink any grown parser buffers so a large list does not retain peak
        // memory after conversion.
        listParser.reset();

        return new FilterListConversionResult(
            parts.join(''),
            ProductCode.Adg,
            sourceMap,
            errors,
        );
    }
}
