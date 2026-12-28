/**
 * @file Conversion table for cosmetic rules without a converter-specific body:
 * element hiding, CSS injection and cosmetic rule modifiers.
 */
/* eslint-disable max-len */
import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { RuleConverter } from '../../../src/converter/rule';
import { RuleConversionError } from '../../../src/errors/rule-conversion-error';
import { RuleGenerator } from '../../../src/generator';
import { type AnyCosmeticRule, type ElementHidingRule } from '../../../src/nodes';
import { SYNTAX_ABP, SYNTAX_UNKNOWN } from '../../../src/vocabulary/syntax-flags';
import { type ConversionErrorRow, type ConversionRow, expectConversionError } from '../conversion-table';

const TO_ADG_ROWS: ConversionRow[] = [
    // uBO cosmetic rule modifiers
    // Basic cases
    {
        actual: 'example.com##.foo:matches-path(/bar)',
        expected: [
            '[$path=/bar]example.com##.foo',
        ],
    },
    {
        actual: 'example.com##:matches-path(/bar).foo',
        expected: [
            '[$path=/bar]example.com##.foo',
        ],
    },
    // Extra space
    {
        actual: 'example.com##:matches-path(/bar) .foo',
        expected: [
            '[$path=/bar]example.com##.foo',
        ],
    },
    // Exception rule
    {
        actual: 'example.com#@#.foo:matches-path(/bar)',
        expected: [
            '[$path=/bar]example.com#@#.foo',
        ],
    },

    // Basic negation cases
    {
        actual: 'example.com##.foo:not(:matches-path(/a/))',
        expected: [
            '[$path=/^((?!a).)*$/]example.com##.foo',
        ],
    },
    {
        actual: 'example.com##.foo:not(:matches-path(/page))',
        expected: [
            '[$path=/^((?!\\/page).)*$/]example.com##.foo',
        ],
    },

    // Test cases from
    // https://github.com/AdguardTeam/tsurlfilter/blob/9b26e0b4a0e30b87690bc60f7cf377d112c3085c/packages/tsurlfilter/test/rules/rule-converter.test.ts
    {
        actual: 'ya.ru##:matches-path(/page)p',
        expected: [
            '[$path=/page]ya.ru##p',
        ],
    },
    {
        actual: 'ya.ru#@#:matches-path(/page)p',
        expected: [
            '[$path=/page]ya.ru#@#p',
        ],
    },
    {
        actual: 'ya.ru#@#p:matches-path(/page)',
        expected: [
            '[$path=/page]ya.ru#@#p',
        ],
    },
    {
        actual: String.raw`ya.ru##:matches-path(/\/(sub1|sub2)\/page\.html/)p`,
        expected: [
            String.raw`[$path=/\\/(sub1|sub2)\\/page\\.html/]ya.ru##p`,
        ],
    },
    {
        actual: String.raw`ya.ru##:not(:matches-path(/\/(sub1|sub2)\/page\.html/))p`,
        expected: [
            String.raw`[$path=/^((?!\\/(sub1|sub2)\\/page\\.html).)*$/]ya.ru##p`,
        ],
    },
    {
        actual: 'ya.ru##:not(:matches-path(/page))p',
        expected: [
            String.raw`[$path=/^((?!\/page).)*$/]ya.ru##p`,
        ],
    },
    {
        actual: 'ya.ru##p:not(:matches-path(/page))',
        expected: [
            String.raw`[$path=/^((?!\/page).)*$/]ya.ru##p`,
        ],
    },
    {
        actual: 'blog.livedoor.jp##:matches-path(/sexykpopidol) #containerWrap > #container > .blog-title-outer + #content.hfeed',
        expected: [
            '[$path=/sexykpopidol]blog.livedoor.jp###containerWrap > #container > .blog-title-outer + #content.hfeed',
        ],
    },
    {
        actual: String.raw`www.google.*##:not(:matches-path(/\/search\?q=.*?tbm=shop/)) #test`,
        expected: [
            String.raw`[$path=/^((?!\\/search\\?q=.*?tbm=shop).)*$/]www.google.*###test`,
        ],
    },
    {
        actual: String.raw`exapmle.com##:matches-path(/\/[a|b|,]\/page\.html/) #test`,
        expected: [
            String.raw`[$path=/\\/\[a|b|\,\]\\/page\\.html/]exapmle.com###test`,
        ],
    },
    {
        actual: 'example.com#@#:not(:matches-path(/page))h1:style(background-color: blue !important)',
        expected: [
            String.raw`[$path=/^((?!\/page).)*$/]example.com#@$#h1 { background-color: blue !important }`,
        ],
    },
    {
        actual: String.raw`example.org##:matches-path(/\/(sub1|sub2)\/page\.html/)p:has-text(/[\w\W]{30,}/):style(background: #ff0033 !important;)`,
        expected: [
            String.raw`[$path=/\\/(sub1|sub2)\\/page\\.html/]example.org#$?#p:contains(/[\w\W]{30,}/) { background: #ff0033 !important; }`,
        ],
    },
    // :style
    {
        actual: 'example.com##body[style="opacity: 0;"]:style(opacity: 1 !important;)',
        expected: [
            String.raw`example.com#$#body[style="opacity: 0;"] { opacity: 1 !important; }`,
        ],
    },
    {
        actual: 'example.com##*::selection:style(color:white!important;background:#0078d7!important;)',
        expected: [
            'example.com#$#*::selection { color:white!important;background:#0078d7!important; }',
        ],
    },
    {
        actual: 'example.com##.social::first-line:style(color: #0000 !important;)',
        expected: [
            'example.com#$#.social::first-line { color: #0000 !important; }',
        ],
    },
    {
        actual: 'example.*##html[style] > body [id][class] > script ~ [class]:not(empty):not(:last-of-type) article + article.post:style(display: none !important)',
        expected: [
            'example.*#$#html[style] > body [id][class] > script ~ [class]:not(empty):not(:last-of-type) article + article.post { display: none !important }',
        ],
    },

    // Path-in-domain syntax to $path modifier
    // Basic path in domain
    {
        actual: 'example.org/path##.ad',
        expected: ['[$path=/path]example.org##.ad'],
    },
    // The path `/`
    {
        actual: 'example.org/##.ad',
        expected: ['[$path=/]example.org##.ad'],
    },
    {
        actual: 'example.org/,example.com##.ad',
        expected: ['[$path=/]example.org##.ad', 'example.com##.ad'],
    },
    // Path with wildcards
    {
        actual: 'example.org/category/*/item##.ad',
        expected: ['[$path=/category/*/item]example.org##.ad'],
    },
    // Exception rule with path
    {
        actual: 'example.org/path#@#.ad',
        expected: ['[$path=/path]example.org#@#.ad'],
    },
    // Multiple domains with different paths - splits into multiple rules
    {
        actual: 'example.com/foo,example.org/bar##.ad',
        expected: [
            '[$path=/foo]example.com##.ad',
            '[$path=/bar]example.org##.ad',
        ],
    },
    // Mixed paths (some with, some without) - splits into multiple rules
    {
        actual: 'example.org/path,test.com##.ad',
        expected: [
            '[$path=/path]example.org##.ad',
            'test.com##.ad',
        ],
    },
    // Regex path and domain
    {
        actual: String.raw`/example\.org\/api\/v\d+/##.banner`,
        expected: [String.raw`[$path=/\/api\/v\d+/]/example\.org$/##.banner`],
    },
    {
        actual: String.raw`/site\d+\.com\/shop/##.promo`,
        expected: [String.raw`[$path=/\/shop/]/site\d+\.com$/##.promo`],
    },
    {
        actual: String.raw`/.*\.example\.org\/path/##.ad`,
        expected: [String.raw`[$path=/\/path/]/.*\.example\.org$/##.ad`],
    },
    {
        actual: String.raw`/example\.(org|net)\/api\/v\d+/##.banner`,
        expected: [String.raw`[$path=/\/api\/v\d+/]/example\.(org|net)$/##.banner`],
    },
    // Only the regular expressions of AdGuard apps have this syntax
    {
        actual: String.raw`/(?i)example\.org\/a++/##.ad`,
        expected: [String.raw`[$path=/\/a++/]/(?i)example\.org$/##.ad`],
    },
    // Only the regular expressions of the browser extension have this syntax
    {
        actual: String.raw`/example\.org\/[^]*a/##.ad`,
        expected: [String.raw`[$path=/\/[^]*a/]/example\.org$/##.ad`],
    },
    // The modifier removes a `\` before `[`, `]`, `,` and `\`
    {
        actual: String.raw`/example\.org\/a\[b\]\\c[\d]/##.ad`,
        expected: [String.raw`[$path=/\/a\x5Bb\x5D\x5Cc[\d]/]/example\.org$/##.ad`],
    },
    {
        actual: String.raw`/example\.org\/[^\[]/##.ad`,
        expected: [String.raw`[$path=/\/[^\x5B]/]/example\.org$/##.ad`],
    },
    {
        actual: String.raw`/example\.org\/a\\/##.ad`,
        expected: [String.raw`[$path=/\/a\x5C/]/example\.org$/##.ad`],
    },
    {
        actual: String.raw`/example\.org\/a{1\,2}/##.ad`,
        expected: [String.raw`[$path=/\/a{1\,2}/]/example\.org$/##.ad`],
    },
    {
        actual: String.raw`/example\.org\/a{1,2}b{3,4}/##.ad`,
        expected: [String.raw`[$path=/\/a{1\,2}b{3\,4}/]/example\.org$/##.ad`],
    },
    // Every comma in a regular expression of the domains gets a `\`
    {
        actual: String.raw`/a{1,2}b{3\,4}c{5,}\.org/,~/d{6,7}/,example.org##.ad:remove()`,
        expected: [String.raw`/a{1\,2}b{3\,4}c{5\,}\.org/,~/d{6\,7}/,example.org#$?#.ad { remove: true; }`],
    },
    {
        actual: String.raw`/a{1,2}\.org\/x/,/b{1,2}/##.ad`,
        expected: [
            String.raw`[$path=/\/x/]/a{1\,2}\.org$/##.ad`,
            String.raw`/b{1\,2}/##.ad`,
        ],
    },
    {
        actual: '/a{1,2}/##.ad',
        expected: [String.raw`/a{1\,2}/##.ad`],
    },
    {
        actual: '[$path=/id]/a{1,2}/#?#.ad:contains(ads)',
        expected: [String.raw`[$path=/id]/a{1\,2}/#?#.ad:contains(ads)`],
    },
    {
        actual: String.raw`/a{1\,2}/##.ad`,
        expected: [String.raw`/a{1\,2}/##.ad`],
        shouldConvert: false,
    },
    // The domain list removes only the second `\`
    {
        actual: String.raw`/example\.org\/a\\,b/##.ad`,
        expected: [String.raw`[$path=/\/a\,b/]/example\.org$/##.ad`],
    },
    // The modifier does not do it in a normal path
    {
        actual: String.raw`example.org/a\\b\,c##.ad`,
        expected: [String.raw`[$path=/a\\b\,c]example.org##.ad`],
    },
    // The closing slash is not the start of a path
    {
        actual: String.raw`/foo|example\.org\\/##.ad`,
        expected: [String.raw`/foo|example\.org\\/##.ad`],
        shouldConvert: false,
    },
    // Regex and regular domains mixed
    {
        actual: String.raw`example.com,/example\.org\/api\/v\d+/##h1`,
        expected: [
            String.raw`[$path=/\/api\/v\d+/]/example\.org$/##h1`,
            'example.com##h1',
        ],
    },
    // The path of a normal domain is not a regular expression
    {
        actual: 'example.com/a(b##.ad',
        expected: ['[$path=/a(b]example.com##.ad'],
    },
    // Path with special characters
    {
        actual: 'example.com/path-with_special.chars##.content',
        expected: ['[$path=/path-with_special.chars]example.com##.content'],
    },
    // Path with encoded characters
    {
        actual: 'example.com/path%20encoded##.sidebar',
        expected: ['[$path=/path%20encoded]example.com##.sidebar'],
    },
    // Path with many segments
    {
        actual: 'example.com/path/with/many/segments##.banner',
        expected: ['[$path=/path/with/many/segments]example.com##.banner'],
    },
    // Wildcard subdomain with path
    {
        actual: '*.example.com/api##.content',
        expected: ['[$path=/api]*.example.com##.content'],
    },
    // Wildcard TLD with path
    {
        actual: 'google.*/search##.sponsored',
        expected: ['[$path=/search]google.*##.sponsored'],
    },
    // Path with query string
    {
        actual: 'example.org/path?query##.ad',
        expected: ['[$path=/path?query]example.org##.ad'],
    },
    // Path with fragment
    {
        actual: 'example.org/path#anchor##.ad',
        expected: ['[$path=/path#anchor]example.org##.ad'],
    },
    // Path with id css selector
    {
        actual: 'example.org/path###id',
        expected: ['[$path=/path]example.org###id'],
    },
    // All domains have same path - single rule
    {
        actual: 'example.com/path,example.org/path##.ad',
        expected: ['[$path=/path]example.com,example.org##.ad'],
    },

    // A path without a domain applies to every domain
    {
        actual: 'example.com/path,example.org/path,/path##.ad',
        expected: ['[$path=/path]##.ad'],
    },

    // A single exception domain with a path is not converted
    {
        actual: '~example.com/path##.ad',
        expected: ['~example.com/path##.ad'],
        shouldConvert: false,
    },

    // uBO CSS injection rules
    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L121
    {
        actual: 'example.com##h1:style(background-color: blue !important)',
        expected: ['example.com#$#h1 { background-color: blue !important }'],
    },
    {
        actual: 'example.com#@#h1:style(background-color: blue !important)',
        expected: ['example.com#@$#h1 { background-color: blue !important }'],
    },
    {
        actual: 'example.org##p:has-text(/[\\w\\W]{30,}/):style(background: #ff0033 !important;)',
        expected: ['example.org#$?#p:contains(/[\\w\\W]{30,}/) { background: #ff0033 !important; }'],
    },

    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L170
    {
        actual: 'yourconroenews.com#@##siteNav:style(transform: none !important;)',
        expected: ['yourconroenews.com#@$##siteNav { transform: none !important; }'],
    },

    // :remove()
    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L177
    {
        actual: 'ekoteka.pl###popUpModal:remove()',
        expected: ['ekoteka.pl#$?##popUpModal { remove: true; }'],
    },
    {
        actual: 'aftonbladet.se##.jwplayer:has(.svp-sponsor-label):remove()',
        expected: ['aftonbladet.se#$?#.jwplayer:has(.svp-sponsor-label) { remove: true; }'],
    },
    {
        actual: 'example.org#?##case26:remove()',
        expected: ['example.org#$?##case26 { remove: true; }'],
    },
    {
        // A right parenthesis inside a single-quoted XPath literal must not close the pseudo-class
        actual: String.raw`example.com#?#div:xpath(//div[contains(text(),')')]):style(color:red)`,
        expected: [String.raw`example.com#$?#div:xpath(//div[contains(text(),')')]) { color:red }`],
    },

    // The :xpath() argument boundary of the previous handler is kept
    {
        // The XPath scan ends inside the apostrophe literal that the final quote
        // opens. The previous handler treated apostrophes as plain text, so the
        // `:style()` stays outside the argument and the rule converts as before.
        actual: String.raw`example.com#?#div:xpath(//div[contains(text(),\')]):style(content:'x')`,
        expected: [
            String.raw`example.com#$?#div:xpath(//div[contains(text(),\')]) { content:'x' }`,
        ],
    },
    {
        // The same boundary applies when the `:style()` value contains a
        // parenthesis between the quotes
        actual: String.raw`example.com#?#div:xpath(//div[contains(text(),\')]):style(content:')')`,
        expected: [
            String.raw`example.com#$?#div:xpath(//div[contains(text(),\')]) { content:')' }`,
        ],
    },

    // Pseudo elements
    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L217
    // single :before
    {
        actual: 'hotline.ua##.reset-scroll:before',
        expected: ['hotline.ua##.reset-scroll::before'],
    },
    // single :after
    {
        actual: 'hotline.ua##.reset-scroll:after',
        expected: ['hotline.ua##.reset-scroll::after'],
    },
    // multiple :before
    {
        actual: 'hotline.ua##.reset-scroll:before, .class:before',
        expected: ['hotline.ua##.reset-scroll::before, .class::before'],
    },
    // multiple :after
    {
        actual: 'hotline.ua##.reset-scroll:after, .class:after',
        expected: ['hotline.ua##.reset-scroll::after, .class::after'],
    },
    // CSS injection rules
    {
        actual: 'militaria.pl#$##layout-wrapper:before { height: 0 !important; }',
        expected: ['militaria.pl#$##layout-wrapper::before { height: 0 !important; }'],
    },
    {
        actual: 'militaria.pl#$##layout-wrapper:after { height: 0 !important; }',
        expected: ['militaria.pl#$##layout-wrapper::after { height: 0 !important; }'],
    },
    // do not add extra colon
    {
        actual: 'hotline.ua##.reset-scroll::before',
        expected: ['hotline.ua##.reset-scroll::before'],
        shouldConvert: false,
    },
    {
        actual: 'hotline.ua##.reset-scroll::after',
        expected: ['hotline.ua##.reset-scroll::after'],
        shouldConvert: false,
    },
    {
        actual: 'hotline.ua##.reset-scroll::before, .class::before',
        expected: ['hotline.ua##.reset-scroll::before, .class::before'],
        shouldConvert: false,
    },

    // ExtCss separator
    // change separator if selector contains an ExtCss element that
    // does not supported natively by any browser
    {
        actual: '##*:contains(foo)',
        expected: ['#?#*:contains(foo)'],
    },
    {
        actual: '#$#*:contains(foo) { display: none; }',
        expected: ['#$?#*:contains(foo) { display: none; }'],
    },
    // but does not change separator if ExtCss element may supported by some browsers
    {
        actual: '##*:has(foo)',
        expected: ['##*:has(foo)'],
        shouldConvert: false,
    },
    {
        actual: '#$#*:has(foo) { display: none; }',
        expected: ['#$#*:has(foo) { display: none; }'],
        shouldConvert: false,
    },
    // sometimes we need to force selecting by ExtCss engine, even if we do not have any ExtCss elements
    {
        actual: '#?#.banner',
        expected: ['#?#.banner'],
        shouldConvert: false,
    },
    // a forced ExtCss separator on an already-AdGuard rule must be preserved,
    // even when the selector has no recognized ExtCss pseudo-class
    {
        actual: '#$?#.banner { display: none; }',
        expected: ['#$?#.banner { display: none; }'],
        shouldConvert: false,
    },
    {
        actual: '##.banner { display: none; }',
        expected: ['#$#.banner { display: none; }'],
    },
    {
        actual: '##.banner { remove: true; }',
        expected: ['#$?#.banner { remove: true; }'],
    },
    // case without spaces in css pseudo property
    {
        actual: '##.banner {remove:true;}',
        expected: ['#$?#.banner { remove:true; }'],
    },
    {
        actual: '##div[foo="yay{"]',
        expected: ['##div[foo="yay{"]'],
        shouldConvert: false,
    },
    {
        actual: '##div[foo="yay{"][href="yay}"]',
        expected: ['##div[foo="yay{"][href="yay}"]'],
        shouldConvert: false,
    },

    // Legacy ExtCss
    {
        actual: '##[-ext-contains=foo]',
        expected: ['#?#:contains(foo)'],
    },
    {
        actual: '#?#[-ext-contains=foo]',
        expected: ['#?#:contains(foo)'],
    },
    {
        actual: '##[-ext-contains="foo"]',
        expected: ['#?#:contains(foo)'],
    },
    {
        actual: '#?#[-ext-contains="foo"]',
        expected: ['#?#:contains(foo)'],
    },

    // Cosmetic rules which stay as is
    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L206
    // Leave cosmetic rules as-is
    {
        actual: '##selector',
        expected: ['##selector'],
        shouldConvert: false,
    },
    // An extended pseudo-class in a comment does not count
    {
        actual: 'example.com##a /* :contains(b) */ c',
        expected: ['example.com##a /* :contains(b) */ c'],
        shouldConvert: false,
    },
    {
        actual: 'example.com##a /*:xpath(//b)',
        expected: ['example.com##a /*:xpath(//b)'],
        shouldConvert: false,
    },

    {
        actual: 'ferra.ru##div[data-render-state] + div[class^="jsx-"][class$=" undefined"]',
        expected: ['ferra.ru##div[data-render-state] + div[class^="jsx-"][class$=" undefined"]'],
        shouldConvert: false,
    },
    {
        actual: 'example.org#%#var str = /[class$=" undefined"]/; console.log(str);',
        expected: ['example.org#%#var str = /[class$=" undefined"]/; console.log(str);'],
        shouldConvert: false,
    },

    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L135
    {
        actual: 'csoonline.com,csswizardry.com##.ad',
        expected: ['csoonline.com,csswizardry.com##.ad'],
        shouldConvert: false,
    },

    // does not add unnecessary symbols while converting redirects
    {
        actual: 'intermarche.pl#%#document.cookie = "interapp_redirect=false; path=/;";',
        expected: ['intermarche.pl#%#document.cookie = "interapp_redirect=false; path=/;";'],
        shouldConvert: false,
    },

    // does not converts options in the cosmetic rules
    {
        actual: 'bitly.com,framestr.com,nytimes.com#@#.share-btn',
        expected: ['bitly.com,framestr.com,nytimes.com#@#.share-btn'],
        shouldConvert: false,
    },
    {
        actual: 'spiele-umsonst.de##.left > div.right[style$="1px;"]',
        expected: ['spiele-umsonst.de##.left > div.right[style$="1px;"]'],
        shouldConvert: false,
    },
];

const TO_ADG_ERRORS: ConversionErrorRow[] = [
    // The path is only a part of a group
    {
        actual: String.raw`/(example\.org\/x)/##.ad`,
        error: String.raw`Path of the regular expression cannot be separated: '/(example\.org\/x)/'`,
    },
    // The domain is a valid regular expression, the path is not
    {
        actual: String.raw`example.com,/example\.org\/x)/##.ad`,
        error: String.raw`Path of the regular expression cannot be separated: '/example\.org\/x)/'`,
    },
    // The path is a valid regular expression, the domain is not
    {
        actual: String.raw`/(example\.org\/x/##.ad`,
        error: String.raw`Path of the regular expression cannot be separated: '/(example\.org\/x/'`,
    },
    {
        actual: String.raw`/+example\.org\/x/##.ad`,
        error: String.raw`Path of the regular expression cannot be separated: '/+example\.org\/x/'`,
    },
    // The slash is in a character class, and the rest has syntax that is not in every regular expression engine
    {
        actual: String.raw`/(?<!www\.)example[.\/]org/##.ad`,
        error: String.raw`Path of the regular expression cannot be separated: '/(?<!www\.)example[.\/]org/'`,
    },
    {
        actual: String.raw`/(?i)example[.\/]org/##.ad`,
        error: String.raw`Path of the regular expression cannot be separated: '/(?i)example[.\/]org/'`,
    },
    {
        actual: String.raw`/^[a-z*+\/.]+$/##.ad`,
        error: String.raw`Path of the regular expression cannot be separated: '/^[a-z*+\/.]+$/'`,
    },
    // `\,` is a comma, so the quantifier is not valid
    {
        actual: String.raw`/example{2\,1}\/x/##.ad`,
        error: String.raw`Path of the regular expression cannot be separated: '/example{2\,1}\/x/'`,
    },
    {
        actual: 'example.com/foo,~example.org##.ad',
        error: 'Path-in-domain syntax cannot be used with exception domains',
    },
    {
        actual: 'example.com/,~example.org##.ad',
        error: 'Path-in-domain syntax cannot be used with exception domains',
    },
];

const TO_UBO_ROWS: ConversionRow[] = [
    // both the modifiers and the selectors are converted
    {
        actual: '[$path=/x]example.org#?#.ad:contains(a)',
        expected: ["example.org##:matches-path(/x) .ad:has-text('a')"],
    },
    // Cosmetic rule modifiers
    // [$path=....] modifier
    // No value
    {
        actual: '[$path]example.com##.foo',
        expected: [
            'example.com##:matches-path(/^/$/) .foo',
        ],
    },
    // Basic cases
    {
        actual: '[$path=/bar]example.com##.foo',
        expected: [
            'example.com##:matches-path(/bar) .foo',
        ],
    },
    // Exception rule
    {
        actual: '[$path=/bar]example.com#@#.foo',
        expected: [
            'example.com#@#:matches-path(/bar) .foo',
        ],
    },
    // Basic negation cases
    {
        actual: '[$path=/^((?!a).)*$/]example.com##.foo',
        expected: [
            'example.com##:not(:matches-path(/a/)) .foo',
        ],
    },
    {
        actual: '[$path=/^((?!\\/page).)*$/]example.com##.foo',
        expected: [
            String.raw`example.com##:not(:matches-path(/\/page/)) .foo`,
        ],
    },
    {
        actual: '[$path=/page]ya.ru##p',
        expected: [
            'ya.ru##:matches-path(/page) p',
        ],
    },
    {
        actual: '[$path=/page]ya.ru#@#p',
        expected: [
            'ya.ru#@#:matches-path(/page) p',
        ],
    },
    // The escapes that AdGuard modifier lists need are removed
    {
        actual: String.raw`[$path=/\\/\[a|b|\,\]\\/page\\.html/]example.com###test`,
        expected: [
            String.raw`example.com##:matches-path(/\/[a|b|,]\/page\.html/) #test`,
        ],
    },
    {
        actual: '[$path=/\\/(sub1|sub2)\\/page\\.html/]ya.ru##p',
        expected: [
            String.raw`ya.ru##:matches-path(/\/(sub1|sub2)\/page\.html/) p`,
        ],
    },
    {
        actual: '[$path=/^((?!\\/(sub1|sub2)\\/page\\.html).)*$/]ya.ru##p',
        expected: [
            String.raw`ya.ru##:not(:matches-path(/\/(sub1|sub2)\/page\.html/)) p`,
        ],
    },
    {
        actual: '[$path=/^((?!\\/page).)*$/]ya.ru##p',
        expected: [
            String.raw`ya.ru##:not(:matches-path(/\/page/)) p`,
        ],
    },
    {
        actual: '[$path=/sexykpopidol]blog.livedoor.jp###containerWrap > #container > .blog-title-outer + #content.hfeed',
        expected: [
            'blog.livedoor.jp##:matches-path(/sexykpopidol) #containerWrap > #container > .blog-title-outer + #content.hfeed',
        ],
    },
    {
        actual: '[$path=/^((?!\\/search\\?q=.*?tbm=shop).)*$/]www.google.*###test',
        expected: [
            String.raw`www.google.*##:not(:matches-path(/\/search\?q=.*?tbm=shop/)) #test`,
        ],
    },
    {
        actual: '[$path=/\\/[a|b|,]\\/page\\.html/]example.com###test',
        expected: [
            String.raw`example.com##:matches-path(/\/[a|b|,]\/page\.html/) #test`,
        ],
    },
    {
        actual: '[$path=/^((?!\\/page).)*$/]example.com#@$#h1 { background-color: blue !important }',
        expected: [
            String.raw`example.com#@#:not(:matches-path(/\/page/)) h1:style(background-color: blue !important)`,
        ],
    },
    {
        actual: String.raw`[$path=/q]example.*#$?#body.page_qQuestionRoute div#page > div[class]:first-child > div[class]:first-child > section[class*=" "] > div[class] + div > div:not(:has(> div[id^="content-control-"])):not(:has(a[class])) { height: 0 !important; }`,
        expected: [
            String.raw`example.*##:matches-path(/q) body.page_qQuestionRoute div#page > div[class]:first-child > div[class]:first-child > section[class*=" "] > div[class] + div > div:not(:has(> div[id^="content-control-"])):not(:has(a[class])):style(height: 0 !important;)`,
        ],
    },
    {
        actual: String.raw`[$path=/\/(sub1|sub2)\/page\.html/]example.org#$?#p:contains(/[\w\W]{30,}/) { background: #ff0033 !important; }`,
        expected: [
            String.raw`example.org##:matches-path(/\/(sub1|sub2)\/page\.html/) p:contains(/[\w\W]{30,}/):style(background: #ff0033 !important;)`,
        ],
    },
    // [$domain=....] modifier
    {
        actual: '[$domain=example.com]##.textad',
        expected: [
            'example.com##.textad',
        ],
    },
    {
        actual: '[$domain=example.com]#@#.textad',
        expected: [
            'example.com#@#.textad',
        ],
    },
    {
        actual: '[$domain=example.com|example.org]###adblock',
        expected: [
            'example.com,example.org###adblock',
        ],
    },
    {
        actual: '[$domain=example.com|example.org]#@##adblock',
        expected: [
            'example.com,example.org#@##adblock',
        ],
    },
    // The commas in the regular expressions of the domains lose their `\`
    {
        actual: String.raw`/a{1\,2}b{3,4}/,~/c{5\,6}\,d{7\,}/,example.org/a\,b#$?#.ad { remove: true; }`,
        expected: [String.raw`/a{1,2}b{3,4}/,~/c{5,6},d{7,}/,example.org/a\,b##.ad:remove()`],
    },
    {
        actual: String.raw`/a{1\,2}/#%#//scriptlet('ubo-aopr', 'ads')`,
        expected: ['/a{1,2}/##+js(aopr, ads)'],
    },
    {
        actual: String.raw`[$domain=/a{1\,2}/|example.org]##.ad`,
        expected: ['/a{1,2}/,example.org##.ad'],
    },
    {
        actual: String.raw`/a{1\,2}/##.ad`,
        expected: ['/a{1,2}/##.ad'],
    },
    {
        actual: '/a{1,2}/##.ad',
        expected: ['/a{1,2}/##.ad'],
        shouldConvert: false,
    },
    {
        actual: String.raw`/a{1\,2}/##+js(aopr, ads)`,
        expected: [String.raw`/a{1\,2}/##+js(aopr, ads)`],
        shouldConvert: false,
    },
    // Without the `\`, uBlock Origin would read two domains
    {
        actual: String.raw`example.org/a\,b##.ad`,
        expected: [String.raw`example.org/a\,b##.ad`],
        shouldConvert: false,
    },
    // PIPE separator escaped for now because of issue with parser
    // https://github.com/AdguardTeam/tsurlfilter/issues/121
    {
        actual: '[$domain=/example.(com\\|org)/]##.banner',
        expected: [
            '/example.(com\\|org)/##.banner',
        ],
    },
    {
        actual: '[$domain=/example.(com\\|org)/|foo.com]##.banner',
        expected: [
            '/example.(com\\|org)/,foo.com##.banner',
        ],
    },
    {
        actual: '[$domain=/example.(com\\|org)/|foo.com]#@#.banner',
        expected: [
            '/example.(com\\|org)/,foo.com#@#.banner',
        ],
    },
    // A `$domain` value whose closing slash is escaped is kept
    // as-is: it is not a regexp literal
    {
        actual: String.raw`[$domain=/a\/]##.banner`,
        expected: [
            String.raw`/a\/##.banner`,
        ],
    },
    // The reverse `:matches-path()` conversion keeps the escaped
    // slash too, because the value is not a regexp literal
    {
        actual: String.raw`[$path=/a\/]example.com##.foo`,
        expected: [
            String.raw`example.com##:matches-path(/a\/) .foo`,
        ],
    },
    {
        actual: String.raw`[$domain=/^example\.org$/]#$#body > * > * > * > *:not(div)[id][class] ~ *:not(div)[id][class] { background: #e6e7e9 !important; }`,
        expected: [
            String.raw`/^example\.org$/##body > * > * > * > *:not(div)[id][class] ~ *:not(div)[id][class]:style(background: #e6e7e9 !important;)`,
        ],
    },
    {
        actual: String.raw`[$domain=/^example\.org$/]#$?#body > * > * > * > *:not(div)[id][class] ~ *:not(div)[id][class] > *:not(div)[class] article:matches-css(height: /^(148(?:\.\d{1,3})?|149(?:\.\d{1,3})?|150(?:\.0{1,3})?)px$/) { remove: true; }`,
        expected: [
            String.raw`/^example\.org$/##body > * > * > * > *:not(div)[id][class] ~ *:not(div)[id][class] > *:not(div)[class] article:matches-css(height: /^(148(?:\.\d{1,3})?|149(?:\.\d{1,3})?|150(?:\.0{1,3})?)px$/):remove()`,
        ],
    },
    // The escapes of a modifier value are removed, also in [$url=....]
    {
        actual: String.raw`[$domain=~/^ads\[0-9\]{1\,2}\\d\.example\.org$/|example.org]##.ad`,
        expected: [String.raw`~/^ads[0-9]{1,2}\d\.example\.org$/,example.org##.ad`],
    },
    {
        actual: String.raw`[$url=/ads\[0-9\]\.example\.org/]##.ad`,
        expected: [String.raw`/ads[0-9]\.example\.org/##.ad`],
    },
    // Without the escape, the comma of a path would divide the domain list
    {
        actual: String.raw`[$domain=example.com/a\,b|example.org]##.ad`,
        expected: [String.raw`example.com/a\,b,example.org##.ad`],
    },
    // A domain list without a modifier does not have these escapes
    {
        actual: String.raw`/ads\[0-9\]\.org/#?#.ad`,
        expected: [String.raw`/ads\[0-9\]\.org/##.ad`],
    },
    // [$url=....] modifier
    {
        actual: '[$url=||example.com/content/*]##div.textad',
        expected: [
            '/^(http|https|ws|wss)://([a-z0-9-_.]+\\.)?example\\.com\\/content\\/.*/##div.textad',
        ],
    },
    {
        actual: '[$url=|example.org]#@#h1',
        expected: [
            '/^example\\.org/#@#h1',
        ],
    },
    {
        actual: '[$url=|example.org|]#@#h1',
        expected: [
            '/^example\\.org$/#@#h1',
        ],
    },

    // ExtCss separator and CSS injection rules
    // change separator if selector contains an ExtCss element that
    // does not supported natively by any browser
    {
        actual: '#?#*:contains(foo)',
        expected: ["##*:has-text('foo')"],
    },
    {
        actual: '#$?#*:contains(foo) { display: none; }',
        expected: ['##*:contains(foo):style(display: none;)'],
    },
    // but does not change separator if ExtCss element may supported by some browsers
    {
        actual: '##*:has(foo)',
        expected: ['##*:has(foo)'],
        shouldConvert: false,
    },
    {
        actual: '#$#*:has(foo) { display: none; }',
        expected: ['##*:has(foo):style(display: none;)'],
    },
    // sometimes we need to force selecting by ExtCss engine, even if we do not have any ExtCss elements
    {
        actual: '#?#.banner',
        expected: ['##.banner'],
    },
    {
        actual: '#$#.banner { display: none; }',
        expected: ['##.banner:style(display: none;)'],
    },
    {
        actual: '#$?#.banner { remove: true; }',
        expected: ['##.banner:remove()'],
    },
    // case without spaces in css pseudo property
    {
        actual: '#$?#.banner {remove:true;}',
        expected: ['##.banner:remove()'],
    },
    // should not convert simple html hiding rules
    {
        actual: '##div[foo="yay{"]',
        expected: ['##div[foo="yay{"]'],
        shouldConvert: false,
    },
    {
        actual: '##div[foo="yay{"][href="yay}"]',
        expected: ['##div[foo="yay{"][href="yay}"]'],
        shouldConvert: false,
    },
    // should convert CSS injection rules properly
    {
        actual: 'example.org#$#body[style^="position: fixed"] { position: static !important; }',
        expected: ['example.org##body[style^="position: fixed"]:style(position: static !important;)'],
    },
    {
        actual: 'example.org#?#div:matches-css(before, content: /^Реклама/):matches-css(max-height:100px)',
        expected: [
            'example.org##div:matches-css(before, content: /^Реклама/):matches-css(max-height:100px)',
        ],
    },
    // should convert exception rules properly
    {
        actual: 'example.org#@$##siteNav { transform: none !important; }',
        expected: [
            'example.org#@##siteNav:style(transform: none !important;)',
        ],
    },
    {
        actual: 'example.*#@?#div[data-asin]:has(> div.sg-col > span[class*="widget=loom-desktop"])',
        expected: [
            'example.*#@#div[data-asin]:has(> div.sg-col > span[class*="widget=loom-desktop"])',
        ],
    },
];

/**
 * Rules which cannot be converted to uBlock Origin syntax.
 */
const TO_UBO_ERRORS: ConversionErrorRow[] = [
    // Both the modifier and the rule have domains
    ...[
        '[$domain=example.org]example.com##.ad',
        '[$domain=example.org]example.com#$#.ad { color: red; }',
        '[$domain=example.org,domain=example.com]##.ad',
        '[$url=/x/,domain=example.org]##.ad',
    ].map((actual) => ({ actual, error: 'The $domain modifier cannot be used with other domains in uBO' })),
    ...[
        '[$url=/category/*]example.com##.ad',
        '[$domain=example.org,url=/x/]##.ad',
    ].map((actual) => ({ actual, error: 'The $url modifier cannot be used with other domains in uBO' })),
    ...['[$domain]##.ad', '[$~domain=example.org]##.ad'].map((actual) => ({
        actual,
        error: 'The $domain modifier needs a value and cannot be negated',
    })),
    ...['[$url]##.ad', '[$~url=||example.org/x]##.ad'].map((actual) => ({
        actual,
        error: 'The $url modifier needs a value and cannot be negated',
    })),
];

describe('cosmetic rule conversion', () => {
    test.each([
        ['convertToAdg', '/a{1,2}/##.ad', '/a{1\\,2}/##.ad'],
        ['convertToUbo', '/a{1\\,2}/##.ad', '/a{1,2}/##.ad'],
    ] as const)('%s should convert the regexp domain of a node without a known syntax', (method, actual, expected) => {
        const rule = new RuleParserPipeline().parse(actual);
        rule.syntax = SYNTAX_UNKNOWN;

        expect(RuleConverter[method](rule).result.map(RuleGenerator.generate)).toEqual([expected]);
    });

    test.each(['convertToAdg', 'convertToUbo'] as const)(
        '%s should throw a conversion error on the modifiers of an Adblock Plus node',
        (method) => {
            // The parser gives this syntax only to snippets
            const rule = new RuleParserPipeline().parse('[$path=/x]example.org##.ad');
            rule.syntax = SYNTAX_ABP;

            expect(() => RuleConverter[method](rule))
                .toThrow(new RuleConversionError('ABP does not support cosmetic rule modifiers'));
        },
    );

    describe('convertToAdg', () => {
        test.each(TO_ADG_ROWS)("should give '$expected' for '$actual'", (row) => {
            expect(row).toBeConvertedProperly(RuleConverter, 'convertToAdg');
        });

        test.each(TO_ADG_ERRORS)("should throw '$error' on '$actual'", (row) => {
            expectConversionError(row, RuleConverter.convertToAdg);
        });

        test('should convert the path of a node without a known syntax', () => {
            const rule = new RuleParserPipeline().parse('example.org/x##.ad');
            rule.syntax = SYNTAX_UNKNOWN;

            expect(RuleConverter.convertToAdg(rule).result.map(RuleGenerator.generate)).toEqual([
                '[$path=/x]example.org##.ad',
            ]);
        });
    });

    describe('convertToUbo', () => {
        test.each(TO_UBO_ROWS)("should give '$expected' for '$actual'", (row) => {
            expect(row).toBeConvertedProperly(RuleConverter, 'convertToUbo');
        });

        test('should convert the modifiers of a node without a known syntax', () => {
            const rule = new RuleParserPipeline().parse('[$path=/x]example.org##.ad');
            rule.syntax = SYNTAX_UNKNOWN;
            const original = structuredClone(rule);
            const { result, isConverted } = RuleConverter.convertToUbo(rule);

            expect(isConverted).toBe(true);
            expect(result.map(RuleGenerator.generate)).toEqual(['example.org##:matches-path(/x) .ad']);
            expect(rule).toEqual(original);
            expect((result[0] as ElementHidingRule).body).not.toBe((rule as ElementHidingRule).body);
        });

        test.each(['[$foo=bar]##.ad', '[$foo=bar]#$#.ad { color: red; }'])(
            'should not share the unknown modifier of %s with the converted rule',
            (text) => {
                const rule = new RuleParserPipeline().parse(text) as AnyCosmeticRule;
                const [{ modifiers }] = RuleConverter.convertToUbo(rule).result as [AnyCosmeticRule];

                expect(modifiers).toEqual(rule.modifiers);
                expect(modifiers).not.toBe(rule.modifiers);
            },
        );

        test('should throw a conversion error on `$app`', () => {
            expectConversionError({
                actual: '[$app=com.example]example.org##.ad',
                error: 'The $app modifier is not supported by uBO',
            }, RuleConverter.convertToUbo);
        });

        test.each(TO_UBO_ERRORS)("should throw '$error' on '$actual'", (row) => {
            expectConversionError(row, RuleConverter.convertToUbo);
        });

        test.each(['##.ad', '#$#.ad { color: red; }', '$$div', "#%#//scriptlet('noeval')"])(
            'should keep the positions of the domains before %s',
            (body) => {
                const text = `[$domain=example.org|~a.example.org]${body}`;
                const node = new RuleParserPipeline().parse(text, { isLocIncluded: true });

                expect(RuleConverter.convertToUbo(node).result[0]).toMatchObject({
                    domains: {
                        separator: ',',
                        children: [
                            { value: 'example.org', start: 9, end: 20 },
                            { value: 'a.example.org', start: 22, end: 35 },
                        ],
                    },
                });
            },
        );

        test('should give the position of the $url value to the domains', () => {
            const node = new RuleParserPipeline().parse('[$url=/x/]##.ad', { isLocIncluded: true });

            expect(RuleConverter.convertToUbo(node).result[0]).toMatchObject({
                domains: { children: [{ start: 6, end: 9 }], start: 6, end: 9 },
            });
        });

        test.each(['[$domain=example.org]##.ad', '[$url=/x/]##.ad'])(
            'should give no positions to the domains of %s if the rule has none',
            (text) => {
                const node = new RuleParserPipeline().parse(text, { isLocIncluded: false });
                const [{ domains }] = RuleConverter.convertToUbo(node).result as [ElementHidingRule];

                for (const { start, end } of [domains, ...domains.children]) {
                    expect([start, end]).toEqual([undefined, undefined]);
                }
            },
        );
    });
});
