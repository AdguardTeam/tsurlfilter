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
    [
        'example.com##.ad:not(:matches-media((min-width: 800px)))',
        'example.com#$#@media not (min-width: 800px) { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:not(:matches-media((min-width: 600px) and (max-width: 900px)))',
        'example.com#$#@media not ((min-width: 600px) and (max-width: 900px)) { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:not(:matches-media((hover) or (width >= 600px))):style(color: red)',
        'example.com#$#@media not ((hover) or (width >= 600px)) { .ad { color: red } }',
    ],
    // A media type
    [
        'example.com##.ad:not(:matches-media(print)):style(color: red)',
        'example.com#$#@media not print { .ad { color: red } }',
    ],
    [
        'example.com##.ad:not(:matches-media(screen and (min-width: 600px) and (hover)))',
        // eslint-disable-next-line max-len
        'example.com#$#@media not screen and (min-width: 600px) and (hover) { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:not(:matches-media(screen and not (hover)))',
        'example.com#$#@media not screen and not (hover) { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:not(:matches-media((-webkit-transform-3d)))',
        'example.com#$#@media not (-webkit-transform-3d) { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:not(:matches-media(not (hover)))',
        'example.com#$#@media not (not (hover)) { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:not(:matches-media(((hover) and (color)) or (width: calc(1px + 2px))))',
        // eslint-disable-next-line max-len
        'example.com#$#@media not (((hover) and (color)) or (width: calc(1px + 2px))) { .ad { display: none !important; } }',
    ],
    [
        'example.com##.ad:not(:matches-media(( hover ))):style(color: red)',
        'example.com#$#@media not ( hover ) { .ad { color: red } }',
    ],
    [
        'example.com##.ad:not(:matches-media(( (hover) and (color)))):style(color: red)',
        'example.com#$#@media not ( (hover) and (color)) { .ad { color: red } }',
    ],
    [
        'example.com##.ad:not(:matches-media((hover) AND (color) and (width: 1px))):style(color: red)',
        'example.com#$#@media not ((hover) AND (color) and (width: 1px)) { .ad { color: red } }',
    ],

    // :matches-path()
    ['example.com##.ad:matches-path(/foo-bar.html)', '[$path=/foo-bar.html]example.com##.ad'],
    ['example.com##.ad:matches-path(foo]bar)', String.raw`[$path=/foo\\x5Dbar/]example.com##.ad`],
    ['example.com##.ad:matches-path(/a,b)', String.raw`[$path=/\/a\,b/]example.com##.ad`],
    [
        'example.com##.ad:matches-path(/a[):has-text(/]/)',
        String.raw`[$path=/\/a\\x5B/]example.com#?#.ad:contains(/]/)`,
    ],
    ['example.com##.ad:matches-path(//)', String.raw`[$path=/\/\//]example.com##.ad`],
    ['example.com##.ad:matches-path(/a*b,c)', String.raw`[$path=/\/a\\*b\,c/]example.com##.ad`],
    ['example.com##.ad:matches-path("/a b")', '[$path=/a b]example.com##.ad'],
    ['example.com##.ad:matches-path(/abd/i)', '[$path=/abd/]example.com##.ad'],
    ['example.com##.ad:matches-path(/a/b)', '[$path=/a/b]example.com##.ad'],
    ['example.com##.ad:matches-path("")', '[$path=/^/]example.com##.ad'],
    ['example.com##.ad:matches-path(/ő)', '[$path=/%C5%91]example.com##.ad'],
    ['example.com##.ad:matches-path(/é/ő)', '[$path=/%C3%A9/%C5%91]example.com##.ad'],
    // AdGuard does not read these characters as a plain text
    ['example.com##.ad:matches-path(" a")', '[$path=/ a/]example.com##.ad'],
    ['example.com##.ad:matches-path("a ")', '[$path=/a /]example.com##.ad'],
    ['example.com##.ad:matches-path(*)', String.raw`[$path=/\\*/]example.com##.ad`],
    ['example.com##.ad:matches-path(^)', String.raw`[$path=/\\^/]example.com##.ad`],
    ['example.com##.ad:matches-path(|)', String.raw`[$path=/\\|/]example.com##.ad`],
    ['example.com##.ad:matches-path(//a)', '[$path=//a]example.com##.ad'],
    ['example.com##.ad:matches-path(a//)', '[$path=a//]example.com##.ad'],
    ['example.com##.ad:matches-path(/a]b/im)', String.raw`[$path=/a\]b/]example.com##.ad`],
    [
        String.raw`example.com##.ad:not(:matches-path(/^\/ab$/))`,
        String.raw`[$path=/^(?!.*(?:^\\/ab$))/]example.com##.ad`,
    ],
    ['example.com##.ad:not(:matches-path(a,b/))', String.raw`[$path=/^((?!a\,b\/).)*$/]example.com##.ad`],
    [String.raw`example.com##.ad:matches-path(a\\)`, String.raw`[$path=/a\\x5C\\x5C/]example.com##.ad`],
    [
        String.raw`example.com##.ad:matches-path(/[^\[]\]\\/)`,
        String.raw`[$path=/\[^\\x5B\]\\x5D\\x5C/]example.com##.ad`,
    ],
    ['example.com##.ad:not(:matches-path(a,b))', String.raw`[$path=/^((?!a\,b).)*$/]example.com##.ad`],

    // AdGuard modifiers on an HTML filtering rule of uBO
    ['[$path=/x]example.com##^script:contains(x)', '[$path=/x]example.com$$script:contains(/x/i)'],
    ['[$domain=example.com]##^div', '[$domain=example.com]$$div'],

    // Scriptlets
    ['example.com##+js(aopr, a):matches-path(/page)', "[$path=/page]example.com#%#//scriptlet('ubo-aopr', 'a')"],
    ["example.com##+js(set-constant, a, '')", "example.com#%#//scriptlet('ubo-set-constant', 'a', '')"],
    ['example.com##+js(nofab)', "example.com#%#//scriptlet('ubo-nofab')"],
    ['example.com##+js(log)', "example.com#%#//scriptlet('log')"],
    // uBlock Origin adds `.js` to the name
    ['example.com##+js(googletagservices_gpt)', "example.com#%#//scriptlet('googletagservices-gpt')"],
    ['example.com##+js(googletagservices_gpt.js)', "example.com#%#//scriptlet('googletagservices-gpt')"],
    // A quote after a backslash needs the other quotes
    [String.raw`example.com##+js(aeld, a\'b)`, String.raw`example.com#%#//scriptlet("ubo-aeld", "a\'b")`],
    [String.raw`example.com##+js(aeld, a\"b)`, String.raw`example.com#%#//scriptlet('ubo-aeld', 'a\"b')`],
    [String.raw`example.com##+js(aeld, a\\'b)`, String.raw`example.com#%#//scriptlet('ubo-aeld', 'a\\\'b')`],
    // In a regexp, `\'` and `'` are the same
    [String.raw`example.com##+js(aeld, /a\'b\"c/)`, String.raw`example.com#%#//scriptlet('ubo-aeld', '/a\'b\"c/')`],
    [
        String.raw`example.com##+js(aeld, a\'b, /c\"d/)`,
        String.raw`example.com#%#//scriptlet("ubo-aeld", "a\'b", "/c\"d/")`,
    ],
    [
        String.raw`example.com##+js(aeld, /a\'b/i, c\"d)`,
        String.raw`example.com#%#//scriptlet('ubo-aeld', '/a\'b/i', 'c\"d')`,
    ],
    // An even number of backslashes does not escape the quote after them
    [
        String.raw`example.com##+js(aeld, a\'b, c\\"d)`,
        String.raw`example.com#%#//scriptlet("ubo-aeld", "a\'b", "c\\\"d")`,
    ],
    [String.raw`example.com#$#log /a\'b/`, String.raw`example.com#%#//scriptlet("abp-log", "/a\'b/")`],
    // Adblock Plus reads `\ ` as a space in quotes too
    [String.raw`example.com#$#log "\ "`, "example.com#%#//scriptlet('abp-log', ' ')"],
    // In quotes, uBO does not read `\,` as a comma
    [String.raw`example.com##+js(aeld, 'a\,b')`, String.raw`example.com#%#//scriptlet('ubo-aeld', 'a\,b')`],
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
    ['@@||example.com^$csp,inline-script,css', '@@||example.com^$stylesheet,csp'],
    [
        '@@||example.com^$inline-font',
        // eslint-disable-next-line max-len
        "@@||example.com^$csp=font-src 'self' 'unsafe-eval' http: https: data: blob: mediastream: filesystem:",
    ],

    // Aliases of network modifiers
    ['||example.com^$~doc', '||example.com^$~document'],
    ['||example.com^$~css,~1p', '||example.com^$~stylesheet,third-party'],
    ['||example.com^$from=~a.com', '||example.com^$domain=~a.com'],
    ['||example.com^$_,3p,____', '||example.com^$_,third-party,____'],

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
    ['||example.com^$domain=a.com,domain=a.com,css', '||example.com^$domain=a.com,stylesheet'],

    // Extended CSS attributes
    ['example.com##div[-ext-abp-has=".ad"]', 'example.com#?#div:has(.ad)'],
    ['example.com##div[-ext-abp-contains="ad"]', 'example.com#?#div:contains(ad)'],
    ['example.com##div[-ext-contains=":has-text(a)"]', 'example.com#?#div:contains(:has-text(a))'],
    ['example.com##div[-ext-abp-has=".a[-ext-abp-contains=b]"]', 'example.com#?#div:has(.a:contains(b))'],
    [
        String.raw`example.com##+js(aeld, , '\')`,
        String.raw`example.com#%#//scriptlet("ubo-aeld", "", "'\'")`,
    ],
];

const FAILED: string[] = [
    // Operators
    'example.com##.ad:matches-media((min-width: 800px)):has-text(a)',
    'example.com##.ad:matches-media((min-width: 800px)):has-text(a):style(color: red)',
    'example.com##.ad:matches-media((min-width: 800px)):remove()',
    ...[
        'not print',
        'only screen',
        'layer',
        'screen and',
        'screen and print',
        'screen and (hover) or (color)',
        'screen and (hover), print',
        '(hover) and print',
        '(hover!)',
        '(1hover)',
        '(min-width: 600px), print',
        '(hover) and (color) or (width: 1px)',
        '(hover) (color)',
        '(hover)(color)',
        '((not (hover) and (color)))',
        '(hover: "a")',
        'screen and (1hover)',
        'screen and (hover) OR (color)',
        '(hover) and',
        'foo(hover)',
    ].flatMap((query) => [
        `example.com##.ad:not(:matches-media(${query}))`,
        `example.com##.ad:not(:matches-media(${query})):style(color: red)`,
    ]),
    'example.com##.ad:watch-attr(class)',
    'example.com##.ad:watch-attrs(class)',
    'example.com##.ad:others()',
    'example.com##.ad:Others()',
    'example.com##.ad:has(.a:others())',
    'example.com##^script:others()',
    'example.com##.ad:style()',
    'example.com##.ad:style(;)',
    'example.com##:style(color: red)',
    'example.com##:matches-path(/a)',
    // Not valid regexps, or a flag that AdGuard does not support
    String.raw`example.com##.ad:matches-path(/a\/)`,
    String.raw`example.com##.ad:not(:matches-path(/a\/))`,
    'example.com##.ad:matches-path(/a**/)',
    'example.com##.ad:matches-path(/a/ii)',
    'example.com##.ad:matches-path(/a/u)',
    'example.com##.ad:matches-path("/a"b)',
    'example.com##.ad:matches-path("/a)',
    // A uBO operator cannot be an AdGuard modifier
    '[$matches-media=(hover)]example.com##^div',

    // Scriptlets
    'example.com##+js(unknownname)',
    'example.com##+js()',
    String.raw`example.com##+js(aeld, , \)`,
    String.raw`example.com##+js(aeld, a\\\)`,
    String.raw`example.com##+js(aeld, a\'b\"c)`,
    String.raw`example.com##+js(aeld, a\'b, a\"c)`,
    // Not regexps
    String.raw`example.com##+js(aeld, a/\'b/, a\"c)`,
    String.raw`example.com##+js(aeld, /a\'b, a\"c)`,
    String.raw`example.com##+js(aeld, /a/\'b, a\"c)`,
    'example.com#$#unknown-snippet a',
    'example.com#$#log a; unknown-snippet b',
    'example.com#$#unknown-snippet b; log a',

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
    '||example.com^$~mp4',
    '||example.com^$csp,inline-script',
    '||example.com^$domain=a.com,from=b.com',
    '||example.com^$domain=a.com,domain=b.com,css',
    '||example.com^$domain=a.com,domain=b.com',
    '||example.com^$~from=example.org',
    '||example.com^$~ehide',
    '||example.com^$~ghide',
    '||example.com^$~shide',
    '||example.com^$~queryprune',

    // HTML filtering and header removal
    'example.org$$script[min-length="9000"][max-length="1000"]',
    'example.com$$script:-abp-contains()',
    'example.com##^script:has-text("x" y)',
    'example.com##^script:has-text(/a/):has-text(/b/i)',
    '~a.com##^responseheader(x)',
    'a.com/p##^responseheader(x)',
    '/a/##^responseheader(x)',

    // No output that AdGuard cannot parse
    "example.com#?#div:xpath(//div[contains(text(),')]):style(content:'x')",
];

/**
 * Rules that need no conversion.
 */
const UNCHANGED: string[] = [
    '||example.com^$noop',
    '||example.com^$_',
    '||example.com^$____,script',
    '||example.com^$matchcase',
    '||example.com^$urlskip',
    '||example.com^$urlskip=?url',
    '||example.com^$domain=a.com',
    '||example.com^$domain=a.com,domain=a.com',
    '127.0.0.1 example.com',
    '[$matches-media=(hover)]example.com##.ad',
    'example.com#$?#@media (min-width: 800px) { .ad:upward(2) { color: red } }',
    'example.com$$script:-abp-contains(a)',
];

/**
 * Converts a rule in one of the three ways.
 *
 * @param convert Returns the text of the converted rules or throws an error.
 *
 * @returns Text of the converted rules or the message of the error.
 */
const getOutcome = (convert: () => string): string => {
    try {
        return convert();
    } catch (error) {
        return (error as Error).message;
    }
};

describe('exact conversion to AdGuard', () => {
    test.each(UNCHANGED)('leaves %s as it is', (input) => {
        expect(RawRuleConverter.convertToAdg(input)).toEqual({ result: [input], isConverted: false });
    });

    // Backslashes and quotes at the end or in the middle of an argument
    const scriptletRules = ['', 'a'].flatMap((start) => ['\\', '\\\\', '\\\\\\'].flatMap((escapes) => {
        return ['', 'b', "'", "'b", '"', '"b', '`', ')'].flatMap((end) => ['', ', c'].map((next) => {
            return `example.com##+js(aeld, ${start}${escapes}${end}${next})`;
        }));
    }));

    test.each([...new Set([
        ...CONVERTED.map(([input]) => input),
        ...FAILED,
        ...UNCHANGED,
        ...scriptletRules,
    ])])('gives the same result with the node, rule and list converter for %s', (input) => {
        const raw = getOutcome(() => RawRuleConverter.convertToAdg(input).result.join('\n'));

        expect(getOutcome(() => {
            const { converted, errors } = RawFilterListConverter.convertToAdg(input);
            return errors[0]?.message ?? converted;
        })).toBe(raw);
        expect(getOutcome(() => {
            const rule = new RuleParserPipeline().parse(input, CONVERTER_PARSE_OPTIONS);
            return RuleConverter.convertToAdg(rule).result.map((node) => RuleGenerator.generate(node)).join('\n');
        })).toBe(raw);
    });

    test.each(["'", '"', '`'].flatMap((quote) => [0, 1, 2, 3, 4].map((count) => [quote, count] as const)))(
        'keeps the value of a scriptlet argument with %s after %i backslashes',
        (quote, count) => {
            const value = `a${'\\'.repeat(count)}${quote}b`;
            const rule = `example.com##+js(aeld, ${value}, c)`;
            const [output] = RawRuleConverter.convertToAdg(rule).result;

            for (const [text, name] of [[rule, 'aeld'], [output, 'ubo-aeld']]) {
                expect(new RuleParserPipeline().parse(text)).toMatchObject({
                    body: { children: [{ children: [{ value: name }, { value }, { value: 'c' }] }] },
                });
            }
        },
    );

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
