import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import type { ParseOptions } from '../../src/ast-builder/options';
import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { FilterListPipeline } from '../../src/filter-list/pipeline';
import { RuleGenerator } from '../../src/generator';
import { NetworkRuleDataReader, RuleKind } from '../../src/parser';
import { PlainNetworkRuleFastPath } from '../../src/parser/network/plain-network-rule';
import { SeededRandom } from '../fuzz/random';
import { parseOutcome, uniqueFixtureLines } from '../state/fixtures';

const OPTIONS: Record<string, ParseOptions> = {
    default: {},
    locations: { isLocIncluded: true },
    'no locations': { isLocIncluded: false },
    'host rules': { parseHostRules: true, isLocIncluded: true },
    'no uBO and ABP rules': { parseUboSpecificRules: false, parseAbpSpecificRules: false },
    'ignored network rules': { ignoreNetwork: true, isLocIncluded: true },
    'ignored cosmetic rules': { ignoreCosmetic: true },
};

/**
 * Parts of the generated rules. Most of the rules are plain or almost plain.
 */
const PARTS = [
    '^', '^', '^', '|', '||', '@@', '@', '$', '#', '##', '#@#', '!', '[', ']', '/', '\\', '*', ',', '=', '~', '.',
    'a', 'example.com', '127.0.0.1', 'script', 'á', '\u{1f600}', ' ', '\t', '\f', '\u00a0', '\ufeff', '\u2028',
    '\n', '\r', '\r\n', '"', "'", '(', ')', '{', '}', '%', '+js(', ':',
];
const MAX_PARTS = 7;
const GENERATED_RULES = 40_000;

/**
 * Creates random short rules.
 *
 * @returns The same rules for every run.
 */
function generateRules(): string[] {
    const random = new SeededRandom(8);
    return Array.from({ length: GENERATED_RULES }, () => {
        const parts = Array.from({ length: 1 + random.integer(MAX_PARTS) }, () => random.pick(PARTS));
        // Only a rule with a `^` at the end can be plain
        return parts.join('') + (random.integer(2) === 0 ? '^' : '');
    });
}

/**
 * Captures everything that the parser returns for a rule.
 *
 * @param parser Parser.
 * @param source Rule text.
 * @param options Parser options.
 *
 * @returns Result or error as text.
 */
function ruleResult(parser: RuleParserPipeline, source: string, options: ParseOptions): string {
    const ast = parseOutcome(parser, source, options);
    try {
        const { kind, isHostCandidate, ctx } = parser.parseStructural(source, options);
        const fields: unknown[] = [ast, kind, isHostCandidate, ctx.source, ctx.sourceStart, ctx.status];
        if (kind === RuleKind.Network && !options.ignoreNetwork) {
            const reader = new NetworkRuleDataReader(ctx);
            fields.push(reader.exception, reader.getPattern(), reader.modifierCount);
            fields.push(...ctx.data.subarray(0, 5));
        }
        const node = parser.parseFromCurrentCtx(source, kind, options, isHostCandidate);
        fields.push(node, RuleGenerator.generate(node));
        return JSON.stringify(fields);
    } catch (error) {
        return `${ast} ${(error as Error).message}`;
    }
}

/**
 * Turns the fast path off.
 */
function disableFastPath(): void {
    vi.spyOn(PlainNetworkRuleFastPath, 'tryParse').mockReturnValue(false);
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('fast path of plain network rules', () => {
    describe.each([
        ['fixtures', uniqueFixtureLines()],
        ['generated rules', generateRules()],
    ])('%s', (_, rules) => {
        it.each(Object.entries(OPTIONS))('gives the same rules with %s', (__, options) => {
            const parser = new RuleParserPipeline();
            const fast = rules.map((rule) => ruleResult(parser, rule, options));

            disableFastPath();
            const different = rules.filter((rule, index) => ruleResult(parser, rule, options) !== fast[index]);

            expect(different).toEqual([]);
        }, 120_000);

        it.each(Object.entries(OPTIONS))('gives the same list with %s', (__, options) => {
            const source = rules.join('\n');
            const parse = (): string[] => new FilterListPipeline()
                .parse(source, { ...options, tolerant: true }).children.map((rule) => JSON.stringify(rule));
            const fast = parse();

            disableFastPath();
            const slow = parse();

            expect(fast).toHaveLength(slow.length);
            expect(fast.filter((rule, index) => rule !== slow[index])).toEqual([]);
        }, 120_000);
    });
});
