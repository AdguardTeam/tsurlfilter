import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { RuleConverter } from '../../src/converter';
import { HeaderRemovalRuleConverter } from '../../src/converter/cosmetic/header-removal';
import { RuleConversionError } from '../../src/errors/rule-conversion-error';

import { type ConversionErrorRow, type ConversionRow, expectConversionError } from './conversion-table';

const parser = new RuleParserPipeline();

/**
 * Rules which this converter leaves to the other cosmetic converters.
 */
const UNHANDLED_ROWS: ConversionRow[] = [
    // Leave non-header removal rules as is
    {
        actual: '##+js(foo)',
        expected: [
            '##+js(foo)',
        ],
        shouldConvert: false,
    },

    // Unparseable body - not a responseheader(...) rule, kept as-is
    // so that the main HTML filtering rule converter can handle it
    {
        actual: '$$script:contains((function(g,b,a,c,e,d))',
        expected: [
            '$$script:contains((function(g,b,a,c,e,d))',
        ],
        shouldConvert: false,
    },
];

const TO_ADG_ROWS: ConversionRow[] = [
    // No domain
    {
        actual: '##^responseheader(header-name)',
        expected: [
            '$removeheader=header-name',
        ],
    },
    {
        actual: '#@#^responseheader(header-name)',
        expected: [
            '@@$removeheader=header-name',
        ],
    },

    // Single domain
    {
        actual: 'example.com##^responseheader(header-name)',
        expected: [
            '||example.com^$removeheader=header-name',
        ],
    },
    {
        actual: 'example.com#@#^responseheader(header-name)',
        expected: [
            '@@||example.com^$removeheader=header-name',
        ],
    },

    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L192
    {
        actual: 'ya.ru##^responseheader(header-name)',
        expected: ['||ya.ru^$removeheader=header-name'],
    },
    {
        actual: 'ya.ru#@#^responseheader(header-name)',
        expected: ['@@||ya.ru^$removeheader=header-name'],
    },
];

const TO_ADG_ERRORS: ConversionErrorRow[] = [
    // TODO: Add support for multiple domains
    // Currently, we don't support multiple domains
    {
        actual: 'example.com,example.net,example.org##^responseheader(header-name)',
        error: 'Multiple domains are not supported yet',
    },
    {
        actual: 'example.com,example.net,example.org#@#^responseheader(header-name)',
        error: 'Multiple domains are not supported yet',
    },
];

describe('HeaderRemovalRuleConverter', () => {
    describe('rules with a `[$...]` modifier list (F-005)', () => {
        // A `$removeheader` network rule cannot carry cosmetic modifiers; the
        // converter must refuse instead of emitting a broader rule that loses
        // the `path` restriction or the modifier's own domain list.
        test.each([
            '[$path=/x]example.com##^responseheader(foo)',
            '[$path=/x,domain=a.com]example.com##^responseheader(foo)',
        ])('refuses to convert %s', (rule) => {
            const ast = parser.parse(rule, { parseHtmlFilteringRuleBodies: true });

            expect(() => HeaderRemovalRuleConverter.convertToAdg(ast)).toThrow(RuleConversionError);
            expect(() => HeaderRemovalRuleConverter.convertToAdg(ast)).toThrow(
                /modifier list are not supported/i,
            );
        });

        test('still converts a rule without a modifier list', () => {
            const ast = parser.parse('example.com##^responseheader(foo)', {
                parseHtmlFilteringRuleBodies: true,
            });

            expect(HeaderRemovalRuleConverter.convertToAdg(ast).result.map((node) => node)).toEqual([
                expect.objectContaining({ type: 'NetworkRule' }),
            ]);
        });
    });

    test.each(UNHANDLED_ROWS)("should leave '$actual' as is", (row) => {
        expect(row).toBeConvertedProperlyNew(HeaderRemovalRuleConverter, 'convertToAdg');
    });

    describe.each([
        ['HeaderRemovalRuleConverter', HeaderRemovalRuleConverter],
        ['RuleConverter', RuleConverter],
    ])('through %s', (_name, converter) => {
        test.each(TO_ADG_ROWS)("should convert '$actual' to '$expected'", (row) => {
            expect(row).toBeConvertedProperlyNew(converter, 'convertToAdg');
        });

        test.each(TO_ADG_ERRORS)("should throw '$error' on '$actual'", (row) => {
            expectConversionError(row, converter.convertToAdg);
        });
    });
});
