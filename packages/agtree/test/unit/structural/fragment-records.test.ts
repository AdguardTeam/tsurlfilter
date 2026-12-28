import { describe, expect, test } from 'vitest';

import { DomainListAstBuilder } from '../../../src/ast-builder/misc/domain-list';
import { domainRecordsOffset } from '../../../src/structural/context';
import { CR_DOMAIN_COUNT } from '../../../src/structural/cosmetic/constants';
import { DomainListParser } from '../../../src/structural/misc/domain-list';
import {
    LE_BUFFER_SIZE,
    LE_KIND_AND,
    LE_KIND_NOT,
    LE_KIND_OR,
    LE_KIND_PAR,
    LE_KIND_VAR,
    LogicalExpressionParser,
} from '../../../src/structural/misc/logical-expression';
import { ModifierParser } from '../../../src/structural/misc/modifier';
import {
    ParameterListParser,
    PL_BUFFER_SIZE,
    PL_COUNT,
    PL_HEADER,
    PL_LIST_END,
    PL_LIST_START,
    PL_PARAM_END,
    PL_PARAM_START,
    PL_STRIDE,
} from '../../../src/structural/misc/parameter-list';
import {
    MOD_KIND_CSP,
    MOD_KIND_DOMAIN_LIST,
    MOD_KIND_REGEX,
    MOD_KIND_RESOURCE,
    MOD_KIND_UNKNOWN,
    MODIFIER_FIELD_FLAGS,
    MODIFIER_VALUE_KIND_MASK,
    MODIFIER_VALUE_KIND_SHIFT,
    NR_FLAG_PATTERN_REGEX,
    NR_FLAGS_OFFSET,
    NR_MODIFIER_RECORDS_OFFSET,
} from '../../../src/structural/network/constants';
import { NetworkRuleParser } from '../../../src/structural/network/network-rule';
import { TokenType } from '../../../src/tokenizer/token-types';
import { createTokenizedContext } from '../../helpers/tokenized-context';

describe('logical expression records', () => {
    /**
     * Parses a logical expression into a new buffer.
     *
     * @param source Expression source.
     *
     * @returns Record buffer.
     */
    const parse = (source: string): Int32Array => {
        const ctx = createTokenizedContext(source);
        const buffer = new Int32Array(LE_BUFFER_SIZE);
        LogicalExpressionParser.parse(ctx, 0, ctx.tokenCount, buffer);
        return buffer;
    };

    /**
     * Reads the kind, source range, and operands of a node.
     *
     * @param buffer Record buffer.
     * @param index Node index.
     *
     * @returns Node record.
     */
    const readNode = (buffer: Int32Array, index: number): number[] => [
        LogicalExpressionParser.nodeKind(buffer, index),
        LogicalExpressionParser.nodeSrcStart(buffer, index),
        LogicalExpressionParser.nodeSrcEnd(buffer, index),
        LogicalExpressionParser.nodeLeft(buffer, index),
        LogicalExpressionParser.nodeRight(buffer, index),
    ];

    test.each<[string, number[][]]>([
        ['adguard', [[LE_KIND_VAR, 0, 7, -1, -1]]],
        ['!adguard', [[LE_KIND_VAR, 1, 8, -1, -1], [LE_KIND_NOT, 0, 8, 0, -1]]],
        ['(a) || b && c', [
            [LE_KIND_VAR, 1, 2, -1, -1],
            [LE_KIND_PAR, 1, 2, 0, -1],
            [LE_KIND_VAR, 7, 8, -1, -1],
            [LE_KIND_VAR, 12, 13, -1, -1],
            [LE_KIND_AND, 7, 13, 2, 3],
            [LE_KIND_OR, 1, 13, 1, 4],
        ]],
    ])('store the operands of %s before their operators', (source, nodes) => {
        const buffer = parse(source);

        expect(LogicalExpressionParser.nodeCount(buffer)).toBe(nodes.length);
        expect(LogicalExpressionParser.rootIndex(buffer)).toBe(nodes.length - 1);
        expect(nodes.map((_, index) => readNode(buffer, index))).toEqual(nodes);
    });

    test('have no root for an empty expression', () => {
        const buffer = parse('');

        expect(LogicalExpressionParser.rootIndex(buffer)).toBe(-1);
        expect(LogicalExpressionParser.nodeCount(buffer)).toBe(0);
    });
});

describe('parameter list records', () => {
    /**
     * Parses a comma-separated parameter list into a new buffer.
     *
     * @param source Parameter list source.
     * @param listStart List start given by the caller.
     * @param listEnd List end given by the caller.
     *
     * @returns Record buffer.
     */
    const parse = (source: string, listStart = 0, listEnd = source.length): Int32Array => {
        const ctx = createTokenizedContext(source);
        const buffer = new Int32Array(PL_BUFFER_SIZE);
        ParameterListParser.parse(ctx, 0, ctx.tokenCount, listStart, listEnd, buffer);
        return buffer;
    };

    test('store the count and the range of every parameter', () => {
        const buffer = parse(',b');
        const readRange = (index: number): number[] => {
            const base = PL_HEADER + index * PL_STRIDE;
            return [buffer[base + PL_PARAM_START], buffer[base + PL_PARAM_END]];
        };

        expect(buffer[PL_COUNT]).toBe(2);
        // A missing parameter has no range.
        expect(readRange(0)).toEqual([-1, -1]);
        expect(readRange(1)).toEqual([1, 2]);
    });

    test('keep the list bounds given by the caller', () => {
        // The caller found `(hello,world)` at offset 5 of a longer source.
        const buffer = parse('hello,world', 6, 17);

        expect(buffer[PL_LIST_START]).toBe(6);
        expect(buffer[PL_LIST_END]).toBe(17);
    });
});

describe('domain list records', () => {
    test('build no node when there are no domains', () => {
        const ctx = createTokenizedContext('');
        DomainListParser.parse(ctx, 0, ctx.tokenCount, TokenType.Comma);

        expect(ctx.data[CR_DOMAIN_COUNT]).toBe(0);
        expect(DomainListAstBuilder.parse('', ctx.data, 0, domainRecordsOffset(ctx), ',', true)).toBeUndefined();
    });
});

/**
 * Reads the value kind from the flags of the first modifier record.
 *
 * @param data Data buffer.
 *
 * @returns Value kind code.
 */
const readModifierKind = (data: Int32Array): number => {
    const flags = data[NR_MODIFIER_RECORDS_OFFSET + MODIFIER_FIELD_FLAGS];
    // eslint-disable-next-line no-bitwise
    return (flags >>> MODIFIER_VALUE_KIND_SHIFT) & MODIFIER_VALUE_KIND_MASK;
};

describe('modifier records', () => {
    test.each<[string, number]>([
        ['domain=example.com', MOD_KIND_DOMAIN_LIST],
        ['csp=default-src self', MOD_KIND_CSP],
        ['redirect=noopjs', MOD_KIND_RESOURCE],
        ['app=/some.*regex/', MOD_KIND_REGEX],
        ['app=/foo/bar/', MOD_KIND_REGEX],
        ['app=/foo/bar', MOD_KIND_UNKNOWN],
        ['third-party', MOD_KIND_UNKNOWN],
        ['important', MOD_KIND_UNKNOWN],
        ['script', MOD_KIND_UNKNOWN],
    ])('pack the value kind of %s into the flags', (source, kind) => {
        const ctx = createTokenizedContext(source);
        ModifierParser.parse(ctx, 0, 0);

        expect(readModifierKind(ctx.data)).toBe(kind);
    });
});

describe('network rule records', () => {
    test.each<[string, boolean, number | undefined]>([
        [String.raw`/ads\.js/$third-party`, true, MOD_KIND_UNKNOWN],
        ['||example.com^$domain=bad.com', false, MOD_KIND_DOMAIN_LIST],
        ['/ads/banner/', true, undefined],
        ['/ads/banner', false, undefined],
    ])('flag the pattern and modifier kinds of %s', (source, isRegexPattern, modifierKind) => {
        const ctx = createTokenizedContext(source);
        NetworkRuleParser.parse(ctx);

        // eslint-disable-next-line no-bitwise
        expect((ctx.data[NR_FLAGS_OFFSET] & NR_FLAG_PATTERN_REGEX) !== 0).toBe(isRegexPattern);
        if (modifierKind !== undefined) {
            expect(readModifierKind(ctx.data)).toBe(modifierKind);
        }
    });
});
