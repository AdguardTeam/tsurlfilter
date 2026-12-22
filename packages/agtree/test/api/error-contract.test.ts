import { describe, expect, it } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { parseDomainList, parseModifier } from '../../src/ast-utils/parsing';
import { CapacityOverflowError } from '../../src/errors/capacity-overflow-error';

/**
 * One current or planned error-code input.
 */
interface ErrorCodeInput {
    /**
     * Planned stable error code.
     */
    code: string;

    /**
     * Input that reaches the error.
     */
    input: string;

    /**
     * Current operation that reaches the error, when available.
     */
    run?: () => unknown;

    /**
     * Reason why a current operation is unavailable.
     */
    unavailableReason?: string;
}

const ERROR_CODE_INPUTS: ErrorCodeInput[] = [
    {
        code: 'MissingDelimiter',
        input: '||example.com^$',
        run: () => new RuleParserPipeline().parse('||example.com^$'),
    },
    {
        code: 'DialectNotAccepted',
        input: 'example.com##+js(set)',
        run: () => new RuleParserPipeline().parse('example.com##+js(set)', { parseUboSpecificRules: false }),
    },
    {
        code: 'UnexpectedText',
        input: 'script,image',
        run: () => parseModifier('script,image'),
    },
    {
        code: 'EmptyRule',
        input: '',
        unavailableReason: 'The per-kind network parser is owned by the v6 API task.',
    },
    {
        code: 'MissingCosmeticSeparator',
        input: 'example.com',
        unavailableReason: 'The per-kind cosmetic parser is owned by the v6 API task.',
    },
    {
        code: 'MissingCommentMarker',
        input: 'example.com',
        unavailableReason: 'The per-kind comment parser is owned by the v6 API task.',
    },
    {
        code: 'LineBreakInRule',
        input: '||a.example^\n||b.example^',
        run: () => new RuleParserPipeline().parse('||a.example^\n||b.example^'),
    },
    {
        code: 'EmptyValue',
        input: '||example.com^$domain=',
        run: () => new RuleParserPipeline().parse('||example.com^$domain='),
    },
    {
        code: 'EmptyPattern',
        input: '',
        unavailableReason: 'The per-kind network parser is owned by the v6 API task.',
    },
    {
        code: 'UnterminatedRegex',
        input: '/unterminated',
        run: () => parseDomainList('/unterminated'),
    },
    {
        code: 'InvalidFlags',
        input: 'replace=/a/b/1',
        run: () => parseModifier('replace=/a/b/1'),
    },
    {
        code: 'InvalidDomain',
        input: 'example.org ##.ad',
        run: () => new RuleParserPipeline().parse('example.org ##.ad'),
    },
    {
        code: 'InvalidPreprocessorExpression',
        input: '!#if 1',
        run: () => new RuleParserPipeline().parse('!#if 1'),
    },
    {
        code: 'LimitExceeded',
        input: '||example.com^',
        run: () => new RuleParserPipeline({ tokenCapacity: 1, grow: false }).parse('||example.com^'),
    },
];

describe('error-code contract', () => {
    it('covers every current and planned code with an input', () => {
        expect(new Set(ERROR_CODE_INPUTS.map((testCase) => testCase.code)).size).toBe(ERROR_CODE_INPUTS.length);
        expect(ERROR_CODE_INPUTS.every((testCase) => testCase.input !== undefined)).toBe(true);
    });

    for (const testCase of ERROR_CODE_INPUTS) {
        it.fails(`[v6-architecture] ${testCase.code} has a coded input — remove \`known\` if this passes`, () => {
            if (!testCase.run) {
                throw new Error(testCase.unavailableReason);
            }
            let thrown: unknown;
            try {
                testCase.run();
            } catch (error) {
                thrown = error;
            }
            expect(thrown, `input: ${JSON.stringify(testCase.input)}`).toMatchObject({ code: testCase.code });
        });
    }

    it.fails('[v6-architecture] ParserLimitError exposes limit, max, and actual — remove `known` if fixed', () => {
        const error = new CapacityOverflowError('tokens', 1025, 1024) as unknown as Record<string, unknown>;

        expect(error).toMatchObject({
            code: 'LimitExceeded',
            limit: 'tokens',
            max: 1024,
            actual: 1025,
        });
    });
});
