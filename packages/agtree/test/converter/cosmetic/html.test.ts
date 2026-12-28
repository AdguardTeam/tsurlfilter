import { describe, expect, test } from 'vitest';

import { RuleParserPipeline } from '../../../src/ast-builder/rule-parser';
import { createNodeConversionResult } from '../../../src/converter/base-interfaces/conversion-result';
import { ERROR_MESSAGES, HtmlRuleConverter } from '../../../src/converter/cosmetic/html';
import { RawFilterListConverter } from '../../../src/converter/raw-filter-list';
import { RawRuleConverter } from '../../../src/converter/raw-rule';
import { RuleConverter } from '../../../src/converter/rule';
import { AdblockSyntaxError } from '../../../src/errors/adblock-syntax-error';
import { NotImplementedError } from '../../../src/errors/not-implemented-error';
import { RuleGenerator } from '../../../src/generator';
import { type HtmlFilteringRule } from '../../../src/nodes';
import { SYNTAX_ABP, SYNTAX_ADG, SYNTAX_UBO } from '../../../src/vocabulary/syntax-flags';
import { type ConversionErrorRow, type ConversionRow, expectConversionError } from '../conversion-table';

const parser = new RuleParserPipeline();

const TO_ADG_ROWS: ConversionRow[] = [
    // ADG to ADG
    // complex selector without special simplex selectors
    {
        actual: '$$div[attr="value"] + span:nth-child(2) > a[href^="https"]:not(.className)',
        expected: ['$$div[attr="value"] + span:nth-child(2) > a[href^="https"]:not(.className)'],
        shouldConvert: false,
    },

    // AdGuard apps do not find the separator after another `$`, so the end of the domain has a lookahead
    {
        actual: String.raw`/example\.org\/x$/$$div`,
        expected: [String.raw`[$path=/\/x$/]/example\.org(?!.)/$$div`],
    },
    {
        actual: String.raw`/a$/,/example\.org$\/x/$@$div`,
        expected: [String.raw`[$path=/\/x/]/example\.org(?!.)/$@$div`, '/a(?!.)/$@$div'],
    },
    {
        actual: String.raw`/example\.org\/x/##^script:has-text(a)`,
        expected: [String.raw`[$path=/\/x/]/example\.org(?!.)/$$script:contains(/a/i)`],
    },
    {
        actual: String.raw`/^a{1,2}\.org$/,~/^(a$|[b]$|[c])/,example.org##^script:has-text(a)`,
        expected: [
            String.raw`/^a{1\,2}\.org(?!.)/,~/^(a(?!.)|[b](?!.)|[c])/,example.org$$script:contains(/a/i)`,
        ],
    },
    // `$` is a character
    {
        actual: String.raw`/a\$[$][^\]$]/$$div`,
        expected: [String.raw`/a\$[$][^\]$]/$$div`],
        shouldConvert: false,
    },

    // `[min-length]` special attribute selector
    {
        actual: '$$div[min-length="10"]',
        expected: ['$$div:contains(/^(?=.{10,}$).*/s)'],
    },

    // `[min-length]` special attribute selector - multiple usages (largest value selected)
    {
        actual: '$$div[min-length="10"][min-length="20"]',
        expected: ['$$div:contains(/^(?=.{20,}$).*/s)'],
    },

    // `[max-length]` special attribute selector
    {
        actual: '$$div[max-length="100"]',
        expected: ['$$div:contains(/^(?=.{0,100}$).*/s)'],
    },

    // `[max-length]` special attribute selector - multiple usages (smallest value selected)
    {
        actual: '$$div[max-length="100"][max-length="200"]',
        expected: ['$$div:contains(/^(?=.{0,100}$).*/s)'],
    },

    // `[min-length]` and `[max-length]` combined into a single :contains()
    {
        actual: '$$div[min-length="10"][max-length="100"]',
        expected: ['$$div:contains(/^(?=.{10,100}$).*/s)'],
    },

    // `[min-length]` and `[max-length]` combined - tag-content before length selectors
    {
        actual: '$$script[tag-content="text"][min-length="10000"][max-length="60000"]',
        expected: ['$$script:contains(text):contains(/^(?=.{10000,60000}$).*/s)'],
    },

    // `[min-length]` and `[max-length]` combined - tag-content after length selectors
    {
        actual: '$$script[tag-content="Flags."][min-length="20000"][max-length="60000"]',
        expected: ['$$script:contains(Flags.):contains(/^(?=.{20000,60000}$).*/s)'],
    },

    // `[min-length]` and `[max-length]` combined - max-length appears before min-length
    {
        actual: '$$script[max-length="60000"][min-length="20000"]',
        expected: ['$$script:contains(/^(?=.{20000,60000}$).*/s)'],
    },

    // `[min-length]` and `[max-length]` at the PCRE2 quantifier limit
    {
        actual: '$$div[min-length="65535"][max-length="65535"]',
        expected: ['$$div:contains(/^(?=.{65535,65535}$).*/s)'],
    },

    // `[min-length]` above the PCRE2 quantifier limit is split into a
    // fixed-count lookahead, so CoreLibs and tsurlfilter can both use it
    {
        actual: '$$div[min-length="65536"]',
        expected: ['$$div:contains(/^(?=.{65535}.).*/s)'],
    },

    // `[max-length]` above the PCRE2 quantifier limit is split into a
    // negative fixed-count lookahead
    {
        actual: '$$div[max-length="65536"]',
        expected: ['$$div:contains(/^(?!.{65535}.{2}).*/s)'],
    },

    // both bounds above the PCRE2 quantifier limit
    {
        actual: '$$div[min-length="65536"][max-length="150000"]',
        expected: ['$$div:contains(/^(?=.{65535}.)(?!(?:.{65535}){2}.{18931}).*/s)'],
    },

    // real-world rule with a length range above the PCRE2 limit:
    // the literal stays standalone, the length range is split
    {
        actual: '$$script[tag-content="omi-service"][min-length="20000"][max-length="150000"]',
        expected: [
            '$$script:contains(omi-service):contains(/^(?=.{20000})(?!(?:.{65535}){2}.{18931}).*/s)',
        ],
    },

    // a split length range inside a merged regex keeps the
    // split lookaheads in front of the glob lookahead
    {
        actual: '$$script[wildcard="*track*"][min-length="20000"][max-length="150000"]',
        expected: [
            '$$script:contains(/^(?=.{20000})(?!(?:.{65535}){2}.{18931})(?=.*track.*$).*/s)',
        ],
    },

    // `[tag-content]` with an unbalanced value + `[max-length]`: such a literal cannot
    // be emitted as a standalone `:contains()` chained before the length regex, because
    // CoreLibs' scanner would swallow the chain separator `:` into the unbalanced
    // argument - both constraints are merged into a single regex `:contains()`
    {
        actual: 'example.com$$script[tag-content="$(\'#alert\').on(\'click\'"][max-length="250"]',
        expected: [
            'example.com$$script:contains(/^(?=.{0,250}$)(?=.*\\$\\(\'#alert\'\\)\\.on\\(\'click\').*/s)',
        ],
    },

    // `[tag-content]` with an unbalanced value + `[min-length]` + `[max-length]`
    {
        actual: '$$div[tag-content=")"][min-length="2"][max-length="9"]',
        expected: ['$$div:contains(/^(?=.{2,9}$)(?=.*\\)).*/s)'],
    },

    // `[tag-content]` with a leading slash (regex-looking) value + `[max-length]`:
    // a leading `/` is also chain-unsafe, so the literal is merged into the regex
    {
        actual: '$$script[tag-content="/abc"][max-length="10"]',
        expected: ['$$script:contains(/^(?=.{0,10}$)(?=.*\\/abc).*/s)'],
    },

    // `[wildcard]` + `[max-length]`: only one regex `:contains()` is allowed, so the
    // glob and the length constraint are merged into a single regex
    {
        actual: 'example.com$$script[wildcard="*track*banner*"][max-length="22000"]',
        expected: [
            'example.com$$script:contains(/^(?=.{0,22000}$)(?=.*track.*banner.*$).*/s)',
        ],
    },

    // `[wildcard]` + `[min-length]` + `[max-length]`
    {
        actual: '$$script[wildcard="*adcashMacros*zoneSett*"][min-length="2000"][max-length="25000"]',
        expected: ['$$script:contains(/^(?=.{2000,25000}$)(?=.*adcashMacros.*zoneSett.*$).*/s)'],
    },

    // `[wildcard]` + chain-unsafe `[tag-content]` without length constraints
    {
        actual: '$$script[wildcard="*a/b*"][tag-content="x(y"]',
        expected: ['$$script:contains(/^(?=.*a\\/b.*$)(?=.*x\\(y).*/s)'],
    },

    // chain-safe `[tag-content]` + `[wildcard]` + `[min-length]`: the literal is
    // emitted standalone, while the glob and the length constraint are merged
    {
        actual: '$$script[tag-content="safe"][wildcard="*gl*b*"][min-length="1"]',
        expected: ['$$script:contains(safe):contains(/^(?=.{1,}$)(?=.*gl.*b.*$).*/s)'],
    },

    // special attributes on a leaf selector with combinators: the merged `:contains()`
    // is appended to the leaf selector, not to the whole selector
    {
        actual: 'example.net$$div > span[tag-content="kid("][max-length="9"]',
        expected: ['example.net$$div > span:contains(/^(?=.{0,9}$)(?=.*kid\\().*/s)'],
    },

    // special attributes on a non-leaf selector with combinators: the constraint
    // stays on the compound selector it belongs to, not on the descendant
    {
        actual: '$$div[tag-content="a"] > span',
        expected: ['$$div:contains(a) > span'],
    },
    {
        actual: '$$div[min-length="10"] > span',
        expected: ['$$div:contains(/^(?=.{10,}$).*/s) > span'],
    },
    {
        actual: '$$div[tag-content="a"] > span[tag-content="b"]',
        expected: ['$$div:contains(a) > span:contains(b)'],
    },

    // `[tag-content]` special attribute selector
    {
        actual: '$$div[tag-content="example"]',
        expected: ['$$div:contains(example)'],
    },

    // `[tag-content]` with a value that looks like a regexp literal: the value is a
    // literal substring, so it is emitted as an escaped regexp and stays literal
    {
        actual: '$$div[tag-content="/ads/"]',
        expected: [String.raw`$$div:contains(/\/ads\//)`],
    },

    // `[tag-content]` with a regexp-like value containing regexp specials: the
    // backslash is preserved and escaped together with the other special characters
    {
        actual: String.raw`$$div[tag-content="/a\d+/"]`,
        expected: [String.raw`$$div:contains(/\/a\\d\+\//)`],
    },

    // `[tag-content]` with a regexp-like value and a flag tail: the argument still
    // has the regexp literal shape, so it is escaped as well
    {
        actual: '$$div[tag-content="/ads/i"]',
        expected: [String.raw`$$div:contains(/\/ads\/i/)`],
    },

    // `[tag-content]` with an escaped backslash before the closing slash: the
    // backslash escapes the next backslash, not the slash, so the value still
    // has the regexp literal shape and is escaped as well
    {
        actual: String.raw`$$div[tag-content="/a\\/"]`,
        expected: [String.raw`$$div:contains(/\/a\\\\\//)`],
    },

    // `[tag-content]` with an escaped backslash inside a character class: the
    // `]` after it closes the class, so the value still has the regexp literal
    // shape and is escaped as well
    {
        actual: String.raw`$$div[tag-content="/a[\\]b/"]`,
        expected: [String.raw`$$div:contains(/\/a\[\\\\\]b\//)`],
    },

    // `[tag-content]` with a PCRE2-only regexp literal: `/a++/` is valid PCRE2
    // but invalid JavaScript, and CoreLibs compiles `:contains()` with PCRE2,
    // so the value must be escaped as well
    {
        actual: '$$div[tag-content="/a++/"]',
        expected: [String.raw`$$div:contains(/\/a\+\+\//)`],
    },

    // `[tag-content]` with a value that only CoreLibs reads as a regexp: it
    // takes the last slash as the delimiter and ignores escapes, so `/a\/` is
    // the invalid PCRE2 pattern `a\` and CoreLibs rejects the raw rule. The
    // escaped form matches the literal text instead
    {
        actual: String.raw`$$div[tag-content="/a\/"]`,
        expected: [String.raw`$$div:contains(/\/a\\\//)`],
    },

    // A slash inside an unterminated character class: a JavaScript literal
    // scanner finds no closing slash, while CoreLibs takes the last slash as
    // the delimiter and rejects the raw pattern `a[b`
    {
        actual: '$$div[tag-content="/a[b/"]',
        expected: [String.raw`$$div:contains(/\/a\[b\//)`],
    },

    // `///` is the regular expression `/` for CoreLibs, so the raw value would
    // match any text with a slash. The escaped form matches the literal `///`
    {
        actual: '$$div[tag-content="///"]',
        expected: [String.raw`$$div:contains(/\/\/\//)`],
    },

    // `[tag-content]` with a leading slash but no closing slash: not a normal
    // CoreLibs regexp, but CoreLibs does not match `/` followed only by
    // lowercase letters as literal text. The escaped form matches the
    // literal text instead
    {
        actual: '$$div[tag-content="/ads"]',
        expected: [String.raw`$$div:contains(/\/ads/)`],
    },

    // The same with two lowercase letters
    {
        actual: '$$div[tag-content="/ab"]',
        expected: [String.raw`$$div:contains(/\/ab/)`],
    },

    // A digit before the lowercase letters stops the flag stripping at a
    // non-slash character, so CoreLibs matches the raw value as literal text
    {
        actual: '$$div[tag-content="/1ab"]',
        expected: ['$$div:contains(/1ab)'],
    },

    // Stripping the trailing lowercase letter leaves an empty pattern, so
    // CoreLibs matches the raw value as literal text
    {
        actual: '$$div[tag-content="//a"]',
        expected: ['$$div:contains(//a)'],
    },

    // An uppercase flag is not stripped, and the last character is not a
    // slash, so CoreLibs matches the raw value as literal text
    {
        actual: '$$div[tag-content="/ads/I"]',
        expected: ['$$div:contains(/ads/I)'],
    },

    // `[tag-content]` with a plain value: the raw value is kept
    {
        actual: '$$div[tag-content="ads"]',
        expected: ['$$div:contains(ads)'],
    },

    // `[tag-content]` special attribute selector - multiple usages are merged into
    // a single regex `:contains()`, with each literal as a lookahead: CoreLibs allows
    // at most one literal `:contains()` per selector
    {
        actual: '$$div[tag-content="a"][tag-content="b"]',
        expected: ['$$div:contains(/^(?=.*a)(?=.*b).*/s)'],
    },

    // `[tag-content]` with a single-quoted value — the quotes are part of the
    // text to match and are emitted raw as literal characters
    // (CoreLibs parity: `:contains()` arguments are never unquoted)
    {
        actual: '$$script[tag-content="\'advert\'"]',
        expected: ['$$script:contains(\'advert\')'],
    },

    // `[tag-content]` with a double-quoted value — the literal quotes are
    // emitted raw as literal characters of the text to match
    // (CoreLibs parity: `:contains()` arguments are never unquoted)
    {
        actual: '$$script[tag-content=\'"advert"\']',
        expected: ['$$script:contains("advert")'],
    },

    // `[wildcard]` special attribute selector
    {
        actual: '$$div[wildcard="*example*"]',
        expected: ['$$div:contains(/^.*example.*$/s)'],
    },

    // `[wildcard]` special attribute selector - multiple usages are merged into
    // a single regex `:contains()`, with each glob as a lookahead: CoreLibs allows
    // at most one regex `:contains()` per selector
    {
        actual: '$$div[wildcard="*example*"][wildcard="*test*"]',
        expected: ['$$div:contains(/^(?=.*example.*$)(?=.*test.*$).*/s)'],
    },

    // `:contains()` special pseudo-class selector (leave as-is)
    {
        actual: '$$div:contains(example)',
        expected: ['$$div:contains(example)'],
        shouldConvert: false,
    },

    // `:contains()` special pseudo-class selector (leave as-is) - multiple usages
    {
        actual: '$$div:contains(a):contains(b)',
        expected: ['$$div:contains(a):contains(b)'],
        shouldConvert: false,
    },

    // `:contains()` special pseudo-class selector (leave as-is) - double quotes are handled
    {
        actual: '$$div:contains("example")',
        expected: ['$$div:contains("example")'],
        shouldConvert: false,
    },

    // `:contains()` special pseudo-class selector (leave as-is) - single quotes are handled
    {
        actual: "$$div:contains('example')",
        expected: ["$$div:contains('example')"],
        shouldConvert: false,
    },

    // `:contains()` special pseudo-class selector (leave as-is) - regexp are handled
    {
        actual: '$$div:contains(/ex.*ple/i)',
        expected: ['$$div:contains(/ex.*ple/i)'],
        shouldConvert: false,
    },

    // `:has-text()` special pseudo-class selector (uBlock alias, documented synonym of `:contains()`)
    // https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules--contains
    {
        actual: '$$div:has-text(example)',
        expected: ['$$div:contains(example)'],
    },

    // `:has-text()` special pseudo-class selector - regexp argument
    {
        actual: '$$div:has-text(/ex.*ple/i)',
        expected: ['$$div:contains(/ex.*ple/i)'],
    },

    // `[tag-content]` and `[wildcard]` special attribute selectors - mixed usage
    {
        actual: '$$div[tag-content="a"][wildcard="*example*"]',
        expected: ['$$div:contains(a):contains(/^.*example.*$/s)'],
    },

    // `[tag-content]` and `:contains()` special simple selectors - mixed usage:
    // pre-existing `:contains()` pseudo-classes keep their position, and the special
    // attribute pseudo-classes are appended after them
    {
        actual: '$$div[tag-content="a"]:contains(b)',
        expected: ['$$div:contains(b):contains(a)'],
    },

    // `[wildcard]` and `:contains()` special simple selectors - mixed usage
    {
        actual: '$$div[wildcard="*example*"]:contains(b)',
        expected: ['$$div:contains(b):contains(/^.*example.*$/s)'],
    },

    // `[tag-content]`, `[wildcard]` and `:contains()` special simple selectors - mixed usage
    {
        actual: '$$div[tag-content="a"][wildcard="*example*"]:contains(b)',
        expected: ['$$div:contains(b):contains(a):contains(/^.*example.*$/s)'],
    },

    // `[tag-content]` with `""` escaped double quotes - simple case
    {
        actual: '$$div[tag-content="a""b"]',
        expected: ['$$div:contains(a"b)'],
    },

    // `[tag-content]` with `""` escaped double quotes - multiple
    {
        actual: '$$script[tag-content="{""zone_id"":"""]',
        expected: ['$$script:contains({"zone_id":")'],
    },

    // `[tag-content]` with a single-quoted value: `""` is not an
    // escape outside double quotes, so both quotes stay literal
    {
        actual: '$$div[tag-content=\'x===""\']',
        expected: ['$$div:contains(x==="")'],
    },

    // A normal attribute selector with `""` next to a special
    // attribute selector must round-trip unchanged
    {
        actual: '$$div[data-x="a""b"][tag-content="c""d"]',
        expected: ['$$div[data-x="a""b"]:contains(c"d)'],
    },

    // `[wildcard]` with `""` escaped double quotes in a
    // double-quoted value
    {
        actual: '$$div[wildcard="*a""b*"]',
        expected: ['$$div:contains(/^.*a"b.*$/s)'],
    },

    // `[wildcard]` with `""` in a single-quoted value: both
    // quotes stay literal
    {
        actual: '$$div[wildcard=\'*a""b*\']',
        expected: ['$$div:contains(/^.*a""b.*$/s)'],
    },

    // A value that starts and ends with an escaped quote keeps
    // those quotes instead of losing them as an already
    // quoted value
    {
        actual: '$$div[data-x="""a"""][tag-content="c"]',
        expected: ['$$div[data-x="""a"""]:contains(c)'],
    },

    // The same for a single-quoted value with literal quotes
    {
        actual: '$$div[data-x=\'"a"\'][tag-content="c"]',
        expected: ['$$div[data-x="""a"""]:contains(c)'],
    },

    // Two `""` pairs: one decode pass leaves one pair, a
    // second pass would drop it as well
    {
        actual: '$$div[data-x="a""""b"]',
        expected: ['$$div[data-x="a""""b"]'],
        shouldConvert: false,
    },

    // `:contains()` with unbalanced parentheses in the argument — parsed
    // leniently (CoreLibs parity) and kept as-is, no quoting is inserted
    {
        actual: '$$script:contains((function(g,b,a,c,e,d))',
        expected: ['$$script:contains((function(g,b,a,c,e,d))'],
        shouldConvert: false,
    },

    // `:contains()` with an unterminated string in the argument — parsed
    // leniently (CoreLibs parity) and kept as-is, no quoting is inserted
    {
        actual: "$$div[style=\"display: none !important;\"]:contains('ed2k://)",
        expected: ["$$div[style=\"display: none !important;\"]:contains('ed2k://)"],
        shouldConvert: false,
    },

    // `[tag-content]` with a triple-quoted value (`""` doubling for
    // the quotes of the text to match) in a later attribute selector —
    // converted, the quoted literal is chain-unsafe, so it is merged
    // with `[max-length]` into a single regex `:contains()`
    {
        actual: 'example.net$$li[class="hasimage"][tag-content="""NativeAdHeadlineItemViewModel"""][max-length="2000"]',
        expected: [
            'example.net$$li[class="hasimage"]:contains(/^(?=.{0,2000}$)(?=.*"NativeAdHeadlineItemViewModel").*/s)',
        ],
    },

    // `:contains()` with a regexp containing square brackets — parsed
    // leniently (CoreLibs parity) and kept as-is, no quoting is inserted
    {
        actual: 'example.org$$script:contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)',
        expected: ['example.org$$script:contains(/window\\.open\\([^)]*\\);\\s*\\w+\\.focus/)'],
        shouldConvert: false,
    },

    // `:contains()` with unbalanced braces in the argument — parsed
    // leniently (CoreLibs parity) and kept as-is, no quoting is inserted
    {
        actual: '~example.org$$script:contains(||!navigator.platform){setTimeout(function () {w.location.href=url)',
        expected: ['~example.org$$script:contains(||!navigator.platform){setTimeout(function () {w.location.href=url)'],
        shouldConvert: false,
    },

    // `:has-text()` with unbalanced parentheses in the argument —
    // parsed leniently, converted to `:contains()` with the raw argument
    {
        actual: '$$script:has-text((function(g,b,a,c,e,d))',
        expected: ['$$script:contains((function(g,b,a,c,e,d))'],
    },

    // `:has-text()` preceded by a descendant combinator — parsed
    // leniently, converted to `:contains()` with the combinator
    // boundary preserved, so the pseudo-class applies to the
    // descendant, not to the compound selector before the space
    {
        actual: '$$div :has-text(/foo[)]/)',
        expected: ['$$div :contains(/foo[)]/)'],
    },

    // `:has-text()` argument with trailing whitespace — the
    // whitespace is part of the matched text, so it is kept
    {
        actual: '$$div:has-text(foo )',
        expected: ['$$div:contains(foo )'],
    },

    // `:has-text()` whitespace-only argument — the whitespace
    // is part of the matched text, so the argument is not empty
    {
        actual: '$$div:has-text( )',
        expected: ['$$div:contains( )'],
    },

    // `:has-text()` argument with an escaped closing parenthesis
    // — the trailing `\)` is an `Escaped` token, but its last
    // character closes the argument, as in CoreLibs
    {
        actual: String.raw`$$script:has-text(foo\)`,
        expected: [String.raw`$$script:contains(foo\)`],
    },

    // `:has-text()` as the whole body (empty prefix) — parsed
    // leniently and converted to `:contains()`
    {
        actual: '$$:has-text((function(g,b,a,c,e,d))',
        expected: ['$$:contains((function(g,b,a,c,e,d))'],
    },

    // `:has-text()` after a trailing explicit combinator — parsed
    // leniently, the combinator stays in front of the pseudo-class
    {
        actual: '$$div > :has-text((function(g,b,a,c,e,d))',
        expected: ['$$div > :contains((function(g,b,a,c,e,d))'],
    },

    // `:-abp-contains()` with unbalanced parentheses in the argument —
    // parsed leniently (CoreLibs parity) and kept as-is: the alias is
    // supported as-is, no quoting is inserted
    {
        actual: '$$script:-abp-contains((function(g,b,a,c,e,d))',
        expected: ['$$script:-abp-contains((function(g,b,a,c,e,d))'],
        shouldConvert: false,
    },

    // HTML filtering rule with an unbalanced `:contains()` argument —
    // parsed leniently (CoreLibs parity) and kept as-is by the main
    // HTML filtering rule converter
    {
        actual: '$$script:contains(eval(function(p,a,c,k,e,d))',
        expected: [
            '$$script:contains(eval(function(p,a,c,k,e,d))',
        ],
        shouldConvert: false,
    },

    // uBO to ADG
    // complex selector without special simplex selectors
    {
        actual: '##^div[attr="value"] + span:nth-child(2) > a[href^="https"]:not(.className)',
        expected: ['$$div[attr="value"] + span:nth-child(2) > a[href^="https"]:not(.className)'],
    },

    // `:min-text-length()` special pseudo-class selector: the
    // argument is a lower bound only, with no upper bound
    {
        actual: '##^div:min-text-length(10)',
        expected: ['$$div:contains(/^(?=.{10,}$).*/s)'],
    },

    // Multiple length constraints are merged and the largest one wins
    {
        actual: '##^div:min-text-length(10):min-text-length(20)',
        expected: ['$$div:contains(/^(?=[\\s\\S]{20,}$)/i)'],
    },
    {
        actual: '##^div:min-text-length(020):min-text-length(007)',
        expected: ['$$div:contains(/^(?=[\\s\\S]{20,}$)/i)'],
    },

    // `:min-text-length()` special pseudo-class selector - argument at the PCRE2 quantifier limit
    {
        actual: '##^div:min-text-length(65535)',
        expected: ['$$div:contains(/^(?=.{65535,}$).*/s)'],
    },

    // `:min-text-length()` special pseudo-class selector - argument above the
    // PCRE2 quantifier limit is split into a fixed-count lookahead
    {
        actual: '##^div:min-text-length(65536)',
        expected: ['$$div:contains(/^(?=.{65535}.).*/s)'],
    },
    {
        actual: '##^div:min-text-length(150000)',
        expected: ['$$div:contains(/^(?=(?:.{65535}){2}.{18930}).*/s)'],
    },
    {
        actual: '##^div:min-text-length(65535):min-text-length(65536)',
        expected: ['$$div:contains(/^(?=[\\s\\S]{65535}[\\s\\S])/i)'],
    },

    // Plain text is unquoted, escaped and matched case-insensitively
    {
        actual: '##^div:has-text(example)',
        expected: ['$$div:contains(/example/i)'],
    },
    {
        actual: '##^div:has-text("example")',
        expected: ['$$div:contains(/example/i)'],
    },
    {
        actual: "##^div:has-text('aDmC')",
        expected: ['$$div:contains(/aDmC/i)'],
    },
    {
        actual: '##^script:has-text("a.b*c")',
        expected: ['$$script:contains(/a\\.b\\*c/i)'],
    },
    {
        actual: '##^div:has-text("a/b")',
        expected: ['$$div:contains(/a\\/b/i)'],
    },
    {
        actual: '##^div:has-text("")',
        expected: ['$$div:contains(/^/i)'],
    },
    {
        actual: '##^div:has-text( "foo" )',
        expected: ['$$div:contains(/ "foo" /i)'],
    },
    {
        actual: '##^div:has-text("a\\\\b")',
        expected: ['$$div:contains(/a\\\\b/i)'],
    },
    {
        actual: '##^div:has-text("a\\"b")',
        expected: ['$$div:contains(/a"b/i)'],
    },

    // Chained constraints are merged into one CoreLibs-compatible regexp
    {
        actual: '##^div:has-text(a):has-text(b)',
        expected: ['$$div:contains(/^(?=[\\s\\S]*?a)(?=[\\s\\S]*?b)/i)'],
    },
    {
        actual: '##^div:has-text(a):has-text(/B/i)',
        expected: ['$$div:contains(/^(?=[\\s\\S]*?a)(?=[\\s\\S]*?(?:B))/i)'],
    },
    {
        actual: '##^div:has-text(ad):min-text-length(5)',
        expected: ['$$div:contains(/^(?=[\\s\\S]{5,}$)(?=[\\s\\S]*?ad)/i)'],
    },
    {
        actual: '##^div:contains(foo):has-text(bar)',
        expected: ['$$div:contains(/^(?=[\\s\\S]*?foo)(?=[\\s\\S]*?bar)/i)'],
    },
    {
        actual: '##^div:has-text(a) > span:has-text(b)',
        expected: ['$$div:contains(/a/i) > span:contains(/b/i)'],
    },

    // Regexp arguments retain their uBlock meaning
    {
        actual: '##^div:has-text(/ex.*ple/i)',
        expected: ['$$div:contains(/ex.*ple/i)'],
    },
    {
        actual: '##^div:has-text(/ads/g)',
        expected: ['$$div:contains(/\\/ads\\/g/i)'],
    },
    {
        actual: '##^div:has-text("/ex.*ple/i")',
        expected: ['$$div:contains(/ex.*ple/i)'],
    },

    // https://github.com/AdguardTeam/tsurlfilter/blob/7de315b85675ddafaa7457ee1b0c77ddc79f25f0/packages/tsurlfilter/test/rules/rule-converter.test.ts#L52
    {
        actual: 'example.com##^script:has-text(12313)',
        expected: ['example.com$$script:contains(/12313/i)'],
    },
    {
        actual: 'example.com##^script:has-text(console.log("doubles"))',
        expected: ['example.com$$script:contains(/console\\.log\\("doubles"\\)/i)'],
    },
    {
        actual: 'example.com##^script[data-test]:has-text(12313)',
        expected: ['example.com$$script[data-test]:contains(/12313/i)'],
    },
    {
        actual: 'example.com##^script[data-test="1"][data-test2="2"]:has-text(12313)',
        expected: ['example.com$$script[data-test="1"][data-test2="2"]:contains(/12313/i)'],
    },
    {
        actual: "example.com##^script:has-text(d.createElement('script'))",
        expected: ["example.com$$script:contains(/d\\.createElement\\('script'\\)/i)"],
    },
    {
        // A right parenthesis inside a single-quoted XPath literal must not close the pseudo-class
        actual: String.raw`example.com##^div:xpath(//div[contains(text(),')')])`,
        expected: [String.raw`example.com$$div:xpath(//div[contains(text(),')')])`],
    },
    {
        // XPath literals have no escapes, so a reverse solidus does not escape the closing quote
        actual: String.raw`example.com##^div:xpath(//div[@a="C:\"])`,
        expected: [String.raw`example.com$$div:xpath(//div[@a="C:\"])`],
    },

    // The :xpath() argument boundary of the previous handler is kept
    {
        // The previous handler ignored apostrophes, so a single-quoted literal
        // that never closes did not stop the rule from loading
        actual: String.raw`example.com##^div:xpath(//div[@a='x])`,
        expected: [String.raw`example.com$$div:xpath(//div[@a='x])`],
    },
    {
        // The XPath scan ends inside the literal opened by the last quote. The
        // previous handler treated the escaped `"` as plain text, so it closed
        // the literal at the next `"` and the rule keeps loading.
        actual: String.raw`example.com##^div:xpath(//div[@a="x\""])`,
        expected: [String.raw`example.com$$div:xpath(//div[@a="x\""])`],
    },

    // uBlock accepts `:-abp-contains()` only in `#?#` rules, but the converter reads it as `:contains()`
    {
        actual: '##^div:-abp-contains(example)',
        expected: ['$$div:contains(/example/i)'],
    },
];

/**
 * Bodies which the parser rejects with `parseHtmlFilteringRuleBodies`. The
 * converter keeps them as they are, so they need a raw body.
 */
const TO_ADG_RAW_BODY_ROWS: ConversionRow[] = [
    // Invalid selector with `[tag-content]` — kept as-is both with and
    // without whitespace around `=` (the marker check tolerates attribute
    // whitespace, so both spellings are treated alike)
    {
        actual: '$$div[tag-content="a"]x',
        expected: ['$$div[tag-content="a"]x'],
        shouldConvert: false,
    },
    {
        actual: '$$div[tag-content = "a" ]x',
        expected: ['$$div[tag-content = "a" ]x'],
        shouldConvert: false,
    },
];

const TO_ADG_ERRORS: ConversionErrorRow[] = [
    // ADG to ADG
    // invalid special attribute selector - value not provided
    {
        actual: '$$[tag-content]',
        error: "Special attribute selector 'tag-content' requires a value",
    },

    // invalid special attribute selector - invalid operator
    {
        actual: '$$[tag-content~="value"]',
        error: "Special attribute selector 'tag-content' has invalid operator '~='",
    },

    // invalid special attribute selector - flag provided
    {
        actual: '$$[tag-content="value" i]',
        error: "Special attribute selector 'tag-content' does not support flags",
    },

    // invalid special attribute selector - length value not number
    {
        actual: '$$[min-length="abc"]',
        error: "Value of special attribute selector 'min-length' must be an integer, got 'abc'",
    },

    // invalid special attribute selector - length value negative
    {
        actual: '$$[min-length="-1"]',
        error: "Value of special attribute selector 'min-length' must be a positive integer, got '-1'",
    },

    // invalid special pseudo-class selector - argument missing
    {
        actual: '$$:contains()',
        error: "Special pseudo-class selector 'contains' requires an argument",
    },

    // Parsing errors
    {
        actual: '##^[attr="value"]div',
        error: 'Type selector must be first in the compound selector',
        errorClass: AdblockSyntaxError,
    },

    // Parsing error without special selectors - must still be rejected
    {
        actual: 'example.com$$div[class="hotword-container"]com^',
        error: 'Type selector is already set for the compound selector',
        errorClass: AdblockSyntaxError,
    },

    // Parsing error with a `contains(` / `has-text(` substring inside
    // an attribute value (not a special pseudo-class selector) - must
    // still be rejected, i.e. the tolerant fallback must not be triggered
    {
        actual: 'example.com$$div[data-x="contains(foo',
        error: 'Unterminated string in attribute selector value',
        errorClass: AdblockSyntaxError,
    },
    {
        actual: 'example.com$$div[data-x="has-text(foo',
        error: 'Unterminated string in attribute selector value',
        errorClass: AdblockSyntaxError,
    },

    // Same as above, but with the full `:contains(` / `[tag-content=`
    // markers inside quoted attribute text — the marker scan skips
    // quoted text, so the fallback is not triggered
    {
        actual: 'example.com$$div[data-x=":contains(foo"]com',
        error: 'Type selector is already set for the compound selector',
        errorClass: AdblockSyntaxError,
    },
    {
        actual: 'example.com$$div[data-x="a[tag-content=b',
        error: 'Unterminated string in attribute selector value',
        errorClass: AdblockSyntaxError,
    },

    // The repaired body parses successfully, but the conversion
    // rejects the mixed uBO pseudo-class — the error must surface
    // instead of being hidden by the tolerant fallback
    {
        actual: '$$div:min-text-length(5):contains(eval(function(p,a,c)',
        error: 'Invalid HTML filtering rule: Mixed AdGuard and uBlock syntax',
    },

    // Same for invalid length values: they must surface
    // instead of being hidden by the tolerant fallback
    {
        actual: '$$div[min-length="abc"]:contains((foo)',
        error: "Value of special attribute selector 'min-length' must be an integer, got 'abc'",
    },

    // invalid special pseudo-class selector - argument missing
    {
        actual: '$$div:-abp-contains()',
        error: "Special pseudo-class selector '-abp-contains' requires an argument",
    },

    // uBO to ADG
    // invalid special pseudo-class selector - argument missing
    {
        actual: '##^:has-text()',
        error: "Special pseudo-class selector 'has-text' requires an argument",
    },

    // invalid special pseudo-class selector - length value not number
    {
        actual: '##^:min-text-length(abc)',
        error: "Argument of special pseudo-class selector 'min-text-length' must be an integer, got 'abc'",
    },

    // uBlock accepts decimal digits only
    {
        actual: '##^:min-text-length(-1)',
        error: "Argument of special pseudo-class selector 'min-text-length' must be a positive integer, got '-1'",
    },
    {
        actual: '##^:min-text-length(1e2)',
        error: "Argument of special pseudo-class selector 'min-text-length' must be an integer, got '1e2'",
    },
    {
        actual: '##^div:has-text("foo"bar)',
        error: "Argument of special pseudo-class selector 'has-text' is not valid in uBlock Origin: '\"foo\"bar'",
    },

    // invalid simple selector - mixed syntax (AdGuard special attribute selector)
    {
        actual: '##^div[tag-content="example"]',
        error: 'Invalid HTML filtering rule: Mixed AdGuard and uBlock syntax',
    },

    {
        // A plain quotation mark that never closes is a typo, not a literal.
        // Neither the XPath scan nor the previous handler's scan finds the
        // closing parenthesis, so the rule must not load silently.
        actual: String.raw`example.com##^div:xpath(//div[@a="x])`,
        error: 'Missing ) in pseudo-class functional argument',
        errorClass: AdblockSyntaxError,
    },
];

const TO_UBO_ROWS: ConversionRow[] = [
    // complex selector without special simple selectors
    {
        actual: '$$div[attr="value"] + span:nth-child(2) > a[href^="https"]:not(.className)',
        expected: ['##^div[attr="value"] + span:nth-child(2) > a[href^="https"]:not(.className)'],
    },

    // `$domain` has the domains of the rule
    {
        actual: String.raw`[$domain=example.org|~a.example.org|/a{1\,2}\.org$/]$$div`,
        expected: [String.raw`example.org,~a.example.org,/a{1,2}\.org$/##^div`],
    },

    // A rule that cannot be converted keeps its domains
    {
        actual: String.raw`/a{1\,2}/$$div[tag-content="<b>"]`,
        expected: [String.raw`/a{1\,2}/$$div[tag-content="<b>"]`],
        shouldConvert: false,
    },

    // `[min-length]` special attribute selector
    {
        actual: '$$div[min-length="10"]',
        expected: ['##^div:min-text-length(10)'],
    },

    // `[min-length]` special attribute selector - multiple usages
    {
        actual: '$$div[min-length="10"][min-length="20"]',
        expected: ['##^div:min-text-length(10):min-text-length(20)'],
    },

    // uBlock accepts digits only, so the value is written without a space or a `+`
    {
        actual: '$$div[min-length=" 5"][min-length="+007"]',
        expected: ['##^div:min-text-length(5):min-text-length(7)'],
    },
    {
        actual: '$$div[min-length="99999999999999999999"]',
        expected: ['##^div:min-text-length(99999999999999999999)'],
    },

    // `[max-length]` special attribute selector (ignored during conversion)
    {
        actual: '$$div[max-length="100"]',
        expected: ['##^div'],
    },

    {
        actual: '$$div#x[max-length="100"]',
        expected: ['##^div#x'],
    },
    // `[max-length]` special attribute selector (ignored during conversion) - multiple usages
    {
        actual: '$$div[max-length="100"][max-length="200"]',
        expected: ['##^div'],
    },

    // `[min-length="0"]` and a `[wildcard]` with only `*` match every element, so they are ignored too
    {
        actual: '$$div[min-length=" +00"][min-length="1"]',
        expected: ['##^div:min-text-length(1)'],
    },
    {
        actual: '$$div[wildcard="*"] > [wildcard="**"][max-length="1"]',
        expected: ['##^div > *'],
    },
    // This `[wildcard]` has another character, so it is not ignored
    {
        actual: String.raw`$$script[wildcard="\*"]`,
        expected: [String.raw`##^script:has-text(/^\.*$/)`],
    },

    // A rule that already matches every element stays the same
    {
        actual: '$$*',
        expected: ['##^*'],
    },

    // A compound selector that has only `[max-length]` becomes `*`
    {
        actual: '$$div > [max-length="100"]',
        expected: ['##^div > *'],
    },
    {
        actual: '$$[max-length="100"] > div',
        expected: ['##^* > div'],
    },
    {
        actual: '$$div > [max-length="1"] > [max-length="2"] + span',
        expected: ['##^div > * > * + span'],
    },
    {
        actual: '$$.ad, div > *[max-length="1"]',
        expected: ['##^.ad, div > *'],
    },

    // `[tag-content]` special attribute selector - the escaped
    // literal is emitted as a case-sensitive regexp, because a
    // plain uBlock `:has-text()` argument is case-insensitive
    {
        actual: '$$div[tag-content="example"]',
        expected: ['##^div:has-text(/example/)'],
    },

    // `[tag-content]` special attribute selector - multiple usages
    {
        actual: '$$div[tag-content="a"][tag-content="b"]',
        expected: ['##^div:has-text(/a/):has-text(/b/)'],
    },

    // `[tag-content]` special attribute selector with regexp
    // metacharacters - they are escaped, so the text is matched
    // literally
    {
        actual: '$$script[tag-content="a(b)[c]{d}$e.f\\g"]',
        expected: ['##^script:has-text(/a\\(b\\)\\[c\\]\\{d\\}\\$e\\.f\\\\g/)'],
    },

    // `[tag-content]` value with HTML markup - uBlock `:has-text()`
    // matches `textContent`, so the markup cannot be found and the
    // rule is kept as-is
    {
        actual: '$$div[tag-content="<span>ads</span>"]',
        expected: ['$$div[tag-content="<span>ads</span>"]'],
        shouldConvert: false,
    },

    // `[tag-content]` value with an HTML character reference -
    // the reference stays encoded in `innerHTML` but is decoded
    // in `textContent`, so the rule is kept as-is
    {
        actual: '$$div[tag-content="&lt;span&gt;"]',
        expected: ['$$div[tag-content="&lt;span&gt;"]'],
        shouldConvert: false,
    },

    // other character reference forms are handled the same way
    {
        actual: '$$div[tag-content="Terms &amp; Conditions"]',
        expected: ['$$div[tag-content="Terms &amp; Conditions"]'],
        shouldConvert: false,
    },

    // a legacy named reference is decoded without the trailing
    // semicolon as well
    {
        actual: '$$div[tag-content="&copy 2024"]',
        expected: ['$$div[tag-content="&copy 2024"]'],
        shouldConvert: false,
    },

    // a numeric reference is decoded without the trailing
    // semicolon as well
    {
        actual: '$$div[tag-content="&#39"]',
        expected: ['$$div[tag-content="&#39"]'],
        shouldConvert: false,
    },

    // an ampersand changes the matching semantics on a non-raw
    // element: `innerHTML` serializes it as `&amp;`, while
    // `textContent` keeps it, so the rule is kept as-is
    {
        actual: '$$div[tag-content="AT&T"]',
        expected: ['$$div[tag-content="AT&T"]'],
        shouldConvert: false,
    },

    // an unknown named reference contains a bare `&` as well
    {
        actual: '$$div[tag-content="&foo;"]',
        expected: ['$$div[tag-content="&foo;"]'],
        shouldConvert: false,
    },

    // `[tag-content]` value with an HTML character reference on
    // a raw text element - references are not decoded there, so
    // `innerHTML` equals `textContent` and the rule is convertible
    {
        actual: '$$script[tag-content="&lt;span&gt;"]',
        expected: ['##^script:has-text(/&lt;span&gt;/)'],
    },

    // the same for the AG-61477 regression case with `<div>`
    {
        actual: '$$script[tag-content="&lt;div&gt;"]',
        expected: ['##^script:has-text(/&lt;div&gt;/)'],
    },

    // `[tag-content]` value with HTML markup on a raw text element -
    // `innerHTML` equals `textContent` for `script`, so the value is
    // convertible
    {
        actual: '$$script[tag-content="document.write(\'<div>\')"]',
        expected: ['##^script:has-text(/document\\.write\\(\\x27<div>\\x27\\)/)'],
    },

    // the raw text element is the compound selector with the special
    // attribute, not necessarily the first one
    {
        actual: '$$div > script[tag-content="<div>"]',
        expected: ['##^div > script:has-text(/<div>/)'],
    },

    // a type selector followed by other simple selectors still
    // identifies the raw text element
    {
        actual: '$$script.ad[tag-content="<div>"]',
        expected: ['##^script.ad:has-text(/<div>/)'],
    },

    // HTML tag names are case-insensitive, so an uppercase type
    // selector also identifies a raw text element
    {
        actual: '$$SCRIPT[tag-content="<div>"]',
        expected: ['##^SCRIPT:has-text(/<div>/)'],
    },

    // HTML serialization writes the content of `iframe`, `xmp`,
    // `noembed`, `noframes` and `plaintext` literally as well,
    // so `innerHTML` equals `textContent` for them too
    {
        actual: '$$iframe[tag-content="<div>"]',
        expected: ['##^iframe:has-text(/<div>/)'],
    },
    {
        actual: '$$xmp[tag-content="<div>"]',
        expected: ['##^xmp:has-text(/<div>/)'],
    },
    {
        actual: '$$noembed[tag-content="<div>"]',
        expected: ['##^noembed:has-text(/<div>/)'],
    },
    {
        actual: '$$noframes[tag-content="<div>"]',
        expected: ['##^noframes:has-text(/<div>/)'],
    },
    {
        actual: '$$plaintext[tag-content="<div>"]',
        expected: ['##^plaintext:has-text(/<div>/)'],
    },

    // `noscript` is not in the literal text group: uBlock parses
    // the response with `DOMParser`, where scripting is disabled,
    // so `noscript` content is ordinary markup and its
    // `textContent` is not the literal source text
    {
        actual: '$$noscript[tag-content="<div>"]',
        expected: ['$$noscript[tag-content="<div>"]'],
        shouldConvert: false,
    },

    // the same holds for a character reference inside `noscript`
    {
        actual: '$$noscript[tag-content="&lt;div&gt;"]',
        expected: ['$$noscript[tag-content="&lt;div&gt;"]'],
        shouldConvert: false,
    },

    // `title` and `textarea` content is escaped during
    // serialization, so these elements are not in the literal
    // text group
    {
        actual: '$$textarea[tag-content="<div>"]',
        expected: ['$$textarea[tag-content="<div>"]'],
        shouldConvert: false,
    },

    // a compound selector without a type selector has an unknown
    // element type, so the markup fallback still applies
    {
        actual: '$$[tag-content="<span>ads</span>"]',
        expected: ['$$[tag-content="<span>ads</span>"]'],
        shouldConvert: false,
    },

    // `[wildcard]` special attribute selector - uBlock accepts only
    // the `i` flag, so `[\\s\\S]` replaces the dot-all dots
    {
        actual: '$$div[wildcard="*example*"]',
        expected: ['##^div:has-text(/^[\\s\\S]*example[\\s\\S]*$/)'],
    },

    // `[wildcard]` special attribute selector - multiple usages
    {
        actual: '$$div[wildcard="*example*"][wildcard="*test*"]',
        expected: [
            '##^div:has-text(/^[\\s\\S]*example[\\s\\S]*$/):has-text(/^[\\s\\S]*test[\\s\\S]*$/)',
        ],
    },

    // `[wildcard]` value with HTML markup - same limitation as
    // `[tag-content]`, the rule is kept as-is
    {
        actual: '$$div[wildcard="*<span>*"]',
        expected: ['$$div[wildcard="*<span>*"]'],
        shouldConvert: false,
    },

    // `[wildcard]` value with an HTML character reference - the
    // same limitation as `[tag-content]`
    {
        actual: '$$div[wildcard="*&amp;*"]',
        expected: ['$$div[wildcard="*&amp;*"]'],
        shouldConvert: false,
    },

    // a legacy named reference without the trailing semicolon
    // is decoded in `textContent` as well
    {
        actual: '$$div[wildcard="*&nbsp *"]',
        expected: ['$$div[wildcard="*&nbsp *"]'],
        shouldConvert: false,
    },

    // `[wildcard]` value with HTML markup on a raw text element -
    // `innerHTML` equals `textContent` for `style`, so the value is
    // convertible
    {
        actual: '$$style[wildcard="*<div>*"]',
        expected: ['##^style:has-text(/^[\\s\\S]*<div>[\\s\\S]*$/)'],
    },

    // the same for a character reference on `style`
    {
        actual: '$$style[wildcard="*&lt;div&gt;*"]',
        expected: ['##^style:has-text(/^[\\s\\S]*&lt;div&gt;[\\s\\S]*$/)'],
    },

    // the symmetric pair: `[tag-content]` markup on `style` and
    // `[wildcard]` markup on `script`
    {
        actual: '$$style[tag-content="<div>"]',
        expected: ['##^style:has-text(/<div>/)'],
    },
    {
        actual: '$$script[wildcard="*<div>*"]',
        expected: ['##^script:has-text(/^[\\s\\S]*<div>[\\s\\S]*$/)'],
    },

    // `:contains()` special pseudo-class selector
    {
        actual: '$$div:contains(example)',
        expected: ['##^div:has-text(example)'],
    },

    // `:contains()` special pseudo-class selector - multiple usages
    {
        actual: '$$div:contains(a):contains(b)',
        expected: ['##^div:has-text(a):has-text(b)'],
    },

    // `:contains()` special pseudo-class selector - regexp are handled
    {
        actual: '$$div:contains(/ex.*ple/i)',
        expected: ['##^div:has-text(/ex.*ple/i)'],
    },

    // `:contains()` special pseudo-class selector - balanced
    // brackets are valid CSS tokens and stay supported
    {
        actual: '$$div:contains(foo(bar))',
        expected: ['##^div:has-text(foo(bar))'],
    },
    {
        actual: '$$div:contains(/a(b)c/)',
        expected: ['##^div:has-text(/a(b)c/)'],
    },

    // `:contains()` special pseudo-class selector - a closer
    // ends only the block it matches, so `)` in `[^)]` and a
    // stray `]` or `}` are plain CSS tokens
    {
        actual: '$$script:contains(/window\\.open\\([^)]*\\)/)',
        expected: ['##^script:has-text(/window\\.open\\([^)]*\\)/)'],
    },
    {
        actual: '$$div:contains(/foo[)]/)',
        expected: ['##^div:has-text(/foo[)]/)'],
    },
    {
        actual: '$$div:contains(a])',
        expected: ['##^div:has-text(a])'],
    },
    {
        actual: '$$div:contains(a}b)',
        expected: ['##^div:has-text(a}b)'],
    },

    // a closer pops the innermost block only when it matches
    // it: the `)` in `[^)]` is ignored, so `]` closes the
    // bracket and the following `)` closes the parenthesis
    {
        actual: '$$script:contains(/window\\.open\\(([^)]*)\\)/)',
        expected: ['##^script:has-text(/window\\.open\\(([^)]*)\\)/)'],
    },

    // a terminated comment is skipped and does not end the
    // argument
    {
        actual: '$$div:contains(a/*)*/b)',
        expected: ['##^div:has-text(a/*)*/b)'],
    },

    // `:-abp-contains()` is an alias of `:contains()`
    {
        actual: '$$div:-abp-contains(example)',
        expected: ['##^div:has-text(example)'],
    },
    {
        actual: '$$div:-ABP-Contains(/ex.*ple/i)',
        expected: ['##^div:has-text(/ex.*ple/i)'],
    },

    // `:has-text()` is an alias of `:contains()` in AdGuard too
    {
        actual: '$$div:has-text(example)',
        expected: ['##^div:has-text(example)'],
    },

    // `:has-text()` special pseudo-class selector - regexp argument is kept as-is
    {
        actual: '$$div:has-text(/ex.*ple/i)',
        expected: ['##^div:has-text(/ex.*ple/i)'],
    },

    // `:has-text()` special pseudo-class selector - multiple usages
    {
        actual: '$$div:has-text(a):has-text(b)',
        expected: ['##^div:has-text(a):has-text(b)'],
    },

    // `:has-text()` and `[tag-content]` special selectors - mixed usage
    {
        actual: '$$div[tag-content="a"]:has-text(b)',
        expected: ['##^div:has-text(/a/):has-text(b)'],
    },

    // `[tag-content]` and `[wildcard]` special attribute selectors - mixed usage
    {
        actual: '$$div[tag-content="a"][wildcard="*example*"]',
        expected: ['##^div:has-text(/a/):has-text(/^[\\s\\S]*example[\\s\\S]*$/)'],
    },

    // `[tag-content]` and `:contains()` special simple selectors - mixed usage
    {
        actual: '$$div[tag-content="a"]:contains(b)',
        expected: ['##^div:has-text(/a/):has-text(b)'],
    },

    // `[wildcard]` and `:contains()` special simple selectors - mixed usage
    {
        actual: '$$div[wildcard="*example*"]:contains(b)',
        expected: ['##^div:has-text(/^[\\s\\S]*example[\\s\\S]*$/):has-text(b)'],
    },

    // `[tag-content]`, `[wildcard]` and `:contains()` special simple selectors - mixed usage
    {
        actual: '$$div[tag-content="a"][wildcard="*example*"]:contains(b)',
        expected: [
            '##^div:has-text(/a/):has-text(/^[\\s\\S]*example[\\s\\S]*$/):has-text(b)',
        ],
    },

    // `[tag-content]` with `""` escaped double quotes in a
    // double-quoted value
    {
        actual: '$$div[tag-content="a""b"]',
        expected: ['##^div:has-text(/a\\x22b/)'],
    },

    // `[tag-content]` with `""` in a single-quoted value: both
    // quotes stay literal and are emitted as hex escapes
    {
        actual: '$$div[tag-content=\'x===""\']',
        expected: ['##^div:has-text(/x===\\x22\\x22/)'],
    },

    // `[tag-content]` with double quotes around the text
    {
        actual: "$$div[tag-content='\"foo\" bar']",
        expected: ['##^div:has-text(/\\x22foo\\x22 bar/)'],
    },

    // `[tag-content]` with single quotes around the text
    {
        actual: '$$div[tag-content="\'foo\' bar"]',
        expected: ['##^div:has-text(/\\x27foo\\x27 bar/)'],
    },

    // `[tag-content]` with only double quotes around the text
    {
        actual: "$$div[tag-content='\"foo\"']",
        expected: ['##^div:has-text(/\\x22foo\\x22/)'],
    },

    // `[wildcard]` with `""` escaped double quotes in a
    // double-quoted value
    {
        actual: '$$div[wildcard="*a""b*"]',
        expected: ['##^div:has-text(/^[\\s\\S]*a\\x22b[\\s\\S]*$/)'],
    },

    // `[wildcard]` with `""` in a single-quoted value: both
    // quotes stay literal and are emitted as hex escapes
    {
        actual: '$$div[wildcard=\'*a""b*\']',
        expected: ['##^div:has-text(/^[\\s\\S]*a\\x22\\x22b[\\s\\S]*$/)'],
    },

    // `[wildcard]` special attribute selector - the task
    // AG-61477 regression case
    {
        actual: '$$div[wildcard="*ads*"]',
        expected: ['##^div:has-text(/^[\\s\\S]*ads[\\s\\S]*$/)'],
    },

    // A normal attribute selector keeps its literal quotes and
    // escapes them for uBlock: `""` decodes to `"`, which is
    // emitted as `\"`
    {
        actual: '$$div[data-x="a""b"]',
        expected: ['##^div[data-x="a\\"b"]'],
    },

    // A value that starts and ends with an escaped quote keeps
    // those quotes
    {
        actual: '$$div[data-x="""a"""][tag-content="c"]',
        expected: ['##^div[data-x="\\"a\\""]:has-text(/c/)'],
    },

    // `[tag-content]` with markup in one complex selector of a selector
    // list - the whole rule is kept as-is, because dropping only that
    // selector would change the rule
    {
        actual: '$$div[tag-content="<b>ads</b>"], span',
        expected: ['$$div[tag-content="<b>ads</b>"], span'],
        shouldConvert: false,
    },

    {
        actual: '$$[wildcard="*<b>*"]',
        expected: ['$$[wildcard="*<b>*"]'],
        shouldConvert: false,
    },

    {
        actual: 'example.com,~example.net$$div[max-length="262144"]',
        expected: [
            'example.com,~example.net##^div',
        ],
    },
    {
        actual: 'example.com,~example.net$$div[attr][max-length="262144"]',
        expected: [
            'example.com,~example.net##^div[attr]',
        ],
    },

    // Rules from the former integration tests
    {
        actual: 'example.com$$script[tag-content="12313"][max-length="262144"]',
        expected: [
            'example.com##^script:has-text(/12313/)',
        ],
    },
    {
        // eslint-disable-next-line max-len
        actual: 'example.com,~example.net$@$script[data-test="1"][data-test2="2"][tag-content="12313"][max-length="262144"]',
        expected: [
            'example.com,~example.net#@#^script[data-test="1"][data-test2="2"]:has-text(/12313/)',
        ],
    },
    {
        actual: 'example.com,~example.net$@$script[tag-content="d.createElement(\'script\')"][max-length="262144"]',
        expected: [
            'example.com,~example.net#@#^script:has-text(/d\\.createElement\\(\\x27script\\x27\\)/)',
        ],
    },
    {
        // eslint-disable-next-line max-len
        actual: 'example.com,~example.net$@$script[tag-content="d.createElement(\'script\')"][min-length="1234"][max-length="262144"]',
        expected: [
            // eslint-disable-next-line max-len
            'example.com,~example.net#@#^script:has-text(/d\\.createElement\\(\\x27script\\x27\\)/):min-text-length(1234)',
        ],
    },
    {
    // eslint-disable-next-line max-len
        actual: String.raw`example.com,~example.net$@$script[tag-content="console.log(""doubles"")"][max-length="262144"]`,
        expected: [
            'example.com,~example.net#@#^script:has-text(/console\\.log\\(\\x22doubles\\x22\\)/)',
        ],
    },
    {
        actual: 'example.com,~example.net$@$script[data-test][tag-content="12313"][max-length="262144"]',
        expected: [
            'example.com,~example.net#@#^script[data-test]:has-text(/12313/)',
        ],
    },

    {
        actual: 'example.com,~example.net$$div[custom_attr]',
        expected: [
            'example.com,~example.net##^div[custom_attr]',
        ],
    },
    {
        actual: String.raw`~example.com,google.com$$div[id="ad_text"][max-length="500000"][min-length="50"]`,
        expected: [
            String.raw`~example.com,google.com##^div[id="ad_text"]:min-text-length(50)`,
        ],
    },
];

const TO_UBO_ERRORS: ConversionErrorRow[] = [
    // invalid special attribute selector - value not provided
    {
        actual: '$$[tag-content]',
        error: "Special attribute selector 'tag-content' requires a value",
    },

    // invalid special attribute selector - invalid operator
    {
        actual: '$$[tag-content~="value"]',
        error: "Special attribute selector 'tag-content' has invalid operator '~='",
    },

    // invalid special attribute selector - flag provided
    {
        actual: '$$[tag-content="value" i]',
        error: "Special attribute selector 'tag-content' does not support flags",
    },

    // invalid special attribute selector - length value not number
    {
        actual: '$$[min-length="abc"]',
        error: "Value of special attribute selector 'min-length' must be an integer, got 'abc'",
    },

    // invalid special attribute selector - length value negative
    {
        actual: '$$[min-length="-1"]',
        error: "Value of special attribute selector 'min-length' must be a positive integer, got '-1'",
    },

    // invalid special pseudo-class selector - argument missing
    {
        actual: '$$:contains()',
        error: "Special pseudo-class selector 'contains' requires an argument",
    },

    // invalid special pseudo-class selector - uBlock drops a text
    // argument when characters follow the closing quote. The
    // argument of the AG-61686 case is `"foo" bar`: it starts
    // with a double quote, and the closing quote is not last.
    {
        actual: '$$div:contains("foo" bar)',
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: '\"foo\" bar'",
    },
    {
        actual: '$$div:contains("foo" )',
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: '\"foo\" '",
    },
    {
        actual: '$$div:contains("foo"bar)',
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: '\"foo\"bar'",
    },

    // invalid special pseudo-class selector - uBlock unquotes an
    // argument that starts and ends with the same quote, so the
    // converted rule would search for different text
    {
        actual: '$$div:contains("example")',
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: '\"example\"'",
    },
    {
        actual: "$$div:contains('example')",
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: ''example''",
    },
    {
        // AG-61824 acceptance criterion 5
        actual: '$$div:contains(\'"foo" bar\')',
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: ''\"foo\" bar''",
    },

    // invalid special pseudo-class selector - CSS-tree cannot
    // parse an unterminated quoted argument
    {
        actual: '$$div:contains("foo)',
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: '\"foo'",
    },

    // invalid special pseudo-class selector - a quote inside a
    // plain argument starts an unterminated CSS string
    {
        actual: "$$div:contains(it's)",
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: 'it's'",
    },

    // invalid special pseudo-class selector - an unbalanced
    // opening parenthesis fails the CSS-tree parse as well
    {
        actual: '$$div:contains((function(g,b,a,c,e,d)',
        // eslint-disable-next-line max-len
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: '(function(g,b,a,c,e,d'",
    },

    // invalid special pseudo-class selector - an unterminated
    // comment fails the CSS-tree parse
    {
        actual: '$$div:contains(a/*)',
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: 'a/*'",
    },

    // invalid special pseudo-class selector - a `)` that
    // closes no block ends the function before the argument
    // is read
    {
        actual: '$$div:contains(a)b)',
        error: "Argument of special pseudo-class selector 'contains' is not valid in uBlock Origin: 'a)b'",
    },

    // The aliases of `:contains()` have the same checks
    {
        actual: '$$div:has-text("example")',
        error: "Argument of special pseudo-class selector 'has-text' is not valid in uBlock Origin: '\"example\"'",
    },
    {
        actual: "$$div:-abp-contains(it's)",
        error: "Argument of special pseudo-class selector '-abp-contains' is not valid in uBlock Origin: 'it's'",
    },
    {
        actual: '$$div:-abp-contains()',
        error: "Special pseudo-class selector '-abp-contains' requires an argument",
    },
    {
        actual: '$$div:has-text()',
        error: "Special pseudo-class selector 'has-text' requires an argument",
    },

    // Only uBlock has `:min-text-length()`
    {
        actual: '$$div:min-text-length(5)',
        error: 'Invalid HTML filtering rule: Mixed AdGuard and uBlock syntax',
    },

    // uBlock has no modifiers in HTML filtering rules
    ...[
        '[$path=/page]example.org$$div',
        '[$app=com.example]example.org$$div',
        '[$url=||example.org/page]$$div',
        '[$domain=example.org,path=/page]$$div',
    ].map((actual) => ({
        actual,
        error: 'uBlock Origin HTML filtering rules do not support cosmetic rule modifiers.',
    })),
    ...['[$domain]$$div', '[$~domain=example.org]$$div'].map((actual) => ({
        actual,
        error: 'The $domain modifier needs a value and cannot be negated',
    })),
    {
        actual: '[$domain=example.org]example.com$$div',
        error: 'The $domain modifier cannot be used with other domains in uBO',
    },

    // These rules would match every element
    ...[
        '$$[max-length="100"]',
        '$$*[max-length="100"]',
        '$$[max-length="1"] > [max-length="2"]',
        '$$* > [max-length="100"]',
        '$$div, [max-length="100"]',
        '$$[wildcard="*"][max-length="1"]',
        '$$[min-length="0"][max-length="5"]',
    ].map((actual) => ({
        actual,
        error: 'Rule would match every element after its unsupported selectors are removed',
    })),

    // Parsing errors
    {
        actual: '$$[attr="value"]div',
        error: 'Type selector must be first in the compound selector',
        errorClass: AdblockSyntaxError,
    },
];

/**
 * Hand-built selector lists which the parser cannot produce.
 */
const MALFORMED_SELECTOR_LISTS = [
    {
        name: 'empty selector list',
        children: [],
        error: 'Invalid HTML filtering rule: Selector list of HTML filtering rule must not be empty',
    },
    {
        name: 'empty complex selector',
        children: [{ children: [] }],
        error: 'Invalid HTML filtering rule: Complex selector of selector list must not be empty',
    },
    {
        name: 'leading combinator',
        children: [{
            children: [
                { type: 'SelectorCombinator', value: '>' },
            ],
        }],
        error: "Invalid HTML filtering rule: Invalid selector combinator '>' used between selectors",
    },
    {
        name: 'double combinator',
        children: [{
            children: [
                { type: 'TypeSelector', value: 'div' },
                { type: 'SelectorCombinator', value: '>' },
                { type: 'SelectorCombinator', value: '>' },
                { type: 'TypeSelector', value: 'span' },
            ],
        }],
        error: "Invalid HTML filtering rule: Invalid selector combinator '>' used between selectors",
    },
    {
        name: 'trailing combinator',
        children: [{
            children: [
                { type: 'TypeSelector', value: 'div' },
                { type: 'SelectorCombinator', value: '>' },
            ],
        }],
        error: "Invalid HTML filtering rule: Invalid selector combinator '>' used between selectors",
    },
];

/**
 * A raw body is parsed by the converter itself, so both body modes must give
 * the same result.
 */
const BODY_MODES = [
    ['parsed', { parseHtmlFilteringRuleBodies: true }],
    ['raw', {}],
] as const;

describe('HtmlRuleConverter', () => {
    describe('convertToAdg', () => {
        describe.each(BODY_MODES)('%s body', (_mode, options) => {
            test.each(TO_ADG_ROWS)("should give '$expected' for '$actual'", (row) => {
                expect(row).toBeConvertedProperly(RuleConverter, 'convertToAdg', options);
            });

            test.each(TO_ADG_ERRORS)("should throw '$error' on '$actual'", (row) => {
                expectConversionError(row, RuleConverter.convertToAdg, options);
            });
        });

        test.each(TO_ADG_RAW_BODY_ROWS)("should keep '$actual' as-is", (row) => {
            expect(row).toBeConvertedProperly(RuleConverter, 'convertToAdg');
        });
    });

    describe('convertToUbo', () => {
        describe.each(BODY_MODES)('%s body', (_mode, options) => {
            test.each(TO_UBO_ROWS)("should give '$expected' for '$actual'", (row) => {
                expect(row).toBeConvertedProperly(RuleConverter, 'convertToUbo', options);
            });

            test.each(TO_UBO_ERRORS)("should throw '$error' on '$actual'", (row) => {
                expectConversionError(row, RuleConverter.convertToUbo, options);
            });
        });
    });

    describe.each([
        ['ADG to ADG', SYNTAX_ADG, HtmlRuleConverter.convertToAdg],
        ['uBO to ADG', SYNTAX_UBO, HtmlRuleConverter.convertToAdg],
        ['ADG to uBO', SYNTAX_ADG, HtmlRuleConverter.convertToUbo],
    ] as const)('malformed selector list, %s', (_name, syntax, convert) => {
        test.each(MALFORMED_SELECTOR_LISTS)('should reject $name', ({ children, error }) => {
            const rule = { syntax, body: { selectorList: { children } } } as unknown as HtmlFilteringRule;

            expect(() => convert(rule)).toThrowError(error);
        });
    });

    test.each([
        'convertToAdg',
        'convertToUbo',
    ] as const)('%s should reject ABP rules', (method) => {
        expect(() => HtmlRuleConverter[method]({
            syntax: SYNTAX_ABP,
        } as HtmlFilteringRule)).toThrowError(ERROR_MESSAGES.ABP_NOT_SUPPORTED);
    });

    test('convertToUbo should not convert a uBO rule and return the same rule', () => {
        const rule = {
            syntax: SYNTAX_UBO,
        } as HtmlFilteringRule;

        expect(HtmlRuleConverter.convertToUbo(rule)).toEqual(createNodeConversionResult([rule], false));
    });

    test.each([
        ['ABP', SYNTAX_ABP],
        ['ADG', SYNTAX_ADG],
        ['uBO', SYNTAX_UBO],
    ])('convertToAbp from %s is not implemented', (_name, syntax) => {
        expect(() => HtmlRuleConverter.convertToAbp({
            syntax,
        } as HtmlFilteringRule)).toThrowError(NotImplementedError);
    });

    test('should emit a regexp-like [tag-content] value as an escaped regexp', () => {
        const rule = parser.parse(
            '$$div[tag-content="/ads/"]',
            { parseHtmlFilteringRuleBodies: true },
        );

        const conversionResult = RuleConverter.convertToAdg(rule);

        expect(conversionResult.isConverted).toBe(true);

        const ruleText = conversionResult.result.map(RuleGenerator.generate).join('\n');
        const argumentStart = ruleText.indexOf(':contains(') + ':contains('.length;
        const argument = ruleText.slice(argumentStart, -1);

        expect(argument).toBe(String.raw`/\/ads\//`);

        // The escaped argument matches the literal text `/ads/` and does not
        // match a plain `ads`.
        const regexp = new RegExp(argument.slice(1, -1));

        expect(regexp.test('text with /ads/ inside')).toBe(true);
        expect(regexp.test('text with only ads inside')).toBe(false);
    });

    describe('uBlock :has-text() semantics, uBO to ADG', () => {
        /**
         * Converts a uBlock HTML filtering rule to generated AdGuard text.
         *
         * @param rule Rule to convert.
         *
         * @returns Generated converted rule text.
         */
        const convertToAdgText = (rule: string): string => {
            const conversionResult = RuleConverter.convertToAdg(
                parser.parse(rule, { parseHtmlFilteringRuleBodies: true }),
            );

            expect(conversionResult.isConverted).toBe(true);
            expect(conversionResult.result).toHaveLength(1);

            return RuleGenerator.generate(conversionResult.result[0]);
        };

        /**
         * Extracts the converted `:contains()` regexp.
         *
         * @param ruleText Converted rule text.
         *
         * @returns Resulting RegExp object.
         */
        const extractContainsRegexp = (ruleText: string): RegExp => {
            const match = /:contains\(\/(.+)\/([a-z]*)\)/.exec(ruleText);

            if (match === null) {
                throw new Error(`No :contains() regexp found in '${ruleText}'`);
            }

            return new RegExp(match[1], match[2]);
        };

        test.each([
            { rule: '##^script:has-text("admc")', text: 'admc' },
            { rule: '##^script:has-text(admc)', text: 'admc' },
            { rule: "##^script:has-text('aDmC')", text: 'aDmC' },
        ])("should match '$text' case-insensitively in '$rule'", ({ rule, text }) => {
            const regexp = extractContainsRegexp(convertToAdgText(rule));

            expect(regexp.flags).toBe('i');
            expect(regexp.test(text.toLowerCase())).toBe(true);
            expect(regexp.test(text.toUpperCase())).toBe(true);
        });

        test('should merge chained plain texts case-insensitively', () => {
            const regexp = extractContainsRegexp(
                convertToAdgText('##^script:has-text("ad"):has-text("mc")'),
            );

            expect(regexp.test('ADMC')).toBe(true);
            expect(regexp.test('admc')).toBe(true);
            expect(regexp.test('ad only')).toBe(false);
            expect(regexp.test('mc only')).toBe(false);
        });

        test('should merge a text without letters with a case-sensitive regexp', () => {
            const regexp = extractContainsRegexp(
                convertToAdgText(String.raw`##^script:has-text(===):has-text(/[A-Z]\d{3}/)`),
            );

            expect(regexp.flags).toBe('');
            expect(regexp.test('A123 ===')).toBe(true);
            expect(regexp.test('a123 ===')).toBe(false);
            expect(regexp.test('A123 ==')).toBe(false);
        });

        test.each([
            '##^script:has-text("ab"):has-text(/C/)',
            '##^script:has-text(AB):has-text(/c/)',
            '##^script:has-text(ä):has-text(/C/)',
            '##^script:has-text(/a/i):has-text(/b/)',
            '##^script:has-text(/(a)\\1/):has-text(/(b)\\1/)',
            '##^script:has-text(/(?<first>a)\\k<first>/):has-text(/(?<second>b)\\k<second>/)',
        ])('should reject an unrepresentable merge: %s', (rule) => {
            expect(() => convertToAdgText(rule)).toThrowError(
                ERROR_MESSAGES.UNREPRESENTABLE_TEXT_CONSTRAINTS,
            );
        });

        test('tolerant list conversion keeps an unrepresentable chain unchanged', () => {
            const source = '##^script:has-text(/(a)\\1/):has-text(/(b)\\1/)';
            const conversion = RawFilterListConverter.convertToAdg(source);

            expect(conversion.converted).toBe(source);
            expect(conversion.errors).toHaveLength(1);
            expect(conversion.errors[0].message).toBe(ERROR_MESSAGES.UNREPRESENTABLE_TEXT_CONSTRAINTS);
        });

        test('should keep non-capturing regexp groups in a merged chain', () => {
            const regexp = extractContainsRegexp(
                convertToAdgText('##^script:has-text(/(?:\\(a)(?=b)/):has-text(/c/)'),
            );

            expect(regexp.test('(abc')).toBe(true);
            expect(regexp.test('(ac')).toBe(false);
        });

        test('should keep a chained regexp with the i flag case-insensitive', () => {
            const regexp = extractContainsRegexp(
                convertToAdgText('##^script:has-text("ad"):has-text(/mc/i)'),
            );

            expect(regexp.test('ADMC')).toBe(true);
            expect(regexp.test('admc')).toBe(true);
        });

        test('should merge plain text with min-text-length', () => {
            const regexp = extractContainsRegexp(
                convertToAdgText('##^script:has-text("ad"):min-text-length(4)'),
            );

            expect(regexp.test('AD content')).toBe(true);
            expect(regexp.test('AD')).toBe(false);
            expect(regexp.test('no match here')).toBe(false);
        });
    });

    /**
     * The uBlock `:has-text()` semantics, see
     * https://github.com/gorhill/uBlock/blob/master/src/js/html-filtering.js:
     * - `PSelectorHasTextTask` tests `node.textContent`;
     * - `regexFromString()` accepts only the `i` flag;
     * - a plain argument is escaped and matched case-insensitively.
     */
    describe('uBlock :has-text() semantics, ADG to uBO', () => {
        /**
         * Converts an AdGuard HTML filtering rule to uBlock syntax and
         * returns the generated rule text.
         *
         * @param rule Rule to convert.
         *
         * @returns Generated converted rule text.
         */
        const convertToUboText = (rule: string): string => {
            const conversionResult = RuleConverter.convertToUbo(
                parser.parse(rule, { parseHtmlFilteringRuleBodies: true }),
            );

            expect(conversionResult.isConverted).toBe(true);
            expect(conversionResult.result).toHaveLength(1);

            return RuleGenerator.generate(conversionResult.result[0]);
        };

        /**
         * Extracts the `:has-text()` regexp argument from a converted
         * rule.
         *
         * @param ruleText Converted rule text.
         *
         * @returns Resulting RegExp object.
         */
        const extractHasTextRegexp = (ruleText: string): RegExp => {
            const match = /:has-text\(\/(.+)\/([a-z]*)\)/.exec(ruleText);

            if (match === null) {
                throw new Error(`No :has-text() regexp found in '${ruleText}'`);
            }

            const [, source, flags] = match;

            return new RegExp(source, flags);
        };

        // `[tag-content="ads"]` is case-sensitive in AdGuard, so the
        // converted regexp must not carry the `i` flag
        test('should convert [tag-content] to a case-sensitive regexp', () => {
            const ruleText = convertToUboText('$$div[tag-content="ads"]');

            expect(ruleText).toBe('##^div:has-text(/ads/)');

            const regexp = extractHasTextRegexp(ruleText);

            expect(regexp.flags).toBe('');
            expect(regexp.test('ads')).toBe(true);
            expect(regexp.test('ADS')).toBe(false);
        });

        // `[wildcard]` is a glob, which is case-sensitive in AdGuard,
        // and the generated regexp must be valid for uBlock: only the
        // `i` flag is accepted there
        test('should convert [wildcard] to a uBlock-compatible regexp', () => {
            const ruleText = convertToUboText('$$div[wildcard="*ads*"]');

            expect(ruleText).toBe('##^div:has-text(/^[\\s\\S]*ads[\\s\\S]*$/)');

            const regexp = extractHasTextRegexp(ruleText);

            expect(regexp.flags).toBe('');
            expect(regexp.test('ads')).toBe(true);
            expect(regexp.test('ADS')).toBe(false);
        });

        // uBlock does not support the dot-all `s` flag, so the glob
        // dots must match line terminators through `[\s\S]`
        test('should match [wildcard] text across lines', () => {
            const ruleText = convertToUboText('$$div[wildcard="*ads*banner*"]');

            expect(ruleText).toBe('##^div:has-text(/^[\\s\\S]*ads[\\s\\S]*banner[\\s\\S]*$/)');

            const regexp = extractHasTextRegexp(ruleText);

            expect(regexp.test('prefix\nads\nmid\nbanner\nsuffix')).toBe(true);
            // The glob requires both parts of the text
            expect(regexp.test('prefix\nads\nmid')).toBe(false);
        });

        // Markup in the value cannot be found in the `textContent` of
        // an element that has child nodes
        test('should keep rules with markup in [tag-content] as-is', () => {
            const ruleText = '$$div[tag-content="<span>ads</span>"]';
            const rule = parser.parse(
                ruleText,
                { parseHtmlFilteringRuleBodies: true },
            );

            const conversionResult = RuleConverter.convertToUbo(rule);

            expect(conversionResult.isConverted).toBe(false);
            expect(conversionResult.result).toHaveLength(1);
            expect(conversionResult.result[0]).toBe(rule);
        });

        // `innerHTML` equals `textContent` for script, so a value with
        // markup is present in the text that uBlock matches
        test('should convert markup in [tag-content] for script', () => {
            const ruleText = convertToUboText('$$script[tag-content="document.write(\'<div>\')"]');

            expect(ruleText).toBe('##^script:has-text(/document\\.write\\(\\x27<div>\\x27\\)/)');

            const regexp = extractHasTextRegexp(ruleText);

            expect(regexp.test("document.write('<div>')")).toBe(true);
        });

        // uBlock parses the `:has-text()` argument with CSS-tree before
        // it reads the regexp, so an unescaped quote starts a CSS string
        // and the rule is rejected. The converter emits `\x27` / `\x22`,
        // which are literal quotes for the RegExp.
        test('should escape an apostrophe in [tag-content]', () => {
            const ruleText = convertToUboText('$$div[tag-content="it\'s"]');

            expect(ruleText).toBe('##^div:has-text(/it\\x27s/)');

            const regexp = extractHasTextRegexp(ruleText);

            expect(regexp.test("it's")).toBe(true);
            expect(regexp.test('its')).toBe(false);
        });

        test('should escape a double quote in [wildcard]', () => {
            const ruleText = convertToUboText('$$div[wildcard="*a""b*"]');

            expect(ruleText).toBe('##^div:has-text(/^[\\s\\S]*a\\x22b[\\s\\S]*$/)');

            const regexp = extractHasTextRegexp(ruleText);

            expect(regexp.test('prefix a"b suffix')).toBe(true);
            expect(regexp.test('prefix ab suffix')).toBe(false);
        });

        test('should escape an apostrophe that follows a backslash in [tag-content]', () => {
            const ruleText = convertToUboText('$$script[tag-content="a\\\'b"]');

            expect(ruleText).toBe('##^script:has-text(/a\\\\\\x27b/)');

            const regexp = extractHasTextRegexp(ruleText);

            expect(regexp.test("a\\'b")).toBe(true);
        });
    });
});

describe('values of [min-length] and [max-length]', () => {
    const convert = (rule: string, method: 'convertToAdg' | 'convertToUbo'): string[] => (
        RuleConverter[method](parser.parse(rule)).result.map((node) => RuleGenerator.generate(node))
    );

    describe.each(['min-length', 'max-length'])('%s', (name) => {
        test.each([
            '5 ',
            '1e2',
            '0x10',
            '5.5',
            '-0',
            '+',
            ' ',
            'abc',
        ])('rejects %j', (value) => {
            const message = `Value of special attribute selector '${name}' must be an integer, got '${value}'`;

            expect(() => convert(`$$div[${name}="${value}"]`, 'convertToAdg')).toThrow(message);
            expect(() => convert(`$$div[${name}="${value}"]`, 'convertToUbo')).toThrow(message);
        });

        test('rejects a negative number', () => {
            const message = `Value of special attribute selector '${name}' must be a positive integer, got '-1'`;

            expect(() => convert(`$$div[${name}="-1"]`, 'convertToAdg')).toThrow(message);
            expect(() => convert(`$$div[${name}="-1"]`, 'convertToUbo')).toThrow(message);
        });

        test.each([
            ' 5',
            '+5',
            ' +005',
            '\t5',
        ])('reads %j as 5', (value) => {
            expect(convert(`$$div[${name}="${value}"]`, 'convertToAdg'))
                .toEqual(convert(`$$div[${name}="5"]`, 'convertToAdg'));
        });

        test('reads a number above the safe integers as the largest safe integer', () => {
            const expected = convert(`$$div[${name}="${Number.MAX_SAFE_INTEGER}"]`, 'convertToAdg');

            expect(convert(`$$div[${name}="9007199254740993"]`, 'convertToAdg')).toEqual(expected);
            expect(convert(`$$div[${name}="99999999999999999999"]`, 'convertToAdg')).toEqual(expected);
        });
    });
});

describe('HtmlRuleConverter — selector-region layout (F-007)', () => {
    /**
     * Builds a space-separated selector of `count` descendant compounds.
     *
     * @param count Number of compounds.
     *
     * @returns Selector text.
     */
    const compounds = (count: number): string => Array.from({ length: count }, (_, i) => `div.c${i}`).join(' ');

    test('a long HTML body keeps the domain list', () => {
        const [converted] = RawRuleConverter.convertToAdg(`example.com,example.org$$${compounds(20)}`).result;

        expect(converted.startsWith('example.com,example.org$$')).toBe(true);
    });

    test('a 38-attribute selector keeps the domain list', () => {
        const rule = `example.com,example.org$$div${'[tag-content="a"]'.repeat(38)}`;
        const [converted] = RawRuleConverter.convertToAdg(rule).result;

        expect(converted.startsWith('example.com,example.org$$')).toBe(true);
    });
});
