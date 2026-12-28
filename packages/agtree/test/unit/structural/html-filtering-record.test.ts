/* eslint-disable no-bitwise */
import { describe, expect, it } from 'vitest';

import { RuleClassifier } from '../../../src/structural/classifier';
import { createParserContext, initParserContext, selectorListDataOffset } from '../../../src/structural/context';
import {
    CR_BODY_START,
    CR_FLAG_BODY_UBO_RESPONSEHEADER,
    CR_FLAG_EXCEPTION,
    CR_FLAGS_OFFSET,
    CR_MODIFIER_RECORDS_OFFSET,
    CR_SEP_KIND_ADG_HTML_FILTERING,
    CR_SEP_KIND_MASK,
    CR_SEP_KIND_SHIFT,
    CR_SEP_KIND_UBO_HTML_FILTERING,
    HF_ARG_END,
    HF_ARG_START,
    HF_FN_NAME_END,
    HF_FN_NAME_START,
} from '../../../src/structural/cosmetic/constants';
import { AdgHtmlFilteringParser, UboHtmlFilteringParser } from '../../../src/structural/cosmetic/html-filtering';
import { SelectorListParser, SL_COUNT_OFFSET } from '../../../src/structural/css/selector-list';
import {
    MODIFIER_FIELD_NAME_END,
    MODIFIER_FIELD_NAME_START,
    MODIFIER_FIELD_VALUE_END,
    MODIFIER_FIELD_VALUE_START,
} from '../../../src/structural/network/constants';
import { StructuralRuleParser } from '../../../src/structural/rule';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

const tokenizer = new Tokenizer(1024);

/**
 * Writes the record of one HTML filtering rule to a fresh context.
 *
 * @param source Rule text.
 * @param dataSlots Buffer size, or the default size when omitted.
 *
 * @returns Parser context with the record.
 */
function parse(source: string, dataSlots?: number) {
    const ctx = createParserContext();
    if (dataSlots !== undefined) {
        ctx.data = new Int32Array(dataSlots);
    }
    tokenizer.setSource(source);
    initParserContext(ctx, source, tokenizer);
    const classified = RuleClassifier.classify(ctx, 0, ctx.tokenCount);
    if (source.includes('#^')) {
        UboHtmlFilteringParser.parse(ctx, classified, { parseUboSpecificRules: true });
    } else {
        AdgHtmlFilteringParser.parse(ctx, classified);
    }
    return ctx;
}

describe('HTML filtering record', () => {
    it.each([
        ['example.org$$script[data-src="banner"]', CR_SEP_KIND_ADG_HTML_FILTERING, false, false],
        ['example.org$@$script[data-src="banner"]', CR_SEP_KIND_ADG_HTML_FILTERING, true, false],
        ['example.com##^script:has-text(detect)', CR_SEP_KIND_UBO_HTML_FILTERING, false, false],
        ['example.com#@#^script:has-text(detect)', CR_SEP_KIND_UBO_HTML_FILTERING, true, false],
        ['example.com##^responseheader(Test)', CR_SEP_KIND_UBO_HTML_FILTERING, false, true],
    ])('stores the flags of %s', (source, separatorKind, exception, responseHeader) => {
        const flags = parse(source).data[CR_FLAGS_OFFSET];

        expect((flags >>> CR_SEP_KIND_SHIFT) & CR_SEP_KIND_MASK).toBe(separatorKind);
        expect((flags & CR_FLAG_EXCEPTION) !== 0).toBe(exception);
        expect((flags & CR_FLAG_BODY_UBO_RESPONSEHEADER) !== 0).toBe(responseHeader);
    });

    it('fits modifiers and selectors into the advertised minimum buffer', () => {
        const source = '[$domain=example.com]example.org$$script[data-src="banner"]';
        const { data } = createParserContext();
        const ctx = parse(source, StructuralRuleParser.MIN_DATA_SLOTS);
        const text = (start: number, end: number): string => source.slice(
            ctx.data[CR_MODIFIER_RECORDS_OFFSET + start],
            ctx.data[CR_MODIFIER_RECORDS_OFFSET + end],
        );

        expect(StructuralRuleParser.MIN_DATA_SLOTS).toBe(data.length);
        expect(text(MODIFIER_FIELD_NAME_START, MODIFIER_FIELD_NAME_END)).toBe('domain');
        expect(text(MODIFIER_FIELD_VALUE_START, MODIFIER_FIELD_VALUE_END)).toBe('example.com');
        expect(ctx.data[CR_BODY_START]).toBe(source.indexOf('script'));
        expect(ctx.data[selectorListDataOffset(ctx) + SL_COUNT_OFFSET]).toBe(1);
    });

    it.each([
        ['example.org$$:contains((function(g,b,a,c,e,d))', [1]],
        ['example.org$$div > :contains((function(g,b,a,c,e,d))', [3]],
        ['example.org$$div :contains((function(g,b,a,c,e,d))', [3]],
        ['example.org$$div > span, .class + #id', [3, 3]],
    ])('stores the selector and child counts of %s', (source, childCounts) => {
        const ctx = parse(source);
        const base = selectorListDataOffset(ctx);

        expect(ctx.data[base + SL_COUNT_OFFSET]).toBe(childCounts.length);
        expect(childCounts.map((_, index) => SelectorListParser.childCountInComplex(ctx.data, base, index)))
            .toEqual(childCounts);
    });

    it('stores the function name and argument of a response header body', () => {
        const ctx = parse('example.com##^  responseheader(  Test  )  ');
        const base = selectorListDataOffset(ctx);

        expect(ctx.source.slice(ctx.data[base + HF_FN_NAME_START], ctx.data[base + HF_FN_NAME_END]))
            .toBe('responseheader');
        expect(ctx.source.slice(ctx.data[base + HF_ARG_START], ctx.data[base + HF_ARG_END])).toBe('Test');
    });
});
