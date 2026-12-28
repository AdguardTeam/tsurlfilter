import { describe, expect, it } from 'vitest';

import {
    createParserContext,
    DomainListParser,
    initParserContext,
    LogicalExpressionParser,
    ModifierListParser,
    ModifierParser,
    ParameterListParser,
} from '../../../src/parser';
import { domainRecordsOffset } from '../../../src/structural/context';
import {
    CR_DOMAIN_COUNT,
    DOMAIN_FIELD_VALUE_END,
    DOMAIN_FIELD_VALUE_START,
    DOMAIN_RECORD_STRIDE,
} from '../../../src/structural/cosmetic/constants';
import { PL_COUNT } from '../../../src/structural/misc/parameter-list';
import { NR_MODIFIER_RECORDS_OFFSET } from '../../../src/structural/network/constants';
import { TokenType } from '../../../src/tokenizer/token-types';
import { Tokenizer } from '../../../src/tokenizer/tokenizer';

/**
 * Tokenizes a component into a context with an exactly sized buffer.
 *
 * @param source Component text.
 * @param dataSlots Buffer size.
 *
 * @returns Parser context.
 */
function load(source: string, dataSlots: number) {
    const tokenizer = new Tokenizer(1024);
    const ctx = createParserContext();
    ctx.data = new Int32Array(dataSlots);
    tokenizer.setSource(source);
    initParserContext(ctx, source, tokenizer);
    return ctx;
}

describe('advertised minimum buffers', () => {
    it('fits one modifier', () => {
        const source = 'domain=example.com';
        const ctx = load(source, ModifierParser.MIN_DATA_SLOTS);

        ModifierParser.parse(ctx, 0, 0);

        expect(ModifierParser.getName(source, ctx.data, 0)).toBe('domain');
        expect(ModifierParser.getValue(source, ctx.data, 0)).toBe('example.com');
    });

    it('fits a full modifier list', () => {
        const source = Array.from({ length: 64 }, (_, index) => `m${index}`).join(',');
        const ctx = load(source, ModifierListParser.MIN_DATA_SLOTS);

        ModifierListParser.parse(ctx, 0, NR_MODIFIER_RECORDS_OFFSET, 0);

        expect(ModifierListParser.getCount(ctx.data)).toBe(64);
        expect(ModifierParser.getName(source, ctx.data, 63)).toBe('m63');
        expect(ctx.data).toHaveLength(ModifierListParser.MIN_DATA_SLOTS);
    });

    it('fits a full domain list', () => {
        const source = Array.from({ length: 128 }, (_, index) => `d${index}`).join(',');
        const ctx = load(source, DomainListParser.MIN_DATA_SLOTS);

        DomainListParser.parse(ctx, 0, ctx.tokenCount, TokenType.Comma);

        const last = domainRecordsOffset(ctx) + 127 * DOMAIN_RECORD_STRIDE;
        expect(ctx.data[CR_DOMAIN_COUNT]).toBe(128);
        expect(source.slice(ctx.data[last + DOMAIN_FIELD_VALUE_START], ctx.data[last + DOMAIN_FIELD_VALUE_END]))
            .toBe('d127');
        expect(ctx.data).toHaveLength(DomainListParser.MIN_DATA_SLOTS);
    });

    it('fits a parameter list', () => {
        const source = 'param0, param1';
        const ctx = load(source, ParameterListParser.MIN_DATA_SLOTS);

        ParameterListParser.parse(ctx, 0, ctx.tokenCount, 0, source.length, ctx.data);

        expect(ctx.data[PL_COUNT]).toBe(2);
    });

    it('fits a logical expression', () => {
        const source = 'adguard && !adguard_ext_safari';
        const ctx = load(source, LogicalExpressionParser.MIN_DATA_SLOTS);

        LogicalExpressionParser.parse(ctx, 0, ctx.tokenCount, ctx.data);

        expect(LogicalExpressionParser.nodeCount(ctx.data)).toBe(4);
    });
});
