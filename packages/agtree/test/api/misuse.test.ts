import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { GenericPlatform } from '../../src/compatibility-tables/platform-compat';
import { FilterListScanner } from '../../src/cursor/filter-list-scanner';
import { RuleGenerator } from '../../src/generator/rule-generator';
import type { NetworkRule } from '../../src/nodes';
import { CosmeticRuleDataReader, NetworkRuleDataReader, RuleKind } from '../../src/parser';
import { FilterListPipeline } from '../../src/parser/filter-list-parser';
import { modifierValidator } from '../../src/validator';
import { type ValidationResult } from '../../src/validator/helpers';
import { KnownIssue, KnownIssues } from '../known-issues';

import knownViolations from './known-violations.json';

const known = KnownIssues.checkRecords(knownViolations);

/**
 * Contract assigned to a lifetime or misuse case.
 */
enum MisuseContract {
    /**
     * The call must throw a documented error.
     */
    MustThrow = 'must-throw',

    /**
     * The call must return without throwing.
     */
    MustReturn = 'must-return',

    /**
     * Runtime behavior is not promised because TypeScript rejects the call.
     */
    Unspecified = 'unspecified',
}

/**
 * One lifetime or misuse case.
 */
interface MisuseCase {
    /**
     * Stable case name.
     */
    name: string;

    /**
     * Promised behavior or an explicit lack of a promise.
     */
    contract: MisuseContract;

    /**
     * Operation to run.
     */
    run: () => unknown;

    /**
     * Optional result predicate for successful calls.
     */
    verify?: (value: unknown) => boolean;

    /**
     * Issue behind a current contract failure.
     */
    known?: KnownIssue;
}

/**
 * Captured result of a misuse operation.
 */
interface Attempt {
    /**
     * Whether the operation threw.
     */
    threw: boolean;

    /**
     * Returned value when no error was thrown.
     */
    value?: unknown;

    /**
     * Error name and message when the operation threw.
     */
    error?: string;
}

const MISUSE_CASES: MisuseCase[] = [
    {
        name: 'reader after the next parse()',
        contract: MisuseContract.MustThrow,
        run: () => {
            const parser = new RuleParserPipeline();
            const reader = new NetworkRuleDataReader(parser.parseStructural('||a.example^$script').ctx);
            parser.parse('||b.example^');
            return reader.getPattern();
        },
    },
    {
        name: 'reader after the next parseStructural()',
        contract: MisuseContract.MustThrow,
        run: () => {
            const parser = new RuleParserPipeline();
            const reader = new NetworkRuleDataReader(parser.parseStructural('||a.example^$script').ctx);
            parser.parseStructural('||b.example^');
            return reader.getPattern();
        },
    },
    {
        name: 'reader after reset()',
        contract: MisuseContract.MustThrow,
        run: () => {
            const parser = new RuleParserPipeline();
            const reader = new NetworkRuleDataReader(parser.parseStructural('||a.example^$script').ctx);
            parser.reset();
            return reader.getPattern();
        },
    },
    {
        name: 'reader kept across scanner rules',
        contract: MisuseContract.MustThrow,
        run: () => {
            let reader: NetworkRuleDataReader | undefined;
            let output: unknown;
            new FilterListScanner().scan('||a.example^\n||b.example^', (_kind, _start, _end, ctx) => {
                if (!reader) {
                    reader = new NetworkRuleDataReader(ctx);
                } else {
                    output = reader.getPattern();
                }
            }, () => {});
            return output;
        },
    },
    {
        name: 'reader used after scan() returns',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => {
            let reader: NetworkRuleDataReader | undefined;
            new FilterListScanner().scan('||a.example^', (_kind, _start, _end, ctx) => {
                reader = new NetworkRuleDataReader(ctx);
            }, () => {});
            return reader?.getPattern();
        },
    },
    {
        name: 'cosmetic reader after AST materialization',
        contract: MisuseContract.MustReturn,
        known: KnownIssue.V6Architecture,
        verify: (value) => value === 2,
        run: () => {
            const parser = new RuleParserPipeline();
            const source = 'a.com,b.com#$#div > .x { color: red; margin: 0 }';
            const structural = parser.parseStructural(source);
            const reader = new CosmeticRuleDataReader(structural.ctx);
            parser.parseFromCurrentCtx(source, structural.kind, {
                parseCssSelectorList: true,
                parseCssDeclarationList: true,
            });
            return reader.domainCount;
        },
    },
    {
        name: 'network reader on a cosmetic rule',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => new NetworkRuleDataReader(
            new RuleParserPipeline().parseStructural('a.com##.x').ctx,
        ).getPattern(),
    },
    {
        name: 'cosmetic reader on a network rule',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => new CosmeticRuleDataReader(
            new RuleParserPipeline().parseStructural('||a.example^$script').ctx,
        ).getSeparator(),
    },
    {
        name: 'parseFromCurrentCtx with a different source',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => {
            const parser = new RuleParserPipeline();
            const structural = parser.parseStructural('||a.example^$script');
            return parser.parseFromCurrentCtx('example.org##.advert', structural.kind);
        },
    },
    {
        name: 'parseFromCurrentCtx with the wrong kind',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => {
            const parser = new RuleParserPipeline();
            parser.parseStructural('||a.example^$script');
            return parser.parseFromCurrentCtx('||a.example^$script', RuleKind.Cosmetic);
        },
    },
    {
        name: 'parseFromCurrentCtx before parseStructural',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => new RuleParserPipeline().parseFromCurrentCtx('||a.example^', RuleKind.Network),
    },
    {
        name: 'parse() with a non-string',
        contract: MisuseContract.MustThrow,
        run: () => new RuleParserPipeline().parse(42 as never),
    },
    {
        name: 'parse() with a line break in one rule',
        contract: MisuseContract.MustThrow,
        run: () => new RuleParserPipeline().parse('||a.example^\n||b.example^'),
    },
    {
        name: 'negative capacity',
        contract: MisuseContract.MustThrow,
        run: () => new RuleParserPipeline({ tokenCapacity: -1 }).parse('||a.example^'),
    },
    {
        name: 'NaN capacity',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => new RuleParserPipeline({ itemCapacity: Number.NaN }).parse('||a.example^$a,b'),
    },
    {
        name: 'fractional capacity',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => new RuleParserPipeline({ tokenCapacity: 2.5 }).parse('||a.example^'),
    },
    {
        name: 'capacity above the hard cap',
        contract: MisuseContract.MustThrow,
        known: KnownIssue.V6Architecture,
        run: () => new RuleParserPipeline({ tokenCapacity: 2 ** 30 }),
    },
    {
        name: 'unknown option key at runtime',
        contract: MisuseContract.Unspecified,
        run: () => new RuleParserPipeline().parse('||a.example^', { isLocIncuded: true } as never).type,
    },
    {
        name: 'same list parser from its error callback',
        contract: MisuseContract.MustReturn,
        verify: (value) => value === 'InvalidRule,NetworkRule',
        run: () => {
            const parser = new FilterListPipeline();
            return parser.parse('a##\n||b^', {
                tolerant: true,
                onParseError: () => {
                    parser.parse('||c^');
                },
            }).children.map((child) => child.type).join(',');
        },
    },
    {
        name: 'generate() on an unknown node type',
        contract: MisuseContract.MustThrow,
        run: () => RuleGenerator.generate({ type: 'Nope', category: 'Network' } as never),
    },
    {
        name: 'generate() without a network pattern',
        contract: MisuseContract.MustThrow,
        run: () => RuleGenerator.generate({
            type: 'NetworkRule',
            category: 'Network',
            syntax: 7,
            exception: false,
        } as never),
    },
    {
        name: 'validator with a legacy platform group',
        contract: MisuseContract.MustReturn,
        run: () => modifierValidator.validate(
            [GenericPlatform.AdgAny] as never,
            (new RuleParserPipeline().parse('||a^$script') as NetworkRule).modifiers?.children[0] as never,
        ),
        verify: (value) => (value as ValidationResult).valid,
    },
];

/**
 * Runs one operation without letting its error escape.
 *
 * @param run Operation to run.
 *
 * @returns Captured result.
 */
function attempt(run: () => unknown): Attempt {
    try {
        return { threw: false, value: run() };
    } catch (error) {
        return {
            threw: true,
            error: `${(error as Error).constructor.name}: ${(error as Error).message}`,
        };
    }
}

const outcomes = MISUSE_CASES.map((testCase) => attempt(testCase.run));

describe('lifetime and misuse contract', () => {
    it('contains all 22 cases and records the current throws', () => {
        expect(MISUSE_CASES).toHaveLength(22);
        expect(
            outcomes.filter((outcome) => outcome.threw).length,
            known.misuseThrows.issue,
        ).toBe(known.misuseThrows.count);
    });

    for (const [index, testCase] of MISUSE_CASES.entries()) {
        const title = testCase.known
            ? `[${testCase.known}] ${testCase.name} — remove \`known\` if this passes`
            : testCase.name;
        const register = testCase.known ? it.fails : it;
        register(title, () => {
            const outcome = outcomes[index];
            if (testCase.contract === MisuseContract.Unspecified) {
                expect(outcome).toHaveProperty('threw');
                return;
            }
            if (testCase.contract === MisuseContract.MustThrow) {
                expect(outcome.threw, outcome.error).toBe(true);
                return;
            }
            expect(outcome.threw, outcome.error).toBe(false);
            expect(testCase.verify?.(outcome.value) ?? true).toBe(true);
        });
    }
});
