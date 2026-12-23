import { describe, expect, test } from 'vitest';

import { RawRuleConverter } from '../../src/converter/raw-rule';

import { type ConversionErrorRow, type ConversionRow } from './conversion-table';

/**
 * More declarations than `DEFAULT_MAX_DECLARATIONS` (16); the declaration
 * sub-parser signals the overflow via `ctx.status` instead of throwing.
 */
const OVERFLOW_DECLARATIONS = 'a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17';

/**
 * Builds a selector list with `count` comma-separated complex selectors.
 *
 * @param count Number of complex selectors.
 *
 * @returns Selector list text.
 */
const selectors = (count: number): string => Array.from({ length: count }, (_, i) => `div.c${i}`).join(', ');

/**
 * Rules which depend on the fixed parse options and the fallbacks of the raw
 * converter. The family tables cover the rule types, so only a few plain rules
 * are repeated here to check the wrapper.
 */
const ROWS: ConversionRow[] = [
    // leave as is
    {
        actual: '||example.org^',
        expected: ['||example.org^'],
        shouldConvert: false,
    },
    {
        actual: '||example.com^$third-party',
        expected: ['||example.com^$third-party'],
        shouldConvert: false,
    },
    // simple conversion
    {
        actual: '||example.com^$3p',
        expected: ['||example.com^$third-party'],
    },
    {
        actual: 'example.com##^script:has-text(foo)',
        expected: ['example.com$$script:contains(/foo/i)'],
    },
    {
        actual: 'example.com,~example.net##^div[custom_attr]',
        expected: ['example.com,~example.net$$div[custom_attr]'],
    },
    // multiple rules in the result
    {
        actual: 'example.com#$#abp-snippet1 arg0 arg1; abp-snippet2 arg0 arg1',
        expected: [
            "example.com#%#//scriptlet('abp-snippet1', 'arg0', 'arg1')",
            "example.com#%#//scriptlet('abp-snippet2', 'arg0', 'arg1')",
        ],
    },

    // uBO CSS injection conversion relies on the converter's fixed parse options
    // (CSS sub-parsing enabled), not on caller-supplied flags.
    {
        actual: 'example.com##h1:style(color: red)',
        expected: ['example.com#$#h1 { color: red }'],
    },

    // Regression: the strict CSS sub-parsers reject pseudo-elements, namespace
    // selectors, consecutive combinators and malformed declaration lists. Such
    // rules must fall back to raw CSS nodes and still convert, as the base
    // pipeline did, instead of throwing.
    {
        actual: 'example.com##h1::before:style(color:red)',
        expected: ['example.com#$#h1::before { color: red }'],
    },
    {
        actual: 'example.com##*::selection:style(background-color:#338FFF!important)',
        expected: ['example.com#$#*::selection { background-color: #338FFF !important }'],
    },
    {
        actual: 'example.com##h1:style(color red)',
        expected: ['example.com#$#h1 { color red }'],
    },
    {
        actual: 'example.com##h1:style(content: ";")',
        expected: ['example.com#$#h1 { content: ";" }'],
    },
    {
        actual: 'example.com##*|div:style(color:red)',
        expected: ['example.com#$#*|div { color: red }'],
    },
    {
        actual: 'example.com##div > > p:style(color:red)',
        expected: ['example.com#$#div > > p { color: red }'],
    },
    {
        actual: `example.com##h1:style(${OVERFLOW_DECLARATIONS})`,
        expected: [`example.com#$#h1 { ${OVERFLOW_DECLARATIONS} }`],
    },
    {
        actual: `example.com#$#h1 { ${OVERFLOW_DECLARATIONS} }`,
        expected: [`example.com#$#h1 { ${OVERFLOW_DECLARATIONS} }`],
        shouldConvert: false,
    },

    // The parser rejects bodies it cannot parse, but the converter keeps
    // AdGuard HTML filtering rules with special selectors as-is. The raw
    // converter must retry with raw HTML filtering bodies so this fallback
    // is reachable through the main conversion API.
    {
        actual: 'example.com$$div[tag-content="a"]x',
        expected: ['example.com$$div[tag-content="a"]x'],
        shouldConvert: false,
    },
    {
        actual: '$$div[tag-content = "a" ]x',
        expected: ['$$div[tag-content = "a" ]x'],
        shouldConvert: false,
    },

    // A length attribute above the PCRE2 limit is split
    {
        actual: '$$div[min-length="65536"]',
        expected: ['$$div:contains(/^(?=.{65535}.).*/s)'],
    },

    // `DEFAULT_MAX_COMPLEX` is 8, so nine entries overflow the fixed region and
    // the rule is kept as-is instead of throwing (D-16)
    {
        actual: `example.com,example.org$$${selectors(9)}`,
        expected: [`example.com,example.org$$${selectors(9)}`],
        shouldConvert: false,
    },
    {
        actual: `example.com,example.org##^${selectors(9)}`,
        expected: [`example.com,example.org##^${selectors(9)}`],
        shouldConvert: false,
    },
    {
        actual: `example.com,example.org##^${selectors(8)}:has-text(a)`,
        expected: [`example.com,example.org$$${selectors(8)}:contains(/a/i)`],
    },
];

const ERRORS: ConversionErrorRow[] = [
    // No special selector, so there is no fallback
    {
        actual: 'example.com$$div[class="hotword-container"]com^',
        error: 'Type selector is already set for the compound selector',
    },
];

describe('RawRuleConverter.convertToAdg', () => {
    test.each(ROWS)("should convert '$actual' to '$expected'", ({ actual, expected, shouldConvert = true }) => {
        const { result, isConverted } = RawRuleConverter.convertToAdg(actual);

        expect(isConverted).toBe(shouldConvert);
        expect(result).toEqual(expected);
    });

    test.each(ERRORS)("should throw '$error' on '$actual'", ({ actual, error }) => {
        expect(() => RawRuleConverter.convertToAdg(actual)).toThrowError(error);
    });

    test('converts consistently across many calls of the shared pipeline', () => {
        for (let i = 0; i < 1000; i += 1) {
            const r = RawRuleConverter.convertToAdg('example.com##+js(nano-setInterval-booster.js)');
            expect(r.isConverted).toBe(true);
            expect(r.result[0]).toContain('#%#//scriptlet');
        }
    });
});
