/**
 * @file Conversion results that must be exact AdGuard rules or errors, for the
 * rule converter and the raw converters.
 */
import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../src/ast-builder/rule-parser';
import { CONVERTER_PARSE_OPTIONS } from '../../src/converter/parse-options';
import { RawFilterListConverter } from '../../src/converter/raw-filter-list';
import { RawRuleConverter } from '../../src/converter/raw-rule';
import { RuleConverter } from '../../src/converter/rule';
import { RuleConversionError } from '../../src/errors/rule-conversion-error';
import { RuleGenerator } from '../../src/generator';

const CONVERTED: [input: string, output: string][] = [
    // :matches-media()
    [
        'example.com##.ad:matches-media((min-width: 800px))',
        'example.com#$#@media (min-width: 800px) { .ad { display: none !important; } }',
    ],
    [
        'example.com#@#.ad:matches-media((min-width: 800px))',
        'example.com#@$#@media (min-width: 800px) { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:matches-media(print):matches-path(/a)',
        '[$path=/a]example.com#$#@media print { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:matches-media((min-width: 800px)):style(color: red !important;)',
        'example.com#$#@media (min-width: 800px) { .ad { color: red !important; } }',
    ],

    // Scriptlets
    ['example.com##+js(aopr, a):matches-path(/page)', "[$path=/page]example.com#%#//scriptlet('ubo-aopr', 'a')"],
    ["example.com##+js(set-constant, a, '')", "example.com#%#//scriptlet('ubo-set-constant', 'a', '')"],
    ['example.com##+js(nofab)', "example.com#%#//scriptlet('ubo-nofab')"],
    ['example.com##+js(google-ima)', "example.com#%#//scriptlet('ubo-google-ima')"],

    // Redirects
    ['||example.com^$script,redirect=noop-vast2.xml', '||example.com^$script,redirect=noopvast-2.0'],
    ['||example.com^$script,redirect=noop-vast3.xml', '||example.com^$script,redirect=noopvast-3.0'],
    ['||example.com^$script,redirect=noop-vast4.xml', '||example.com^$script,redirect=noopvast-4.0'],
    ['||example.com^$script,redirect=noop-vmap1.xml', '||example.com^$script,redirect=noopvmap-1.0'],
    ['||example.com^$script,redirect=google-ima-dai.js', '||example.com^$script,redirect=google-ima3-dai'],

    // Network modifiers
    ['||example.com^$3p,popunder', '||example.com^$third-party,popunder'],
    ['@@||example.com^$csp,inline-script', '@@||example.com^$csp'],

    // HTML filtering
    ['example.com##^script:has-text(x)', 'example.com$$script:contains(/x/i)'],
    ['example.com##^script:contains(x)', 'example.com$$script:contains(/x/i)'],
    ['example.com##^script:-abp-contains(x)', 'example.com$$script:contains(/x/i)'],
    ['example.com##^script:has-text("x")', 'example.com$$script:contains(/x/i)'],
    ['example.com##^script:has-text( x )', 'example.com$$script:contains(/ x /i)'],
    ['[$path=/x]a.com$$script[tag-content="x"]', '[$path=/x]a.com$$script:contains(x)'],

    // The selector is raw, the declarations are not
    ['example.com##::selection:style(color: red)', 'example.com#$#::selection { color: red }'],

    // Two equal domain lists
    ['||example.com^$domain=a.com,from=a.com', '||example.com^$domain=a.com'],

    // Extended CSS attributes
    ['example.com##div[-ext-abp-has=".ad"]', 'example.com#?#div:has(.ad)'],
    ['example.com##div[-ext-abp-contains="ad"]', 'example.com#?#div:contains(ad)'],
    ['example.com##div[-ext-abp-has=".a[-ext-abp-contains=b]"]', 'example.com#?#div:has(.a:contains(b))'],
    [
        String.raw`example.com##+js(aeld, , '\')`,
        String.raw`example.com#%#//scriptlet("ubo-aeld", "", "'\'")`,
    ],
];

const FAILED: string[] = [
    // Operators
    'example.com##.ad:not(:matches-media((min-width: 800px)))',
    'example.com##.ad:matches-media((min-width: 800px)):has-text(a)',
    'example.com##.ad:matches-media((min-width: 800px)):has-text(a):style(color: red)',
    'example.com##.ad:matches-media((min-width: 800px)):remove()',
    'example.com##.ad:watch-attr(class)',
    'example.com##.ad:others()',
    'example.com##.ad:has(.a:others())',
    'example.com##^script:others()',
    'example.com##.ad:style()',
    'example.com##.ad:style(;)',
    'example.com##:style(color: red)',
    'example.com##:matches-path(/a)',

    // Scriptlets
    'example.com##+js(unknownname)',
    'example.com##+js()',
    'example.com#$#unknown-snippet a',
    'example.com#$#log a; unknown-snippet b',

    // Resources
    '||example.com^$script,redirect=outbrain-widget.js',
    '||example.com^$rewrite=abp-resource:unknown',
    '||example.com^$redirect=unknown',
    '||example.com^$redirect-rule=unknown:10',
    '@@||example.com^$redirect=unknown',

    // Network modifiers
    '||example.com^$~inline-script',
    '||example.com^$~inline-font',
    '||example.com^$~empty',
    '||example.com^$csp,inline-script',
    '||example.com^$domain=a.com,from=b.com',
    '||example.com^$domain=a.com,domain=b.com,css',

    // HTML filtering and header removal
    'example.org$$script[min-length="9000"][max-length="1000"]',
    'example.com##^script:has-text("x" y)',
    'example.com##^script:has-text(/a/):has-text(/b/i)',
    '~a.com##^responseheader(x)',
    'a.com/p##^responseheader(x)',
    '/a/##^responseheader(x)',

    // No output that AdGuard cannot parse
    "example.com#?#div:xpath(//div[contains(text(),')]):style(content:'x')",
];

describe('exact conversion to AdGuard', () => {
    test.each(CONVERTED)('converts %s', (input, output) => {
        expect(RawRuleConverter.convertToAdg(input)).toEqual({ result: [output], isConverted: true });
        expect(RawFilterListConverter.convertToAdg(input)).toMatchObject({ converted: output, errors: [] });
    });

    test.each(CONVERTED)('returns the nodes of the converted text for %s', (input) => {
        const parser = new RuleParserPipeline();
        const { result } = RuleConverter.convertToAdg(parser.parse(input, CONVERTER_PARSE_OPTIONS));

        for (const rule of result) {
            expect(rule).toStrictEqual(parser.parse(RuleGenerator.generate(rule), CONVERTER_PARSE_OPTIONS));
        }
    });

    test.each(FAILED)('rejects %s', (input) => {
        expect(() => RawRuleConverter.convertToAdg(input)).toThrow(RuleConversionError);
    });

    test.each(FAILED)('keeps the line and records the error for %s', (input) => {
        const list = `${input}\n||example.com^$3p`;

        expect(RawFilterListConverter.convertToAdg(list)).toMatchObject({
            converted: `${input}\n||example.com^$third-party`,
            errors: [{ rule: input, offset: 0 }],
        });
    });

    test('keeps a raw body raw', () => {
        const rule = new RuleParserPipeline().parse('example.com##.ad:has-text(a)');

        expect(RuleConverter.convertToAdg(rule).result).toMatchObject([
            { body: { selectorList: { type: 'Raw', value: '.ad:contains(a)' } } },
        ]);
    });
});
