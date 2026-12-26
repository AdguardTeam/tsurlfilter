import { describe, expect, it } from 'vitest';

import type { ParserCapacity } from '../../../src/ast-builder/capacity';
import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { FilterListScanner } from '../../../src/filter-list/scanner';
import {
    createParserContext,
    CTX_STATUS_OK,
    CTX_STATUS_OVERFLOW,
    type ParserContext,
} from '../../../src/parser/context';
import { isHostRuleCandidate } from '../../../src/parser/host-candidate';
import { NR_MODIFIER_RECORDS_OFFSET } from '../../../src/parser/network/constants';
import { NetworkRuleDataReader } from '../../../src/parser/network/network-rule-data-reader';
import { PlainNetworkRuleFastPath } from '../../../src/parser/network/plain-network-rule';
import type { RuleParserOptions } from '../../../src/parser/options';
import { RuleKind } from '../../../src/parser/rule';
import { filterListScannerTestAccess, poison, ruleParserTestAccess } from '../../../src/testing';

/**
 * Structural data of a rule.
 */
interface Parsed {
    /**
     * Rule kind.
     */
    kind: RuleKind;

    /**
     * Header of the network record.
     */
    header: number[];

    /**
     * Number of tokens in the context. A rule from the fast path has none.
     */
    tokenCount: number;
}

/**
 * Reads the structural data of the last rule.
 *
 * @param kind Rule kind.
 * @param ctx Context with the data of the rule.
 *
 * @returns Structural data.
 */
function capture(kind: RuleKind, ctx: ParserContext): Parsed {
    return {
        kind,
        header: Array.from(ctx.data.subarray(0, NR_MODIFIER_RECORDS_OFFSET)),
        tokenCount: ctx.tokenCount,
    };
}

/**
 * Parses a single rule. The buffer of the parser is poisoned before.
 *
 * @param source Rule text.
 * @param options Parser options.
 * @param capacity Buffer sizes.
 *
 * @returns Structural data.
 */
function parseAlone(source: string, options?: RuleParserOptions, capacity?: ParserCapacity): Parsed {
    const parser = new RuleParserPipeline(capacity);
    poison(ruleParserTestAccess.getContext(parser).data);
    const { kind, ctx } = parser.parseStructural(source, options);
    return capture(kind, ctx);
}

/**
 * Parses a rule in the second line of a list. The buffer of the parser is
 * poisoned before the rule.
 *
 * @param source Rule text.
 * @param options Parser options.
 * @param capacity Buffer sizes.
 *
 * @returns Structural data with offsets from the start of the line.
 *
 * @throws Error of the rule.
 */
function parseInList(source: string, options?: RuleParserOptions, capacity?: ParserCapacity): Parsed {
    const scanner = new FilterListScanner(capacity);
    const { data } = filterListScannerTestAccess.getContext(scanner);
    const firstLine = '!\n';
    const results: (Parsed | Error)[] = [];
    scanner.scan(`${firstLine}${source}\n||a$b,c^\n##.a^`, (kind, _start, _end, ctx) => {
        results.push(capture(kind, ctx));
        poison(data);
    }, () => {}, (error) => {
        results.push(error as Error);
    }, options);

    const result = results[1];
    if (result instanceof Error) {
        throw result;
    }

    const { kind, header, tokenCount } = result;
    const [flags, patternStart, patternEnd, separator, modifierCount] = header;
    return {
        kind,
        header: [flags, patternStart - firstLine.length, patternEnd - firstLine.length, separator, modifierCount],
        tokenCount,
    };
}

const PARSERS = [['alone', parseAlone], ['in a list', parseInList]] as const;

describe.each(PARSERS)('plain network rule %s', (_, parse) => {
    it.each([
        ['||example.com^', [0, 0, 14, -1, 0]],
        ['@@||example.com^', [1, 2, 16, -1, 0]],
        [' \t||example.com^ \t', [0, 2, 16, -1, 0]],
        ['\u00a0@@||example.com^\ufeff', [1, 3, 17, -1, 0]],
        ['^', [0, 0, 1, -1, 0]],
        ['@^', [0, 0, 2, -1, 0]],
        ['@@^', [1, 2, 3, -1, 0]],
        ['@@ ||example.com^', [1, 2, 17, -1, 0]],
        ['a@@||example.com^', [0, 0, 17, -1, 0]],
        ['@a@^', [0, 0, 4, -1, 0]],
        ['/ads/^', [0, 0, 6, -1, 0]],
        ['/^', [0, 0, 2, -1, 0]],
        ['[ads]^', [0, 0, 6, -1, 0]],
        ['a!b^', [0, 0, 4, -1, 0]],
        ['127.0.0.1 example.com^', [0, 0, 22, -1, 0]],
        ['||пример.example.com^', [0, 0, 21, -1, 0]],
        ['||example.com\\^', [0, 0, 15, -1, 0]],
        ["||a'b\"c(d]e{f^", [0, 0, 14, -1, 0]],
        ['||a\fb\u2028c^', [0, 0, 8, -1, 0]],
    ])('reads %j without tokens', (source, header) => {
        expect(parse(source)).toEqual({ kind: RuleKind.Network, header, tokenCount: 0 });
    });

    it.each([
        ['||example.com', [0, 0, 13, -1, 0]],
        ['||example.com^|', [0, 0, 15, -1, 0]],
        ['/ads^/', [2, 0, 6, -1, 0]],
    ])('reads %j, which is not plain', (source, header) => {
        expect(parse(source)).toMatchObject({ kind: RuleKind.Network, header });
    });

    it('finds the modifiers of a rule that ends with a `^`', () => {
        const { header: [, patternStart, patternEnd, , modifierCount] } = parse('||example.com^$script,domain=/a^');

        expect([patternStart, patternEnd, modifierCount]).toEqual([0, 14, 2]);
    });

    it.each([
        ['example.com##.ad^', RuleKind.Cosmetic],
        ['# comment^', RuleKind.Comment],
        ['! ||example.com^', RuleKind.Comment],
        ['!^', RuleKind.Comment],
        ['  !^', RuleKind.Comment],
    ])('does not take %j for a network rule', (source, kind) => {
        expect(parse(source).kind).toBe(kind);
    });

    it('does not hide too many tokens', () => {
        const capacity = { tokenCapacity: 5, grow: false };

        expect(parse('|a.b^', undefined, capacity).header).toEqual([0, 0, 5, -1, 0]);
        expect(parse('||abcd^', undefined, capacity).header).toEqual([0, 0, 7, -1, 0]);
        expect(() => parse('||a.b^', undefined, capacity)).toThrow();
    });

    it('does not read an exception rule that is ignored', () => {
        expect(parse('@@||example.com^', { ignoreNetwork: true }).header[0]).toBe(0);
    });
});

describe('plain network rules', () => {
    it('are not host rule candidates', () => {
        const { ctx, isHostCandidate } = new RuleParserPipeline().parseStructural('||example.com^');

        expect(ctx.tokenCount).toBe(0);
        expect(isHostCandidate).toBe(false);
        expect(isHostRuleCandidate(ctx)).toBe(false);
    });

    it('make the reader of the last rule stale', () => {
        const parser = new RuleParserPipeline();
        const reader = new NetworkRuleDataReader(parser.parseStructural('||example.com^').ctx);
        expect(reader.getPattern()).toBe('||example.com^');

        parser.parseStructural('||example.org^');

        expect(() => reader.getPattern()).toThrow(/reader is stale/i);
    });

    it('clear the status of the last parse', () => {
        const ctx = createParserContext();
        ctx.status = CTX_STATUS_OVERFLOW;

        expect(PlainNetworkRuleFastPath.tryParse(ctx, '||example.com^', 0, 14)).toBe(true);
        expect(ctx.status).toBe(CTX_STATUS_OK);
    });

    it('do not hide a line break', () => {
        const parser = new RuleParserPipeline();

        for (const lineBreak of ['\n', '\r', '\r\n']) {
            expect(() => parser.parse(`||example.com^${lineBreak}||example.org^`))
                .toThrow('A rule cannot contain a line break');
        }
    });
});
