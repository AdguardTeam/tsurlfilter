import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { CommentRuleConverter } from '../../../src/converter/comment';
import { RuleConverter } from '../../../src/converter/rule';
import { type CommentRule } from '../../../src/nodes';
import { type ConversionRow } from '../conversion-table';

const parser = new RuleParserPipeline();

const TO_ADG_ROWS: ConversionRow[] = [
    // Leave non-affected comments as is
    {
        actual: '! This is a comment',
        expected: [
            '! This is a comment',
        ],
        shouldConvert: false,
    },
    {
        actual: '! Title: Foo',
        expected: [
            '! Title: Foo',
        ],
        shouldConvert: false,
    },
    {
        actual: '[Adblock Plus 2.0]',
        expected: [
            '[Adblock Plus 2.0]',
        ],
        shouldConvert: false,
    },
    {
        actual: '!#endif',
        expected: [
            '!#endif',
        ],
        shouldConvert: false,
    },
    {
        actual: '!+ NOT_OPTIMIZED',
        expected: [
            '!+ NOT_OPTIMIZED',
        ],
        shouldConvert: false,
    },

    // Should convert comments to AdGuard syntax
    // Note: no need to test ###selector here, because AGTree parses it as
    // a cosmetic rule, not a comment
    {
        actual: '#####',
        expected: [
            '! #####',
        ],
    },
    {
        actual: '# ubo syntax comment',
        expected: [
            '! # ubo syntax comment',
        ],
    },
    // Marker-to-text spacing must be preserved from AST metadata, not
    // inferred from content: `#comment` and `# comment` both expose the
    // text `comment` after the parser trims the marker whitespace.
    {
        actual: '#comment',
        expected: [
            '! #comment',
        ],
    },
    {
        actual: '# comment',
        expected: [
            '! # comment',
        ],
    },

    {
        actual: '! Comment',
        expected: ['! Comment'],
        shouldConvert: false,
    },
    // uBO-specific comment
    {
        actual: '# Comment',
        expected: ['! # Comment'],
    },

    {
        actual: '! ya.ru#@#^responseheader(header-name)',
        expected: ['! ya.ru#@#^responseheader(header-name)'],
        shouldConvert: false,
    },
];

describe('CommentRuleConverter', () => {
    describe.each([
        ['CommentRuleConverter', CommentRuleConverter],
        ['RuleConverter', RuleConverter],
    ])('convertToAdg through %s', (_name, converter) => {
        test.each(TO_ADG_ROWS)("should convert '$actual' to '$expected'", (row) => {
            expect(row).toBeConvertedProperlyNew(converter, 'convertToAdg');
        });
    });

    // TODO: We should implement these later
    test.each([
        'convertToUbo',
        'convertToAbp',
    ] as const)('%s is not implemented', (method) => {
        expect(() => CommentRuleConverter[method](
            parser.parse('! this is a comment') as CommentRule,
        )).toThrowError('Not implemented');
    });
});
