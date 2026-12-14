import { describe, expect, test } from 'vitest';

import { RawRuleConverter } from '../../src/converter/raw-rule';

/**
 * More declarations than `DEFAULT_MAX_DECLARATIONS` (16); the declaration
 * sub-parser signals the overflow via `ctx.status` instead of throwing.
 */
const OVERFLOW_DECLARATIONS = 'a:1;b:2;c:3;d:4;e:5;f:6;g:7;h:8;i:9;j:10;k:11;l:12;m:13;n:14;o:15;p:16;q:17';

describe('Raw rule converter wrapper should work correctly', () => {
    describe('should convert rules to ADG', () => {
        // Test some rules, no need to test all possible rule types here, since we already tested them in elsewhere.
        // In this test we just check that the wrapper works correctly.
        test.each([
            // leave as is
            {
                actual: '||example.com^$third-party',
                expected: [
                    '||example.com^$third-party',
                ],
                shouldConvert: false,
            },
            // simple conversion
            {
                actual: '||example.com^$3p',
                expected: [
                    '||example.com^$third-party',
                ],
            },
            {
                actual: 'example.com##^script:has-text(foo)',
                expected: [
                    'example.com$$script:contains(/foo/i)',
                ],
            },
            {
                actual: 'example.com,~example.net##^div[custom_attr]',
                expected: [
                    'example.com,~example.net$$div[custom_attr]',
                ],
            },
            // multiple rules in the result
            {
                actual: 'example.com#$#abp-snippet1 arg0 arg1; abp-snippet2 arg0 arg1',
                expected: [
                    "example.com#%#//scriptlet('abp-snippet1', 'arg0', 'arg1')",
                    "example.com#%#//scriptlet('abp-snippet2', 'arg0', 'arg1')",
                ],
            },
        ])('should convert \'$actual\' to \'$expected\'', ({ actual, expected, shouldConvert = true }) => {
            const converterFn = () => RawRuleConverter.convertToAdg(actual);

            expect(converterFn).not.toThrow();

            const conversionResult = converterFn();

            expect(conversionResult.isConverted).toBe(shouldConvert);
            expect(conversionResult.result).toEqual(expected);
        });
    });
});

describe('RawRuleConverter fixed detail level', () => {
    // uBO CSS injection conversion relies on the converter's fixed parse options
    // (CSS sub-parsing enabled), not on caller-supplied flags.
    test('converts a uBO CSS injection rule without caller-supplied flags', () => {
        const result = RawRuleConverter.convertToAdg('example.com##h1:style(color: red)');
        expect(result.isConverted).toBe(true);
        expect(result.result).toEqual(['example.com#$#h1 { color: red }']);
    });

    // Regression: the strict CSS sub-parsers reject pseudo-elements, namespace
    // selectors, consecutive combinators and malformed declaration lists. Such
    // rules must fall back to raw CSS nodes and still convert, as the base
    // pipeline did, instead of throwing.
    test.each([
        [
            'example.com##h1::before:style(color:red)',
            ['example.com#$#h1::before { color: red }'],
        ],
        [
            'example.com##*::selection:style(background-color:#338FFF!important)',
            ['example.com#$#*::selection { background-color: #338FFF !important }'],
        ],
        [
            'example.com##h1:style(color red)',
            ['example.com#$#h1 { color red }'],
        ],
        [
            'example.com##h1:style(content: ";")',
            ['example.com#$#h1 { content: ";" }'],
        ],
        [
            'example.com##*|div:style(color:red)',
            ['example.com#$#*|div { color: red }'],
        ],
        [
            'example.com##div > > p:style(color:red)',
            ['example.com#$#div > > p { color: red }'],
        ],
        [
            `example.com##h1:style(${OVERFLOW_DECLARATIONS})`,
            [`example.com#$#h1 { ${OVERFLOW_DECLARATIONS} }`],
        ],
    ])('falls back to raw CSS and converts %j', (rule, expected) => {
        expect(() => RawRuleConverter.convertToAdg(rule)).not.toThrow();

        const result = RawRuleConverter.convertToAdg(rule);

        expect(result.isConverted).toBe(true);
        expect(result.result).toEqual(expected);
    });

    test('does not throw for an ADG CSS injection rule with oversized declarations', () => {
        const rule = `example.com#$#h1 { ${OVERFLOW_DECLARATIONS} }`;
        expect(() => RawRuleConverter.convertToAdg(rule)).not.toThrow();
    });
});

describe('RawRuleConverter tolerant HTML filtering fallback', () => {
    // The parser rejects bodies it cannot parse, but the converter keeps
    // AdGuard HTML filtering rules with special selectors as-is. The raw
    // converter must retry with raw HTML filtering bodies so this fallback
    // is reachable through the main conversion API.
    test.each([
        'example.com$$div[tag-content="a"]x',
        '$$div[tag-content = "a" ]x',
    ])('keeps unparseable HTML filtering rule %j as-is', (rule) => {
        expect(() => RawRuleConverter.convertToAdg(rule)).not.toThrow();

        const result = RawRuleConverter.convertToAdg(rule);

        expect(result.isConverted).toBe(false);
        expect(result.result).toEqual([rule]);
    });

    test('still throws for unparseable rules without special selectors', () => {
        const rule = 'example.com$$div[class="hotword-container"]com^';

        expect(() => RawRuleConverter.convertToAdg(rule)).toThrowError(
            'Type selector is already set for the compound selector',
        );
    });
});

describe('RawRuleConverter HTML filtering length bounds', () => {
    test('splits a length attribute above the PCRE2 limit', () => {
        const result = RawRuleConverter.convertToAdg('$$div[min-length="65536"]');

        expect(result.isConverted).toBe(true);
        expect(result.result).toEqual(['$$div:contains(/^(?=.{65535}.).*/s)']);
    });
});

describe('RawRuleConverter shared pipeline', () => {
    test('converts consistently across many calls', () => {
        for (let i = 0; i < 1000; i += 1) {
            const r = RawRuleConverter.convertToAdg('example.com##+js(nano-setInterval-booster.js)');
            expect(r.isConverted).toBe(true);
            expect(r.result[0]).toContain('#%#//scriptlet');
        }
    });

    test('passthrough for already-adg rules', () => {
        const r = RawRuleConverter.convertToAdg('||example.org^');
        expect(r.isConverted).toBe(false);
        expect(r.result).toEqual(['||example.org^']);
    });
});

describe('RawRuleConverter selector-list capacity degradation (D-16)', () => {
    /**
     * Builds a selector list with `count` comma-separated complex selectors.
     *
     * @param count Number of complex selectors.
     *
     * @returns Selector list text.
     */
    const selectors = (count: number): string => Array.from(
        { length: count },
        (_, i) => `div.c${i}`,
    ).join(', ');

    // `DEFAULT_MAX_COMPLEX` is 8, so nine entries overflow the fixed region.
    test.each([
        ['AdGuard HTML filtering', (s: string) => `example.com,example.org$$${s}`],
        ['uBO HTML filtering', (s: string) => `example.com,example.org##^${s}`],
    ])('%s keeps the rule as-is instead of throwing', (_name, build) => {
        const rule = build(selectors(9));
        const result = RawRuleConverter.convertToAdg(rule);

        expect(result.isConverted).toBe(false);
        expect(result.result).toEqual([rule]);
    });

    test('a rule within the limit is still converted', () => {
        const rule = `example.com,example.org##^${selectors(8)}:has-text(a)`;
        const result = RawRuleConverter.convertToAdg(rule);

        expect(result.isConverted).toBe(true);
        expect(result.result).toEqual([`example.com,example.org$$${selectors(8)}:contains(/a/i)`]);
    });
});
