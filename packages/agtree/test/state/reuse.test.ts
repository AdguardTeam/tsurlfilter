import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { RuleParser } from '../../src/compat/rule-parser';
import { RawRuleConverter } from '../../src/converter/raw-rule';
import { FilterListScanner } from '../../src/cursor/filter-list-scanner';
import { FilterListPipeline } from '../../src/parser/filter-list-parser';
import { RuleKind } from '../../src/structural/rule';
import { poison, ruleParserTestAccess } from '../../src/testing';
import { TokenType } from '../../src/tokenizer/token-types';

import { fixtureSample, listTypeOutcome, parseOutcome } from './fixtures';

const CONTAMINATING_RULE = '||x.com^$replace=/a/b/';
const CONTAMINATED_RULE = '||a.com^$replace=';

/**
 * Returns a deterministic shuffled copy.
 *
 * @param input Values to shuffle.
 * @param seed Numeric shuffle seed.
 *
 * @returns Shuffled copy.
 */
function shuffled<T>(input: T[], seed: number): T[] {
    const output = [...input];
    let state = seed >>> 0;
    for (let index = output.length - 1; index > 0; index -= 1) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const other = state % (index + 1);
        [output[index], output[other]] = [output[other], output[index]];
    }
    return output;
}

describe('parser reuse', () => {
    it('does not contaminate the next single-rule parse', () => {
        const parser = new RuleParserPipeline();
        parser.parse(CONTAMINATING_RULE);

        expect(parseOutcome(parser, CONTAMINATED_RULE)).toBe(
            parseOutcome(new RuleParserPipeline(), CONTAMINATED_RULE),
        );
    });

    it('does not contaminate the next tolerant list parse', () => {
        const parser = new FilterListPipeline();
        parser.parse(CONTAMINATING_RULE, { tolerant: true });

        expect(listTypeOutcome(parser, CONTAMINATED_RULE)).toBe(
            listTypeOutcome(new FilterListPipeline(), CONTAMINATED_RULE),
        );
    });

    it('keeps every fixture sample result stable in seven orders with seed 5', () => {
        const inputs = fixtureSample(32, [CONTAMINATING_RULE, CONTAMINATED_RULE]);
        const fresh = new Map(inputs.map((input) => [
            input,
            parseOutcome(new RuleParserPipeline(), input),
        ]));
        const orders = [
            inputs,
            [...inputs].reverse(),
            [...inputs].sort((left, right) => right.length - left.length),
            shuffled(inputs, 5),
            shuffled(inputs, 6),
            shuffled(inputs, 7),
            shuffled(inputs, 8),
        ];
        const failures: string[] = [];
        for (const order of orders) {
            const parser = new RuleParserPipeline();
            for (const input of order) {
                if (parseOutcome(parser, input) !== fresh.get(input)) {
                    failures.push(input);
                }
            }
        }

        expect(failures).toEqual([]);
    });
});

describe('buffer poisoning', () => {
    it('ignores unused data and token slots', () => {
        const inputs = fixtureSample(100, [CONTAMINATED_RULE, '||a.com^$script,replace=']);
        const fresh = new Map(inputs.map((input) => [
            input,
            parseOutcome(new RuleParserPipeline(), input),
        ]));
        const failures = new Set<string>();
        for (const value of [0x7fffffff, -1, 1, -2147483648]) {
            const parser = new RuleParserPipeline();
            for (const input of inputs) {
                poison(ruleParserTestAccess.getContext(parser).data, value);
                if (parseOutcome(parser, input) !== fresh.get(input)) {
                    failures.add(input);
                }
            }
        }
        for (let tokenType = TokenType.Letter; tokenType <= TokenType.Backtick; tokenType += 1) {
            const parser = new RuleParserPipeline();
            for (const input of inputs) {
                const tokenizer = ruleParserTestAccess.getTokenizer(parser);
                poison(tokenizer.types, tokenType);
                poison(tokenizer.ends, 0x00ffffff);
                if (parseOutcome(parser, input) !== fresh.get(input)) {
                    failures.add(input);
                }
            }
        }

        expect([...failures]).toEqual([]);
    });
});

describe('re-entrant entry points', () => {
    const list = [
        '||first.example^',
        'example.com##',
        '||third.example^$script',
        'example.org##.ad',
        '!+ PLATFORM(',
        '||fifth.example^',
    ].join('\n');

    it('preserves complete ASTs after a nested list parse', () => {
        const parser = new FilterListPipeline();
        const innerSource = '||inner.example^\n||x^';
        let inner: ReturnType<FilterListPipeline['parse']> | undefined;
        const outer = parser.parse(list, {
            tolerant: true,
            onParseError: () => {
                inner = parser.parse(innerSource, { tolerant: true });
            },
        });

        expect({ inner, outer }).toEqual({
            inner: new FilterListPipeline().parse(innerSource, { tolerant: true }),
            outer: new FilterListPipeline().parse(list, { tolerant: true }),
        });
    });

    it('finds the separators of the outer list after a nested scan', () => {
        const scanner = new FilterListScanner();
        const kinds: RuleKind[] = [];
        scanner.scan('||first.example^\n##.second^', (kind) => {
            kinds.push(kind);
            scanner.scan('||inner.example^\n'.repeat(10), () => {}, () => {});
        }, () => {}, () => {});

        expect(kinds).toEqual([RuleKind.Network, RuleKind.Cosmetic]);
    });

    it('preserves exact outer and inner results for one-shot calls in a scanner loop', () => {
        const expectedOuter: string[] = [];
        new FilterListScanner().scan(list, (_kind, start, end, ctx) => {
            expectedOuter.push(ctx.source.slice(start, end));
        }, () => {}, () => {});
        const expectedInner = expectedOuter.map(() => ({
            rule: new RuleParserPipeline().parse('||inner.example^$script'),
            compatibility: RuleParser.parse('example.com##.inner'),
            conversion: RawRuleConverter.convertToAdg('example.com##+js(nowoif)'),
        }));
        const scanner = new FilterListScanner();
        const outer: string[] = [];
        const inner: typeof expectedInner = [];
        scanner.scan(list, (_kind, start, end, ctx) => {
            outer.push(ctx.source.slice(start, end));
            inner.push({
                rule: new RuleParserPipeline().parse('||inner.example^$script'),
                compatibility: RuleParser.parse('example.com##.inner'),
                conversion: RawRuleConverter.convertToAdg('example.com##+js(nowoif)'),
            });
            new FilterListScanner().scan('||second-scanner.example^', () => {}, () => {});
        }, () => {}, () => {});

        expect(outer).toEqual(expectedOuter);
        expect(inner).toEqual(expectedInner);
    });

    it('preserves outer and inner scans on re-entry', () => {
        const validList = '||first.example^\n||second.example^$script\nexample.org##.ad\n||fourth.example^';
        const scanner = new FilterListScanner();
        const outer: string[] = [];
        const inner: string[] = [];
        scanner.scan(validList, (_kind, start, end, ctx) => {
            outer.push(ctx.source.slice(start, end));
            if (outer.length === 1) {
                scanner.scan('||nested.example^', (_nestedKind, nestedStart, nestedEnd, nestedCtx) => {
                    inner.push(nestedCtx.source.slice(nestedStart, nestedEnd));
                }, () => {});
            }
        }, () => {});

        expect(inner).toEqual(['||nested.example^']);
        expect(outer).toEqual(validList.split('\n'));
    });
});
