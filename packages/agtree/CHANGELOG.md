# AGTree Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog], and this project adheres to [Semantic Versioning].

[Keep a Changelog]: https://keepachangelog.com/en/1.0.0/
[Semantic Versioning]: https://semver.org/spec/v2.0.0.html

## Unreleased wip v5.7

### Added

- Added `DomainUtils.toAsciiHostname()` to convert literal Unicode hostnames
  to the ASCII form used by browsers.
- Added `DomainUtils.lowercaseDomain()` for case-insensitive comparisons of
  written domain names without contextual case changes.
- Support for the `$reason` modifier [tsurlfilter#163]. The parser keeps its
  value as written, `ReasonUtils` unescapes JSON-style escapes, and the
  validator accepts the modifier only with a non-empty value.

### Changed

- The modifier list parser now treats a value that starts with a quote (`"`
  or `'`) as quoted, so a comma inside it no longer splits the modifier list,
  e.g. `$reason="Tracker, ads"`. A quoted value must have a closing quote;
  for `$reason`, only a separator or the end of the list may follow it.

- uBO→ADG conversion now accepts `:contains()` in uBlock HTML filtering
  rules and converts it like `:has-text()`, e.g. `##^div:contains(foo)`
  becomes `$$div:contains(/foo/i)`. uBlock Origin accepts this pseudo-class
  in `##^` rules and normalizes it to `:has-text()`. Previously the
  converter threw a mixed-syntax error.

### Deprecated

### Removed

### Fixed

- A modifier value that ends with a backslash, e.g. `$reason=Path\\` or
  `$reason=/foo/\\`, no longer takes the following modifiers into the value.

- HTML filtering rules can now contain a right parenthesis or the other
  quote character inside a single-quoted `:xpath()` literal, e.g.
  `##^div:xpath(//div[contains(text(),')')])` and
  `##^div:xpath(//div[@a='x"y'])`. A double-quoted literal that ends with a
  reverse solidus parses as well, e.g.
  `##^div:xpath(//div[@a="C:\"])`. A reverse solidus inside a literal does
  not escape the closing quote, because XPath literals have no escape
  sequences. Previously such rules failed to parse or convert with a syntax
  error.

- The list item parser now throws an `AdblockSyntaxError` with
  `Unclosed regexp literal, no closing delimiter found` when a list item
  starts with `/` and a real separator follows it, but no closing
  delimiter is followed by that separator or ends the value, e.g.
  `$domain=~/a\/|example.org`, `$domain=~/|example.org` or
  `$domain=/a/x|example.org`. Previously every separator inside such a
  value was lost. An escaped separator and a separator inside a character
  class or a regexp group do not count, so `$domain=/a\|b`,
  `$domain=/a[|]b` and `$domain=/a(b|c)` stay one item. A trailing item
  with no separator after it stays opaque too, e.g. `example.org|/a\/`.

- uBO→ADG conversion of HTML filtering `:has-text()` and `:contains()` now
  mirrors uBlock for plain text: one pair of outer quotes is removed and
  the text is matched case-insensitively through an escaped `:contains()`
  regexp with the `i` flag, e.g. `##^script:has-text("admc")` becomes
  `$$script:contains(/admc/i)`. The `i` flag folds ASCII case only, because
  CoreLibs compiles `:contains()` regexps with `PCRE2_NEVER_UTF`. The
  argument is not trimmed, so `##^div:has-text( "foo" )` keeps its spaces
  and quotes. A rule with characters after the closing quote, e.g.
  `##^div:has-text("foo"bar)`, is rejected, as in uBlock.

- Chained text constraints of one compound selector are merged into a single
  `:contains()` regexp, because CoreLibs allows at most one regexp
  `:contains()` per element selector: `##^div:has-text(a):has-text(/b/)`
  becomes `$$div:contains(/^(?=[\s\S]*?[aA])(?=[\s\S]*?(?:b))/)`, and several
  `:min-text-length()` collapse to the largest one. The lookaheads use a lazy
  scan, so a long script is not rescanned from every position. A plain text
  in a case-sensitive chain is emitted as ASCII case-fold classes, so it keeps
  matching like uBlock's plain text; a regexp argument with the `i` flag
  becomes case-sensitive in such a mixed chain, because a merged regexp has a
  single flag set.

- A value whose closing slash is escaped, e.g. `/a\/`, is no longer
  treated as a RegExp literal. `RegExpUtils.isRegexPattern()` now checks
  the consecutive backslashes before the closing slash: an odd count
  escapes the slash, an even count does not. Previously the check always
  passed. As a result, the uBO→ADG conversion of `:matches-path(/a\/)`
  keeps the backslash, and its negated form produces a valid regexp
  instead of `/^((?!a\).)*$/`. A value that ends with an escaped
  backslash, e.g. `/a\\/`, stays a RegExp literal.

- Adjacent extended CSS pseudo-classes now parse with separate arguments, e.g.
  `div:contains(foo):matches-css(color: /red/)` and
  `div:has(> a:contains(ad)):matches-css(display: /block/)`.

- Extended CSS pseudo-class arguments with a right parenthesis inside a quoted
  value now parse in these shapes: `div:matches-css(a: "x)y", b: /c/)`,
  `div:matches-css(a: "x)y" !important)` and
  `div:contains(Ready: "a)b"):contains(/two/)`. The last one parses as two
  pseudo-classes.

### Security

## [5.0.1] - 2026-12-11

### Added

- The redirects added in `@adguard/scriptlets` 3.0.0 — `optimizely`, `vwo`,
  `adobe-target`, `adobe-analytics`, `adobe-visitor`, `adobe-tags`, `chartbeat`,
  `cxense`, `jad`, `kameleoon`, `piano-analytics`, `sensors-analytics` and
  `wurfl` — are now in the redirect compatibility table, so `$redirect` rules
  with them are accepted by AdGuard platforms instead of being rejected.

[5.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v5.0.1

## [5.0.0] - 2026-12-10

### Changed

- **BREAKING:** `engines.node` now requires Node.js `^22.23.5 || ^24.22.1 || >=26.12.1`.
  Older Node.js versions are no longer supported.
- uBO→ADG conversion now accepts `:contains()` in uBlock HTML filtering
  rules and keeps it as-is, e.g. `##^div:contains(foo)` becomes
  `$$div:contains(foo)`. uBlock Origin accepts this pseudo-class in `##^`
  rules and normalizes it to `:has-text()`. Previously the converter threw
  a mixed-syntax error.

### Fixed

- HTML filtering rules with a right parenthesis inside a regexp character
  class now parse and convert, e.g. `##^div:has-text(/a[)]b/)` and
  `##^div:contains(/a[)]b/)` become `$$div:contains(/a[)]b/)`. Previously
  the `)` closed the pseudo-class argument early, and tokenization threw
  `Expected '<unknown-token>', but got '<]-token>'`.

[5.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v5.0.0

[tsurlfilter#163]: https://github.com/AdguardTeam/tsurlfilter/issues/163

## [4.4.0] - 2026-11-12

### Added

- `RegExpUtils.parseCoreLibsRegexArgument()` and
  `RegExpUtils.isCoreLibsRegexArgument()` are now exported. The first splits
  the `:contains()` arguments that CoreLibs reads as normal regular
  expressions; the second also covers the underflow class, e.g. `/ads`.
- `SPECIAL_PSEUDO_CLASS_NAMES` is now exported, so consumers can use the
  same list of special pseudo-class names as the parser and the converter.
- Added the `fingerprinting` value for the `$stealth` modifier.
- Support for uBlock Origin `:remove-attr()` and `:remove-class()` pseudo-classes
  in element hiding and CSS injection rule conversion. Like `:remove()`, they
  are validated as actions during parsing: anything other than whitespace or
  the CSS injection declaration block after them makes the rule invalid
  [AdguardBrowserExtension#3538].
- `RegExpUtils.globToUboRegExp()` is now exported. It converts a glob to a
  uBlock-compatible regexp, which uses `[\s\S]` instead of the unsupported
  dot-all `s` flag.
- `RegExpUtils.escapeRegexSpecials()` now accepts an optional `escapeQuotes`
  argument. When it is `true`, single and double quotes are emitted as
  `\x27` and `\x22`, which is required for a uBlock `:has-text()` argument,
  because CSS-tree parses it before uBlock reads the regexp. The default is
  `false`, so the existing behavior is unchanged.
- `getModifierAliases()` helper which returns raw modifier names converted to
  a given ADG modifier name.

### Changed

- `:min-text-length()` now accepts only plain decimal digits, matching uBlock:
  rules such as `##^div:min-text-length( 5 )` and
  `##^div:min-text-length(1e2)` are no longer converted.
- `[min-length]` and `[max-length]` values are validated the same way now:
  only digits are accepted, preceded by optional whitespace and an optional
  `+`, matching CoreLibs' `strtoimax` parsing, so `"1e2"`, `"1.5"` and
  `"5 "` are no longer converted.

### Fixed

- Hostnames with labels ending in an underscore are now accepted by domain validation,
  while domains with a leading dot remain invalid.
- ADG→uBO conversion of HTML filtering `[tag-content]` and `[wildcard]`
  attribute selectors now produces rules closer to the AdGuard behavior:
  `[tag-content]` becomes a case-sensitive escaped `:has-text()` regexp,
  and `[wildcard]` becomes a uBlock-compatible regexp that uses `[\s\S]`
  instead of the unsupported dot-all `s` flag. Rules whose values contain
  HTML markup or an HTML character reference (e.g. `&lt;`, or `&copy 2024`
  without the trailing semicolon) are kept as-is for elements other than
  `script` and `style`, because uBlock matches `textContent`. Limitation: a
  value without markup or character references still matches an element
  whose `textContent` equals it even when its `innerHTML` differs.
- `[min-length]` and `[max-length]` values are now emitted as plain decimal
  digits during ADG→ADG conversion, so large values are neither rounded nor
  switched to exponent notation. For example,
  `[min-length="1000000000000000000000"]` used to become `.{1e+21,}`.
- Pseudo-class selector arguments are no longer trimmed: the argument is the
  raw text between the pseudo-class parentheses, e.g. `$$div:contains( "foo" )`
  keeps the spaces around the quoted text, and `:not( .a )` keeps the spaces
  around the inner selector. This matches CoreLibs.
- ADG→uBO conversion no longer emits a `:contains()` rule that uBlock Origin
  drops when characters follow the closing quote: e.g.
  `$$div:contains("foo" )` now throws a conversion error instead of becoming
  `##^div:has-text("foo" )`.
- The HTML filtering rule converter now rejects `:-abp-contains()` with a
  missing or empty argument, the same as `:contains()`.
- ADG→uBO conversion now validates `[max-length]` values before dropping them:
  e.g. `$$div[max-length="1e2"]` and `$$div[max-length="abc"]` now throw a
  conversion error instead of silently becoming `##^div`. A dropped
  `[max-length]` that is the whole compound selector is replaced with `*`, so
  `$$div > [max-length="100"]` becomes `##^div > *` instead of an invalid
  rule with a dangling combinator. A complex selector that a drop leaves
  without any constraint throws `Complex selector cannot be empty`, e.g.
  `$$[max-length="100"]`, `$$*[max-length="100"]` and
  `$$[max-length="1"] > [max-length="2"]`, because the resulting all-`*`
  selector matches almost every element.
- ADG→uBO conversion now maps the `:-abp-contains()` alias to
  `:has-text()`, the same as `:contains()`, e.g. `$$div:-abp-contains(foo)`
  becomes `##^div:has-text(foo)`. Previously the alias was kept as-is, and
  uBlock Origin rejected the converted rule.
- uBO→ADG conversion now rejects `:-abp-contains()` in uBlock HTML filtering
  rules as mixed AdGuard and uBlock syntax, the same as `:contains()`.
  Previously the alias was carried over into the converted AdGuard rule.
- `[tag-content]` values that CoreLibs reads as regular expressions, e.g.
  `/ads/`, are now escaped when converted to a standalone `:contains()`
  argument during ADG→ADG conversion, so they still match the literal text.
  The check mirrors CoreLibs' `:contains()` argument scanner, so values
  such as `/a++/`, `/a\/`, `///`, and `/ads` are escaped instead of becoming
  dead or over-broad rules.

[AdguardBrowserExtension#3538]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3538
[4.4.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.4.0

## [4.3.0] - 2026-10-14

### Added

- `:has-text()` is now accepted as a synonym of `:contains()` in AdGuard
  HTML filtering rules during ADG→ADG conversion.

### Changed

- AdGuard HTML filtering rule bodies with an unbalanced or unterminated
  special pseudo-class argument (`:contains()` / `:-abp-contains()` /
  `:has-text()`), e.g.
  `$$script:contains((function(g,b,a,c,e,d)`, are now parsed leniently,
  mirroring CoreLibs: the argument is the raw text between the opening
  parenthesis of the pseudo-class and the last closing parenthesis of
  the body, taken as-is. Previously such bodies either threw a parse
  error or were normalized to a quoted argument during conversion —
  no quoting is inserted anymore. A descendant combinator in front of
  the special pseudo-class is preserved as well, so
  `$$div :has-text(/foo[)]/)` converts to `$$div :contains(/foo[)]/)`
  instead of being glued into `$$div:contains(/foo[)]/)`, and the
  selector list and last complex selector source ranges are extended to
  cover the appended pseudo-class when locations are enabled.

### Fixed

- `[tag-content]` values are now emitted raw during ADG→ADG conversion:
  quotes within the value (e.g. `[tag-content='"advert"']` →
  `:contains("advert")`) are literal characters of the text to match,
  not a transport encoding to strip later, mirroring CoreLibs.
- AdGuard HTML filtering rules whose bodies cannot be parsed as CSS
  selector lists, even leniently, are now kept as-is during conversion
  instead of throwing a parse error, e.g. `[tag-content]` with escaped
  double quotes that break CSS tokenization. This tolerant fallback is
  gated on special selector markers — unparseable bodies without
  `:contains()` / `:-abp-contains()` / `:has-text()` or `[tag-content]` /
  `[wildcard]` / `[min-length]` / `[max-length]` markers (outside of
  quoted text) still throw.
- uBlock `:min-text-length()` conversion now caps the upper bound of the
  generated length-matching regular expression at 65535 instead of 262144,
  because CoreLibs compiles `:contains(/.../)` patterns with PCRE2, which
  rejects quantifier numbers greater than 65535. `:min-text-length()`
  arguments greater than 65535 now throw a conversion error instead of
  producing a PCRE2-invalid pattern.
- ADG→ADG conversion of HTML filtering rules now merges combinations of
  deprecated special attribute selectors that cannot be represented as a
  chain of separate `:contains()` pseudo-classes into a single regex
  `:contains()` built from lookaheads. CoreLibs allows at most one literal
  and one regex `:contains()` per selector, and its argument scanner
  treats an unbalanced or quoted literal as the last argument of the
  chain, so e.g.
  `aces.gg$$script[tag-content="$('#alert').on('click'"][max-length="250"]`
  now converts to
  `aces.gg$$script:contains(/^(?=.{0,250}$)(?=.*\$\(#alert\'\)\.on\('click).*/s)`
  instead of the CoreLibs-rejected
  `aces.gg$$script:contains($('#alert').on('click'):contains(/^(?=.{0,250}$).*/s)`.
  Multiple `[tag-content]` values and multiple `[wildcard]` globs are
  AND-merged the same way (`$$div[tag-content="a"][tag-content="b"]` →
  `$$div:contains(/^(?=.*a)(?=.*b).*/s)`), while a literal that is safe
  to chain (non-empty, not starting with `/`, containing no quotes,
  parentheses, brackets, braces, backslashes or colons) is still emitted
  as a standalone `:contains()` followed by at most one regex
  `:contains()`. Converted special attribute pseudo-classes are now
  appended after pre-existing `:contains()` pseudo-classes of the same
  selector.
- `QuoteUtils.escapeAttributeDoubleQuotes()` and
  `QuoteUtils.unescapeAttributeDoubleQuotes()` no longer get stuck inside
  the first quoted attribute selector's value for the rest of the
  selector: an unpaired double quote now closes the value and leaves the
  nesting state. Previously, an attribute selector following a quoted one
  was handled as if it were still inside the first value, so the legacy
  `""` quote doubling there was paired with shifted quotes and escaped
  incorrectly. For example, the body of
  `msn.com$$li[class="hasimage"][tag-content="""NativeAdHeadlineItemViewModel"""][max-length="2000"]`
  previously failed to parse with
  `Expected '<ident-token>', but got '<string-token>'`; it now converts to
  `msn.com$$li[class="hasimage"]:contains(/^(?=.{0,2000}$)(?=.*"NativeAdHeadlineItemViewModel").*/s)`.

[4.3.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.3.0

## [4.2.1] - 2026-08-12

### Added

- New `value_optional_exception_only` compatibility table optional field for
  assignable modifiers whose value may be omitted only in exception rules,
  e.g. `$urltransform`, `$permissions`, etc.

### Changed

- Valueless modifiers are now invalid in blocking rules for `$urltransform`,
  `$csp`, `$permissions`, `$redirect`, `$redirect-rule` and `$removeheader` —
  the value may only be omitted in exception rules, e.g.
  `@@||example.com^$urltransform`.
- Valueless `$replace` is now valid in exception rules (previously rejected
  everywhere) but invalid in blocking rules.

### Fixed

- `redirect-rule` modifier `value_format` for AdGuard platforms was missing
  the `googletagmanager-gtm` entry (present in `redirect` modifier), causing
  `modifierValidator.validate()` to incorrectly reject valid
  `redirect-rule=googletagmanager-gtm` rules [FiltersCompiler#159].

[4.2.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.2.1
[FiltersCompiler#159]: https://github.com/AdguardTeam/FiltersCompiler/issues/159

## [4.2.0] - 2026-07-27

### Added

- $urltransform modifier support [#111].

[4.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.2.0
[#111]: https://github.com/AdguardTeam/tsurlfilter/issues/111

## [4.1.2] - 2026-07-24

### Fixed

- UBO → AdGuard conversion of `json-prune-fetch-response` and
  `json-prune-xhr-response` scriptlets: uBO key/value args for `propsToMatch`
  and `stackToMatch` are now remapped into AdGuard positional argument slots
  instead of being passed through positionally [FiltersCompiler#250].

[4.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.1.2
[FiltersCompiler#250]: https://github.com/AdguardTeam/FiltersCompiler/issues/250

## [4.1.1] - 2026-04-24

### Added

- uBO scriptlet compatibility mapping for `google-ima3`, enabling
  ADG→UBO and UBO→ADG conversion of `google-ima3`/`google-ima` scriptlet rules
  ([FiltersCompiler#274]).

[4.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.1.1
[FiltersCompiler#274]: https://github.com/AdguardTeam/FiltersCompiler/issues/274

## [4.1.0-beta.0] - 2026-04-21

## Added

- Path-in-domain syntax support for cosmetic rules [#169].

[4.1.0-beta.0]:https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.1.0-beta.0
[#169]: https://github.com/AdguardTeam/tsurlfilter/issues/169

## [4.0.4] - 2026-03-26

### Fixed

- Conversion of HTML filtering rule where `[tag-content]` value contains
  an escaped double quotes `"`.

[4.0.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.0.4

## [4.0.3] - 2026-03-24

### Fixed

- Combine `min-length` and `max-length` into single regexp
  during HTML filtering rule conversion [#187].

[4.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.0.3
[#187]: https://github.com/AdguardTeam/tsurlfilter/issues/187

## [4.0.2] - 2026-03-17

### Fixed

- Parsing of pseudo-class selectors containing attribute selectors,
  e.g., `:not([class])`.

[4.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.0.2

## [4.0.1] - 2026-02-19

### Added

- Export of `CssTokenStream`.
- `CssTokenStream.hasNativeCssPseudoClass()` for checking
  if there are any pseudo-classes that may be considered as extended
  but also supported natively as standard CSS, i.e. `:has()`, `:is()`, `:not()`.
- Improved HTML filtering rule syntax support which includes following [#96]:
    - Full CSS selector syntax support in parser, generator:
        - combinators (`<space>`, `>`, `+`, `~`, `,`),
        - pseudo-class selectors (e.g., `:nth-child(2n)`, `:first-of-type`, etc.),
        - attribute selector operators (`^=`, `$=`, `*=`, `~=`, `|=`),
        - attribute selector flags (e.g., `i`, `s`),
        - attribute selector value quoting (different quote styles and unquoted values).
    - [`:contains()`] pseudo-class support.
    - Conversion of [deprecated HTML filtering special attribute selectors] to [`:contains()`] pseudo-class.
    - `parseHtmlFilteringRuleBodies` option to `ParserOptions` which enables/disables
    parsing of CSS selector into AST nodes in HTML filtering rule bodies, defaults to `false`.

### Removed

- Serializer and Deserializer APIs.

[4.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v4.0.1
[#96]: https://github.com/AdguardTeam/tsurlfilter/issues/96
[`:contains()`]: https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules--contains
[deprecated HTML filtering special attribute selectors]: https://adguard.com/kb/general/ad-filtering/create-own-filters/#html-filtering-rules--special-attributes

## [3.4.3] - 2025-12-11

### Added

- Support of `googlesyndication.com/adsbygoogle.js` alias for
  `googlesyndication-adsbygoogle` in compatibility tables.
- Support for `prevent-innerHTML` scriptlet in compatibility tables.

[3.4.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.4.3

## [3.4.1] - 2025-11-28

### Added

- Export for `getHumanReadableProductName`.

### Fixed

- Improved platform names.

[3.4.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.4.1

## [3.4.0] - 2025-11-28

### Added

- Export for `AdblockProduct`.
- Export for `hasPlatformMultipleProducts`, `getProductGenericPlatforms`, `getProductSpecificPlatforms`,
  `platformToAdblockProduct`, `getPlatformsByProduct`, `getHumanReadablePlatformName`, `stringifyPlatforms`,
  `getAllPlatformNames` platform helpers.
- Export for `PLATFORM_NEGATION`, `PLATFORM_SEPARATOR` constants.
- Export for `PlatformsByProduct`, `AnyPlatform` types.

### Changed

- Modifier validator now accepts compatibility platforms mask instead of syntax.

### Fixed

- Type safety for `GenericPlatform` and `SpecificPlatform` by adding branded types.
- Improved `AnyPlatform` type by adding support for numeric values.
- Improved type safety for compatibility tables functions.

[3.4.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.4.0

## [3.3.1] - 2025-11-25

### Fixed

- Support for negative priority suffix in UBO redirects rules.

[3.3.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.3.1

## [3.3.0] - 2025-11-20

### Added

- Support for regexp in `domain` modifier [#105].
- `stringifyPlatforms` for stringifying compatibility table platforms.
- `getHumanReadablePlatformName` for getting a human-readable platform name.
- `AnyPlatform` type for representing any platform.

[3.3.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.3.0
[#105]: https://github.com/AdguardTeam/tsurlfilter/issues/105

## [3.2.5] - 2025-11-12

### Fixed

- Selector validation for single-letter HTML tags [#172].

[3.2.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.2.5
[#172]: https://github.com/AdguardTeam/tsurlfilter/issues/172

## [3.2.4] - 2025-10-17

### Added

- Support for `onParseError` callback in the parser.
- Support for `prevent-canvas` scriptlet in compatibility tables [FiltersCompiler#260].

[FiltersCompiler#260]: https://github.com/AdguardTeam/FiltersCompiler/issues/260

## [3.2.3] - 2025-08-28

### Fixed

- Conversion for unquoted legacy ExtCss attribute selectors.

## [3.2.2] - 2025-07-08

### Added

- UBO alias `ubo-nobab` for AdGuard *scriptlet* `prevent-bab`.

### Fixed

- Recognition of `uBO` modifier in a string with several colons.

[3.2.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.2.2

## [3.2.1] - 2025-05-28

### Added

- Support for converting HTML rules to uBlock syntax in the `RuleConverter`.

### Fixed

- Types for `NodeNext` module resolution.

[3.2.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.2.1

## [3.2.0] - 2025-05-22

### Added

- Support for converting HTML rules to uBlock syntax.

[3.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.2.0

## [3.1.5] - 2025-05-20

### Added

- UBO alias `nofab.js` for AdGuard *scriptlet* `prevent-fab-3.2.0`.

[3.1.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.5

## [3.1.4] - 2025-05-19

### Fixed

- Updated `zod` dependency to version `3.24.4` to resolve vulnerability warnings.

[3.1.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.4

## [3.1.3] - 2025-04-29

### Added

- Export of `FilterListGenerator` from `@adguard/agtree/generator`.

[3.1.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.3

## [3.1.2] - 2025-04-23

### Added

- Export of `FilterListConverter` and `RawRuleConverter`.

[3.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.2

## [3.1.1] - 2025-04-17

### Changed

- Proper conversion of the cosmetic rule separators to uBlock Origin format.
- Limit conversion of `ADG` scriptlets to `uBO` if no equivalents are available.

### Fixed

- Removed a space in the list of parameters in the `safari_cb_affinity` directive.

[3.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.1

## [3.1.0] - 2025-03-31

### Added

- Converter of `ADG` cosmetic rule modifier list to `uBO`.

[3.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.1.0

## [3.0.1] - 2025-02-28

The version is the same as [3.0.0-alpha.5], just removed `alpha` channel.

[3.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.1

## [3.0.0-alpha.5] - 2025-02-07

### Changed

- No `semver` usage in `agent-parser` to improve code speed, reduce bundle size
  and avoid issues with ESM imports.

[3.0.0-alpha.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.5

## [3.0.0-alpha.4] - 2025-02-03

### Changed

- Updated [@adguard/css-tokenizer] to `v1.2.0` which introduces the `hasToken` function.

[3.0.0-alpha.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.4

## [3.0.0-alpha.3] - 2025-01-30

### Changed

- Better usage of ESM pure imports for `tldts` dependency.

[3.0.0-alpha.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.3

## [3.0.0-alpha.2] - 2024-12-17

### Changed

- Switched to a pure ESM package.

[3.0.0-alpha.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.2

## [3.0.0-alpha.1] - 2024-12-11

### Changed

- The API is separated across entry points: `@adguard/agtree/parser`, `@adguard/agtree/generator`,
  `@adguard/agtree/converter`, `@adguard/agtree/validator`, `@adguard/agtree/compatibility-tables`,
  and `@adguard/agtree/utils`.

[3.0.0-alpha.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v3.0.0-alpha.1

### Fixed

- Missing children data in the deserializer for certain nodes.
- Add error messages for rules parsing errors.

## [2.3.0] - 2024-12-19

### Added

- Support for ABP-syntax CSS injection rules [tsurlfilter#143].

[2.3.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.3.0
[tsurlfilter#143]: https://github.com/AdguardTeam/tsurlfilter/issues/143

## [2.2.0] - 2024-11-27

### Removed

- `xregexp` library as a runtime dependency. It remains a development dependency for processing YAML files,
  enabling enhanced readability and maintainability of regex patterns through free-spacing mode and inline comments.
  However, xregexp is no longer bundled with the library to significantly reduce memory usage and bundle size,
  improving overall performance.
  The library now uses native ECMAScript regex patterns at runtime, ensuring compatibility
  without the additional overhead of xregexp. Related to [AdguardBrowserExtension#3037].

[2.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.2.0
[AdguardBrowserExtension#3037]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3037

## [2.1.4] - 2024-11-25

### Added

- Error messages for rules parsing errors.

### Fixed

- Missing children data in the deserializer for certain nodes.

[2.1.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.4

## [2.1.3] - 2024-10-21

### Fixed

- Optimized performance of parsing uBlock filter parameters [AdguardBrowserExtension#2962].

[AdguardBrowserExtension#2962]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2962
[2.1.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.3

## [2.1.2] - 2024-09-19

### Fixed

- `RegExpUtils.isRegexPattern()` if a regexp contains a slash inside the pattern.

[2.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.2

## [2.1.1] - 2024-09-19

### Fixed

- Optimized build size.

[2.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.1

## [2.1.0] - 2024-09-18

### Added

- `UboParameterListParser` to parse uBO parameter lists, like scriptlet parameters.

### Changed

- Scriptlet injection parser now requires quotes for AdGuard scriptlets and uses `UboParameterListParser` for uBO
  scriptlets to provide more consistent parsing.

[2.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.1.0

## [2.0.2] - 2024-09-10

### Fixed

- Handling last position in `PositionProvider`.

### Removed

- Browser-specific builds. If you need to use AGTree in browser environment, you can use jsDelivr's automatic builds
  or bundlers like Webpack / Rollup / ESBuild without any issues, AGTree does not have any non-browser-compatible code.

[2.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.0.2

## [2.0.1] - 2024-09-06

### Added

- Support for uBO's legacy `script:inject` mask.
- Support for uBO's redirect priority in the compatibility table name normalization.
- `resource_types` field to the redirects compatibility table.
- Support for converting network rules to uBO syntax.

### Fixed

- Conversion for uBO's `rc` and `ra` scriptlets.
- Converter now unescape scriptlet separators from the previous rule, if needed,
  e.g. it unescapes commas when converting from uBO to AG syntax.

[2.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.0.1

## [2.0.0] - 2024-08-15

### Added

- Integrated [@adguard/css-tokenizer] package.
- Adjustable syntax parsing. This makes possible to disable parsing of uBO and ABP syntaxes, which can be useful when
  parsing known-syntax filters.
- `PositionProvider` to convert offsets to line/column pairs.
- `OutputByteBuffer` and `InputByteBuffer` utility classes.
- Binary serialization / deserialization for AST nodes. Practically, this means adding `serialize` and `deserialize`
  methods to AGTree classes.
- `decodeTextPolyfill` and `encodeIntoPolyfill` utility functions.
- `includeRaws` parser option.
- `HostRuleParser` parser class to make it possible to parse host-like rules to `HostRule` node.
- Compatibility table API.
- Compatibility table wiki, which is generated via the compatibility table API.
- Protected Audience API directives to `$permissions` modifier validator.
- Possibility to convert scriptlet rules to uBO syntax.
- Performance benchmarking.

### Changed

- Reworked CSS parsing. Now it is based on `@adguard/css-tokenizer` package, and only necessary parts of CSS are parsed.
- Consistent signature for all parser classes: `ParserClass.parse(source, options)`.
- Location parsing now optional. It can be disabled by passing `isLocIncluded: false` option to the parsers. This
  reduces memory consumption and improves performance if location is not needed.
- Modifier node's `modifier` property renamed to `name`.
- `ScriptletInjectionBodyParser` divided into `AdgScriptletInjectionBodyParser`, `UboScriptletInjectionBodyParser`
  and `AbpSnippetInjectionBodyParser`.
- Locations (`offset`, `line`, `column`) are changed to only one `offset` value. If you need to get line/column, you
  should use `PositionProvider` class.
- Parser functions signature to `parse(source, options, baseOffset, ...additionalArgs)`.
- Removed `Parameter` node from the AST and replaced it with `Value` node.
- If a parameter is empty, it parsed as `null` instead of empty string.
- `SimpleCommentParser` now has a separate class.
- Logical operator types are now consistent, we only use the `OperatorValue` enum.
- Reworked the compatibility table structure.
- Library now use CJS.
- `version` export renamed to `AGTREE_VERSION`.

### Removed

- `@adguard/scriptlets` library. It is not needed anymore, because AGTree now has its own compatibility tables.
- `css-tree` library. It is not needed anymore, because AGTree now uses `@adguard/css-tokenizer` package.
- `##^`/`#@#^` and `##+`/`#@#+` from the cosmetic rule separator finder. Instead, `##`/`#@#` is used, and the `^`/`+` is
  checked in the body parser.

### Fixed

- HTML rule converter now correctly handles the new `:contains()` syntax.
- Location handling for `FilterListParser`.
- Performance issues.

[2.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/agtree-v2.0.0

## 1.1.8 - 2024-04-24

### Added

- Export path for type declarations.
- Support for `fenced-frame-src`, `referrer`, `require-trusted-types-for`, `script-src-attr`, `script-src-elem`,
  `style-src-attr`, `style-src-elem`, `trusted-types` CSP directives for `$csp` modifier validation: [#126].

[#126]: https://github.com/AdguardTeam/tsurlfilter/issues/126

## 1.1.7 - 2023-11-07

### Added

- Support of `referrerpolicy` modifier [#98].

[#98]: https://github.com/AdguardTeam/tsurlfilter/issues/98

## 1.1.6 - 2023-09-22

### Changed

- Converter now returns an object with `result` and `isConverted` properties instead of just `result`.
- Filter list converter now accepts a second argument `tolerant` which allows
  to convert filter lists with invalid rules.

### Added

- `RawRuleConverter` class for converting raw rules.
- `RawFilterListConverter` class for converting raw filter lists.

### Fixed

- Improved converter's performance.

## 1.1.5 - 2023-09-05

### Changed

- Validation of `$csp` and `$permissions` modifiers value
  by custom pre-defined validator instead of regular expression.

### Added

- Exports to `package.json`.

## 1.1.4 - 2023-08-30

### Fixed

- Validation of `$redirect` and `$replace` modifiers by `ModifierValidator.validate()`.

## 1.1.3 - 2023-08-28

### Added

- Validation of modifier values due to `value_format`.

## Changed

- `ModifierValidator.validate()` result type `ValidationResult` — `valid` property instead of `ok`.

## 1.1.2 - 2023-08-14

### Fixed

- Compatibility tables validation of ABP syntax `$rewrite`.
- Detecting closing parenthesis in ADG/uBO scriptlets while parsing.

## 1.1.1 - 2023-08-11

### Fixed

- Validation of assignable modifiers which may be used without a value.

## 1.1.0 - 2023-08-10

### Added

- Compatibility tables for modifiers.
- Validator for modifiers.
- Basic rule converter.
- New utils (regex, quotes).

### Changed

- Updated dependencies.
- Improved library build.
- Improved CSSTree utils.
- Export CSSTree utils.
- Store raw data while parsing.
- General code improvements.

### Fixed

- Package metadata.
- Type import/export.
- Modifier list parsing.
- Scriptlet parsing.
- Metadata parsing.

## 1.0.1 - 2023-05-24

### Added

- Migrated parser from AGLint to a separate package.

[@adguard/css-tokenizer]: ../css-tokenizer/CHANGELOG.md
