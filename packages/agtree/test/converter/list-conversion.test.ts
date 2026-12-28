/**
 * @file Shared list conversion fixture. Every row runs through the AST list
 * converter and the raw list converter.
 */
import { describe, expect, test } from 'vitest';

import { ProductCode } from '../../src/compatibility-tables';
import { FilterListConverter } from '../../src/converter/filter-list';
import { type FilterListConversionError } from '../../src/converter/filter-list-conversion-result';
import { RawFilterListConverter } from '../../src/converter/raw-filter-list';
import { FilterListPipeline } from '../../src/filter-list';
import { FilterListGenerator } from '../../src/generator/filter-list-generator';

/**
 * One list conversion.
 */
interface ListConversionRow {
    /**
     * Behavior covered by the row.
     */
    name: string;

    /**
     * List text to convert.
     */
    input: string;

    /**
     * Converted list text.
     */
    output: string;

    /**
     * Output of the AST converter when it differs from `output`. The list
     * generator writes LF line breaks, and the default parser options keep
     * declaration lists as they are written.
     */
    astOutput?: string;

    /**
     * Expected `isConverted` flag.
     */
    isConverted: boolean;

    /**
     * Whether strict mode rejects the list. Otherwise, strict mode gives the
     * same result as tolerant mode.
     */
    strictThrows?: boolean;

    /**
     * Errors which the raw converter records. Defaults to none.
     */
    errors?: FilterListConversionError[];
}

/**
 * Joins list lines with LF.
 *
 * @param lines List lines.
 *
 * @returns List text.
 */
const list = (...lines: string[]): string => lines.join('\n');

/**
 * Builds a selector list with `count` comma-separated complex selectors.
 *
 * @param count Number of complex selectors.
 *
 * @returns Selector list text.
 */
const selectors = (count: number): string => Array.from({ length: count }, (_, i) => `div.c${i}`).join(', ');

const METADATA = list(
    '! Title: Foo',
    '! Description: Bar',
    '! Expires: 1 day',
    '! Homepage: https://example.com',
    '! Version: 1',
    '! License: https://example.com/license',
);

/**
 * More declarations than `DEFAULT_MAX_DECLARATIONS` (16).
 */
const OVERFLOW_DECLARATIONS = 'a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17';

/**
 * HTML filtering rules with more selectors than the parser can record, and the message about them.
 */
const OVERFLOW_ADG_HTML_RULE = `example.com,example.org$$${selectors(9)}`;
const OVERFLOW_ADG_HTML_RULE_WITH_REGEXP = `/a{1,2}/$$${selectors(9)}`;
const OVERFLOW_UBO_HTML_RULE = `/a{1,2}/,example.org/page##^${selectors(9)}`;
const OVERFLOW_MESSAGE = 'Selector list exceeds maximum complex selector capacity — the rule was kept unchanged';

const ROWS: ListConversionRow[] = [
    {
        name: 'nothing to convert',
        input: list('||example.com^', '||example.org^'),
        output: list('||example.com^', '||example.org^'),
        isConverted: false,
    },
    {
        name: 'empty list',
        input: '',
        output: '',
        isConverted: false,
    },
    {
        name: 'list with metadata and nothing to convert',
        input: list(METADATA, '||example.com^$script'),
        output: list(METADATA, '||example.com^$script'),
        isConverted: false,
    },
    {
        // The family tables cover the rule types, so a few of them are enough here
        name: 'list with metadata and several rule types',
        input: list(
            METADATA,
            '||example.com^$script',
            '||googletagservices.com/test.js$domain=test.com,redirect=googletagservices_gpt.js',
            '||delivery.tf1.fr/pub$media,rewrite=abp-resource:blank-mp3,domain=tf1.fr',
            'example.com#$#abp-log arg0 arg1; abp-json-prune arg0 arg1',
            '##^script:has-text(ad)',
        ),
        output: list(
            METADATA,
            '||example.com^$script',
            '||googletagservices.com/test.js$domain=test.com,redirect=googletagservices-gpt',
            '||delivery.tf1.fr/pub$media,redirect=noopmp3-0.1s,domain=tf1.fr',
            "example.com#%#//scriptlet('abp-log', 'arg0', 'arg1')",
            "example.com#%#//scriptlet('abp-json-prune', 'arg0', 'arg1')",
            '$$script:contains(/ad/i)',
        ),
        isConverted: true,
    },
    {
        name: 'scriptlet rules',
        input: list('example.com##+js(nowoif)', 'example.com#$#log;json-prune'),
        output: list(
            "example.com#%#//scriptlet('ubo-nowoif')",
            "example.com#%#//scriptlet('abp-log')",
            "example.com#%#//scriptlet('abp-json-prune')",
        ),
        isConverted: true,
    },
    {
        name: 'CRLF and a multi-line expansion without a trailing newline',
        input: 'example.com##+js(nowoif)\r\nexample.com#$#log;json-prune',
        output: "example.com#%#//scriptlet('ubo-nowoif')\r\n"
            + "example.com#%#//scriptlet('abp-log')\n"
            + "example.com#%#//scriptlet('abp-json-prune')",
        astOutput: list(
            "example.com#%#//scriptlet('ubo-nowoif')",
            "example.com#%#//scriptlet('abp-log')",
            "example.com#%#//scriptlet('abp-json-prune')",
        ),
        isConverted: true,
    },
    {
        name: 'CRLF and a multi-line expansion with a trailing newline',
        input: 'example.com##+js(nowoif)\r\nexample.com#$#log;json-prune\r\n',
        output: "example.com#%#//scriptlet('ubo-nowoif')\r\n"
            + "example.com#%#//scriptlet('abp-log')\r\n"
            + "example.com#%#//scriptlet('abp-json-prune')\r\n",
        astOutput: list(
            "example.com#%#//scriptlet('ubo-nowoif')",
            "example.com#%#//scriptlet('abp-log')",
            "example.com#%#//scriptlet('abp-json-prune')",
            '',
        ),
        isConverted: true,
    },
    {
        name: 'equal rules with a multi-line expansion',
        input: list('example.com#$#log;json-prune', 'example.com#$#log;json-prune'),
        output: list(
            "example.com#%#//scriptlet('abp-log')",
            "example.com#%#//scriptlet('abp-json-prune')",
            "example.com#%#//scriptlet('abp-log')",
            "example.com#%#//scriptlet('abp-json-prune')",
        ),
        isConverted: true,
    },
    {
        name: 'mixed line breaks',
        input: '||a.com^\r\n||b.com^\n||c.com^',
        output: '||a.com^\r\n||b.com^\n||c.com^',
        astOutput: list('||a.com^', '||b.com^', '||c.com^'),
        isConverted: false,
    },
    {
        name: 'mixed rule kinds which stay as is',
        input: '||example.org^\nexample.com##.ad\nexample.com#@#.ad\n'
            + 'invalid rule syntax\n! comment\n'
            + '||track.com^$third-party,domain=a.com|~b.com\n',
        output: '||example.org^\nexample.com##.ad\nexample.com#@#.ad\n'
            + 'invalid rule syntax\n! comment\n'
            + '||track.com^$third-party,domain=a.com|~b.com\n',
        isConverted: false,
    },
    {
        // Regression: the `$` separator of the first rule must be detected even
        // though a line break (belonging to the next rule) follows `$3p`.
        name: 'modifier on a rule followed by another rule',
        input: list('||a^$3p', '||b^$script'),
        output: list('||a^$third-party', '||b^$script'),
        isConverted: true,
    },
    {
        name: 'rule which fails to convert',
        input: list('! Title: Foo', '##^body:has-text()', '||example.com^$3p'),
        output: list('! Title: Foo', '##^body:has-text()', '||example.com^$third-party'),
        isConverted: true,
        strictThrows: true,
        errors: [{
            rule: '##^body:has-text()',
            offset: 13,
            message: "Special pseudo-class selector 'has-text' requires an argument",
        }],
    },
    {
        name: 'rule which fails to parse',
        input: list('! Title: Foo', '##^body:has-text(', '||example.com^$3p'),
        output: list('! Title: Foo', '##^body:has-text(', '||example.com^$third-party'),
        isConverted: true,
        strictThrows: true,
        errors: [{
            rule: '##^body:has-text(',
            offset: 13,
            message: 'Missing ) in pseudo-class functional argument',
        }],
    },
    {
        name: 'unparseable HTML filtering rule with a special selector',
        input: 'example.com$$div[tag-content="a"]x',
        output: 'example.com$$div[tag-content="a"]x',
        isConverted: false,
    },
    {
        name: 'rules rejected by the strict CSS sub-parsers convert via raw CSS',
        input: list(
            'example.com##h1::before:style(color:red)',
            'example.com##*|div:style(color:red)',
            'example.com##div > > p:style(color:red)',
            'example.com##h1:style(color red)',
            'example.com##h1:style(color: red)',
        ),
        output: list(
            'example.com#$#h1::before { color: red }',
            'example.com#$#*|div { color: red }',
            'example.com#$#div > > p { color: red }',
            'example.com#$#h1 { color red }',
            'example.com#$#h1 { color: red }',
        ),
        astOutput: list(
            'example.com#$#h1::before { color:red }',
            'example.com#$#*|div { color:red }',
            'example.com#$#div > > p { color:red }',
            'example.com#$#h1 { color red }',
            'example.com#$#h1 { color: red }',
        ),
        isConverted: true,
    },
    {
        // The declaration sub-parser signals overflow via ctx.status instead of
        // throwing, so the rule must convert.
        name: 'declaration lists over the capacity limit convert via raw CSS',
        input: list(
            `example.com##h1:style(${OVERFLOW_DECLARATIONS})`,
            `example.com#$#h1 { ${OVERFLOW_DECLARATIONS} }`,
        ),
        output: list(
            `example.com#$#h1 { ${OVERFLOW_DECLARATIONS} }`,
            `example.com#$#h1 { ${OVERFLOW_DECLARATIONS} }`,
        ),
        isConverted: true,
    },
    {
        name: 'selector list over the capacity limit is kept and recorded (D-16)',
        input: list('||example.org^', OVERFLOW_ADG_HTML_RULE),
        output: list('||example.org^', OVERFLOW_ADG_HTML_RULE),
        isConverted: false,
        errors: [{ rule: OVERFLOW_ADG_HTML_RULE, offset: 15, message: OVERFLOW_MESSAGE }],
    },
    {
        name: 'the domains of a kept uBlock Origin rule are not converted',
        input: OVERFLOW_UBO_HTML_RULE,
        output: OVERFLOW_UBO_HTML_RULE,
        isConverted: false,
        errors: [{ rule: OVERFLOW_UBO_HTML_RULE, offset: 0, message: OVERFLOW_MESSAGE }],
    },
    {
        name: 'the domains of an AdGuard rule are converted without its selectors',
        input: OVERFLOW_ADG_HTML_RULE_WITH_REGEXP,
        output: `/a{1\\,2}/$$${selectors(9)}`,
        isConverted: true,
        errors: [{
            rule: OVERFLOW_ADG_HTML_RULE_WITH_REGEXP,
            offset: 0,
            message: 'Selector list exceeds maximum complex selector capacity — the selectors were kept unchanged',
        }],
    },
    {
        name: 'selector list within the capacity limit records no degradation',
        input: `example.com,example.org$$${selectors(8)}[tag-content="a"]`,
        output: `example.com,example.org$$${selectors(8)}:contains(a)`,
        isConverted: true,
    },
];

const listParser = new FilterListPipeline();

describe('list conversion to AdGuard', () => {
    test.each(ROWS)('FilterListConverter: $name', (row) => {
        const node = listParser.parse(row.input);
        const output = row.astOutput ?? row.output;
        const converted = FilterListConverter.convertToAdg(node);

        expect(FilterListGenerator.generate(converted.result)).toBe(output);
        expect(converted.isConverted).toBe(row.isConverted);

        if (row.isConverted) {
            expect(converted.result).not.toBe(node);
            expect(converted.result.children.filter((rule) => node.children.includes(rule))).toEqual([]);
        } else {
            expect(converted.result).toBe(node);
        }

        if (row.strictThrows) {
            expect(() => FilterListConverter.convertToAdg(node, false)).toThrow();
        } else {
            const strict = FilterListConverter.convertToAdg(node, false);
            expect(FilterListGenerator.generate(strict.result)).toBe(output);
        }
    });

    test.each(ROWS)('RawFilterListConverter: $name', (row) => {
        const result = RawFilterListConverter.convertToAdg(row.input);

        expect(result.converted).toBe(row.output);
        expect(result.isConverted).toBe(row.isConverted);
        expect(result.product).toBe(ProductCode.Adg);
        expect(result.errors).toEqual(row.errors ?? []);
        expect(result.getOriginalContent()).toBe(row.input);

        if (!row.isConverted) {
            expect(result.sourceMap).toEqual({ originals: [], conversions: {} });
        }

        if (row.strictThrows) {
            expect(() => RawFilterListConverter.convertToAdg(row.input, { tolerant: false })).toThrow();
        } else {
            const strict = RawFilterListConverter.convertToAdg(row.input, { tolerant: false });
            expect(strict.converted).toBe(row.output);
            expect(strict.isConverted).toBe(row.isConverted);
            expect(strict.errors).toEqual([]);
        }
    });
});
