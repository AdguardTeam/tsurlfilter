# TSUrlFilter Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased wip v5.7

### Added

- `NetworkRule.getReason()` returns the unescaped value of the `$reason`
  modifier [#163]. The modifier is passive, requires `$document`, and its
  value must not be empty.
- Added `NetworkRule.isPatternPathIndependent()` — it reports whether a rule
  pattern matches the whole host regardless of the path and the query.
- Added `normalizeAllowlistDomain()` — it turns an allowlist entry into the domain
  it describes: lower case, without the scheme, the credentials, the port, the path,
  the query or the fragment that an imported or an old entry may carry, and without
  the `www.` prefix and the root label dot the generated rule covers anyway.
- Added `SimpleRegex.parseHostWithPort()`, `SimpleRegex.isPlainHost()`,
  and `SimpleRegex.stripHostPort()` host helpers.
- Added APIs to support preregistration of scriptlets and JavaScript rules.

### Changed

- Improved asynchronous engine creation performance.

### Deprecated

### Removed

### Fixed

- A `$to` rule combined with `$denyallow` is now rejected even when it also
  uses `$urltransform`, `$removeparam`, `$removeheader`, `$permissions` or
  `$header`, e.g.
  `||ads^$urltransform=/a/b/,to=~example.com,denyallow=example.org`.
- Hostname patterns with upper-case letters, such as
  `||EXAMPLE.COM^$removeparam=x`, now match.
- Domain-anchored patterns with a non-default port, such as
  `||example.com:8080^`, now match requests to that host and port.
- Domain-anchored patterns with a bracketed IPv6 host, such as `||[::1]^`,
  now match requests to that host.
- Rules with an upper-case `$domain` value, such as
  `path$domain=EXAMPLE.COM`, now match.
- Removed stale UMD, IIFE, and CommonJS entry points from `package.json`.
- Allowlist rules generated for a domain are now anchored to the URL host, so an
  entry for `example.com` no longer disables filtering on hosts that only start
  with it, e.g. `example.community` or `example.com.evil.org`, and no longer
  matches a URL that merely contains `//example.com` in its path or query. A
  `*.example.com` entry keeps the same host boundary, so it no longer covers such
  hosts either.
- Allowlist entries are lowercased and their regexp metacharacters are escaped, a
  URL with credentials or a root label dot (`https://user:pass@example.com/`,
  `https://example.com./`) is matched by its host, and entries without a domain — a
  bare `*.`, `*` or `**` — are rejected instead of producing a rule that matched
  every URL (`*.`) or only URLs containing `www.` (`*`).
- An entry that carries a URL is reduced to the domain it names, so
  `example.com/path`, `example.com?x=1`, `example.com:8080`,
  `https://user@example.com./` and `example.com\path` all cover `example.com`,
  while `www.*` keeps its prefix and covers the hosts under `www.`.
- A `*` inside an allowlist entry now matches within the host only, so `example.*`
  no longer allowlists `https://example.com@evil.org/` and `*example.com` no longer
  matches `https://evil.org//example.com/`. The `*.` form is anchored the same way,
  so `*.example.*` and the MV3 `*.` twin of `*example.com` keep their host boundary
  too.
- CSS injection rules: forbidden CSS functions (`url()`, `image-set()`,
  `image()`, `cross-fade()` and their `-webkit-*` variants) now match
  case-insensitively, so mixed-case function names such as `URL("...")` or
  `Image-Set("..." 1x)` can no longer be used to load external resources.
- Fixed matching of `$domain` lists containing regular expressions, escaped
  separators or uppercase names.
- Fixed case-sensitive matching for `$match-case` rules with wildcard patterns.
- `$popup` rules now follow rule priority instead of the filter list order,
  so `@@||example.com^$popup,important` overrides `||example.com^$popup`.
- `$stealth` rules now follow rule priority when several match, so
  `@@||example.org^$important,stealth=referrer` overrides
  `@@||example.org^$stealth=referrer` in the filtering log.
- A `$stealth` exception with only unsupported values, e.g.
  `@@||example.org^$stealth=webrtc`, no longer disables Stealth Mode for the
  site.
- A valueless `$stealth` exception, e.g. `@@||example.org^$stealth`, now also
  disables self-destructing cookies for the site.
- Cosmetic exceptions (`$elemhide`, `$generichide`, `$specifichide`,
  `$jsinject`) no longer allow requests blocked by network rules or cancel
  `$redirect` and `$popup` rules, e.g. `||ads.example.com^` now applies next
  to `@@||example.com^$generichide` [AdguardBrowserExtension#3006].
- Rule texts returned by `Engine.retrieveRuleText()`, rules held in
  `MatchingResult` and `CosmeticResult`, and the originals and conversion
  errors of a `FilterList` no longer keep the whole filter list text in
  memory.
- `$to` rules that list both permitted and excluded domains, e.g.
  `$to=example.com|~sub.example.com`, now apply only to the permitted
  domains except the excluded ones, as implemented in CoreLibs.
- `$to` values with internationalized domains, e.g.
  `$to=example.рф|~www.example.рф`, now apply to requests whose URL host is
  written in punycode, as in Manifest V3.
- A permitted bare `*` in `$to`, e.g. `$to=*`, now applies to every request,
  including a request to an IP address.

- `$to` regexp values now match as written: an escaped `|` stays inside the
  regexp and its case is kept, e.g. `$to=/foo\D\.bar/` or
  `$to=/a\.(com\|org)/`. Invalid ones, e.g. `$to=/(/` or
  `$to=~/a\/|example.org`, are now rejected.

- HTML filtering and CSS injection rules that contain a right parenthesis
  or the other quote character inside a single-quoted `:xpath()` literal now
  load and convert, e.g. `##^div:xpath(//div[contains(text(),')')])` and
  `#?#div:xpath(//div[contains(text(),')')]):style(color:red)`. A
  double-quoted literal that ends with a reverse solidus loads and converts
  as well, e.g. `##^div:xpath(//div[@a="C:\"])` (via
  [@adguard/agtree]). Previously such rules failed to parse or convert with a
  syntax error.

- `SimpleRegex.isRegexPattern()` now rejects a pattern whose closing slash
  is escaped, e.g. `/a\/`, and the bare delimiters `/` and `//`. It counts
  the consecutive backslashes before the closing slash: an odd count
  escapes the slash, an even count does not. `$path` and `$url` values
  with an escaped closing slash, e.g. `[$path=/a\/]example.com##.foo`, are
  no longer regexps. The engine matches them as plain patterns, so they
  match their literal text instead of compiling to an invalid regexp and
  never matching. For `http` and `https` URLs, the URL parser keeps a
  backslash only in the query or fragment, so the example matches
  `https://example.com/?q=/a\/`, not a page path. `/` still matches every
  path as a plain pattern, while `[$path=//]` used to match every path and
  now matches only relative URLs that contain `//`.

- `$domain` and `$denyallow` values whose unclosed regexp literal is
  followed by another list item, e.g. `$domain=~/a\/|example.org` and
  `$domain=~/|example.org`, are now rejected by the list parser with
  `Unclosed regexp literal, no closing delimiter found` (via
  [@adguard/agtree]). Previously the parser kept the rest of the list in
  one value that could not match a host, so a negated value left an empty
  restriction and the rule applied on every site.
  `DomainModifier` now rejects a single trailing `$domain` or `$denyallow`
  value that starts with a slash and is not a regexp literal with
  `Invalid regular expression as domain pattern`. Before, the bare
  delimiters `/` and `//` compiled to an empty regexp that matched every
  domain, a value with an escaped closing slash failed to compile and was
  rejected with the same message, and a slash-leading value without a
  closing slash became a plain domain that never matched a host, so a
  negated value left an empty restriction and the rule applied on every
  site. A value that ends with an escaped backslash, e.g. `/a\\/`, stays a
  regexp literal.

- Bare `$removeparam` rules no longer treat a `?` inside a hash fragment as a
  query delimiter, so `https://example.com/page#route?param=1` stays unchanged.
  They also keep the hash fragment when they remove a real query string, e.g.
  `https://example.com/page?a=1#section` becomes
  `https://example.com/page#section` instead of `https://example.com/page`.

- uBO→ADG conversion of HTML filtering `:has-text()` and `:contains()` now
  unquotes the argument and matches it case-insensitively, e.g.
  `##^script:has-text("admc")` becomes `$$script:contains(/admc/i)` (via
  [@adguard/agtree]). The case-insensitive match folds ASCII case only.
  Chained text constraints of one element selector are merged into a single
  `:contains()` regexp, because CoreLibs rejects an element selector with more
  than one regexp `:contains()`. A plain text stays case-insensitive in a
  merged chain. The merged regexp keeps the `i` flag unless a constraint in the
  chain needs a case-sensitive match. In such a mixed chain, a
  case-insensitive regexp becomes case-sensitive, because the merged regexp has
  a single flag set.

- A document-wide allowlist rule, e.g. `@@||example.org^$document`, now
  disables the `$removeparam` rules it outranks, so the page URL is no longer
  cleaned when the user allowlists the site. A `$removeparam` rule with
  `$important` still applies.

- Extended CSS pseudo-class arguments with a right parenthesis inside a quoted
  value now load in these shapes: `example.com$$div:matches-attr(data-x="a)b")`
  and `example.com$$div:contains(Ready: "a)b"):contains(/two/)`
  (via [@adguard/agtree]).

- A document-wide allowlist rule, e.g. `@@||example.org^$document`, now also
  disables the `$removeheader` rules it outranks, so headers stay in place on
  the allowlisted page. A `$removeheader` rule with `$important` still
  applies.

- A document-wide allowlist rule, e.g. `@@||example.org^$document`, now also
  disables the `$urltransform` rules it outranks, so the page URL is no longer
  rewritten on an allowlisted site. A `$urltransform` rule with `$important`
  still applies.

- A document-wide allowlist rule, e.g. `@@||example.org^$document` or
  `@@||example.org^$urlblock`, now disables all `$cookie` rules on the page,
  even when a higher-priority rule such as `@@||example.org^$important` or
  `@@||example.org^$content,important` also matches.

- A document-wide allowlist rule, e.g. `@@||example.org^$document` or
  `@@||example.org^$urlblock`, now also disables the blocking rules it
  outranks on the page and in its frames when a higher-priority rule such as
  `@@||example.org^$content,important` also matches.

- A `$genericblock` exception now keeps the generic blocking rules it
  outranks disabled when a `$content` exception also matches the page.

- Fixed `$replace` and `$urltransform` rules with an escaped comma: `\,` is now
  a literal comma in the regexp and in the replacement, e.g.
  `||example.org^$replace=/Example Domain/Example\, Domain/` inserts
  `Example, Domain` [AdguardBrowserExtension#3019].

### Security

[AdguardBrowserExtension#3019]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3019

## [7.0.1] - 2026-12-11

### Changed

- Updated [@adguard/scriptlets] to `v3.0.1`.

[7.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v7.0.1

## [7.0.0] - 2026-12-10

### Changed

- **BREAKING:** `engines.node` now requires Node.js `^22.23.5 || ^24.22.1 || >=26.12.1`.
  Older Node.js versions are no longer supported.

### Fixed

- HTML filtering rules with a right parenthesis inside a regexp character
  class now load, e.g. `$$div:contains(/a[)]b/)` and
  `##^div:has-text(/a[)]b/)` (via [@adguard/agtree]). uBO `:contains()` rules
  such as `##^div:contains(foo)` are no longer reported as a conversion error.

### Security

[#163]: https://github.com/AdguardTeam/tsurlfilter/issues/163
[AdguardBrowserExtension#3006]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3006
[7.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v7.0.0

## [6.1.0] - 2026-11-12

### Added

- Added the `fingerprinting` value for `$stealth`
  (`StealthOptionName.Fingerprinting`).
- Added `Engine.getDocumentOrStealthExceptionRules()` to retrieve `$stealth`
  and `$document` exceptions with `$badfilter` applied.
- Support of uBlock Origin `:remove-attr()` and `:remove-class()` pseudo-classes:
  rules with them are recognized as Extended CSS and passed to the Extended CSS
  engine [AdguardBrowserExtension#3538].

### Changed

- Escaped regular-expression domains in non-basic `[$domain=...]` rules now
  match correctly, while basic rules and classic cosmetic domain lists retain
  their regexp escapes [#190].
- Regexp domains now match case-insensitively without changing escape tokens
  such as `\D` into `\d`.
- Updated [@adguard/agtree] to `v4.4.0`.
- Updated [@adguard/css-tokenizer] to `v1.3.0`.
- Updated `tldts` to `v7.0.32`.

### Fixed

- `$badfilter` incorrectly negated rules with different values of value-bearing
  modifiers, e.g. `||example.com^$removeparam=foo,badfilter` cancelled
  `||example.com^$removeparam=bar`. A `$badfilter` now disables a rule only when
  the whole modifier list is written the same way — names, values, their order
  and repeats, `$permissions` included — so `$redirect-rule` is no longer treated
  as `$redirect`, and spellings that are equivalent after parsing (e.g.
  `Set-Cookie` and `set-cookie`) do not negate each other.
- `$badfilter` with `$domain` still disables the rule it refers to for the
  domains present in both lists, but regular expression domains now keep their
  case, so `$domain=/A/` no longer cancels `$domain=/a/`. This exception applies
  only while neither rule has a negated `~domain`; otherwise the whole text is
  compared. In this case the position of `$domain` is not compared, unlike the
  position of every other modifier, so
  `||example.com^$domain=example.com,script,badfilter` cancels
  `||example.com^$script,domain=example.com`.
- Fixed cosmetic rules with multiple domains in the `$domain` modifier not
  applying on permitted domains [AdguardBrowserExtension#3605].
- Fixed duplicate cosmetic rule matches for overlapping domain restrictions
  [AdguardBrowserExtension#3605].
- Domain-scoped cosmetic and JavaScript rules not matching hosts with labels
  ending in an underscore. With `tldts` 5 such hosts had no domain, so
  `thirdParty` was `null` for their requests: `$third-party` rules did not
  apply and `$~third-party` rules did.
- `:contains()` regexp arguments in HTML filtering rules that end with an
  escaped backslash (`/foo\\/`) or have one in a character class (`/[\\]/`)
  are now compiled as regexps instead of being matched as text. The last slash
  is the delimiter now, so `:contains(/foo/bar/)` is also read as a regexp,
  while 6.0.4 matched it as text.
- `[tag-content]` values that CoreLibs reads as a regular expression, e.g.
  `/ads/`, now match the literal text in HTML filtering rules (via
  [@adguard/agtree]): `FilterList` converts raw rules with
  `RawRuleConverter.convertToAdg()` on load, so
  `$$div[tag-content="/ads/"]` no longer matches a plain `ads` substring.
- `:contains()` regexp arguments in HTML filtering rules now ignore all
  flags except `i`, `s`, and the Unicode flags `u` and `v`. Matching is
  stateless and does not depend on the previously matched element.
- Empty `:contains()` arguments in HTML filtering rules are now rejected.
- `:-abp-contains()` and `:has-text()` are now treated as aliases of
  `:contains()` in HTML filtering rules.
- HTML filtering exception rules now cancel blocking rules with an equivalent
  body, regardless of attribute value quoting and of the `:contains()`,
  `:-abp-contains()`, and `:has-text()` aliases.
- Spaces around a quoted HTML filtering `:contains()` argument are no longer
  trimmed (via [@adguard/agtree]): the argument is the raw text between the
  pseudo-class parentheses, so `$$div:contains( "foo" )` now matches the text
  `"foo"` with a space on each side.

[#190]: https://github.com/AdguardTeam/tsurlfilter/issues/190
[AdguardBrowserExtension#3538]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3538
[AdguardBrowserExtension#3605]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3605
[6.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v6.1.0

## [6.0.4] - 2026-10-15

### Changed

- `:contains()` arguments of HTML filtering rules are now handled exactly
  like CoreLibs does: the argument is the raw text between the parentheses
  of the pseudo-class, so wrapping quotes of any kind (e.g.
  `:contains('advert')` or `:contains("...")`) are literal characters of
  the matched text, never a transport encoding. An argument that looks like
  a `/regexp/` is compiled to a `RegExp`, everything else is matched as a
  literal substring. Unbalanced arguments, e.g.
  `$$script:contains((function(g,b,a,c,e,d)`, are now parsed and matched
  as-is, mirroring CoreLibs [#96].
- Updated [@adguard/agtree] to `v4.3.0`.

[6.0.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v6.0.4

## [6.0.3] - 2026-08-25

### Changed

- Valueless `$urltransform` modifier now throws a `SyntaxError` in blocking
  rules, e.g. `||example.com^$urltransform` is invalid, and remains valid
  in exception rules, e.g. `@@||example.com^$urltransform`.
- Updated [@adguard/agtree] to `v4.2.1`.
- Updated [@adguard/scriptlets] to `v2.5.1`.

[6.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v6.0.3

## [6.0.2] - 2026-07-28

### Added

- Added support for `UrlTransformModifier` [#111].
- `FilterListConversionError` interface, `FilterList.getConversionErrors()`
  and `Engine.getConversionErrors()` methods.

### Changed

- **BREAKING: `FilterList`** - constructor signature changed from
  `(content, data?)` to `(content, filterId?, data?)`.
- Added MV3 `$urltransform` test coverage for ignored `/g` flag behavior and
  single-winner priority handling when multiple redirect rules match.
- Replaced wildcard re-export of `url-transform-modifier` in the public API
  barrel with an explicit `UrlTransformModifier` export.
- Replaced `NetworkRuleOption` and `NetworkRuleGroupOptions` enums with
  `{ lo, hi }` two-word bitfield type aliases and const objects, supporting
  up to 62 independent flag bits (previously limited to 31). No behavioral
  changes.
- Updated [@adguard/assistant] to `v4.4.12`.
- Updated [@adguard/agtree] to `v4.2.0`.
- Updated [@adguard/scriptlets] to `v2.5.0`.

### Removed

- Declarative converter (`@adguard/tsurlfilter/es/declarative-converter`
  sub-path export) — moved to the dedicated `@adguard/dnr-converter` package.
- Declarative converter utilities
  (`@adguard/tsurlfilter/es/declarative-converter-utils` sub-path export) —
  moved to `@adguard/dnr-converter`.
- CLI (`tsurlfilter` bin and `@adguard/tsurlfilter/cli` export) — the
  `dnr-converter` binary from `@adguard/dnr-converter` replaces it.
- `@adguard/re2-wasm` peer dependency (was only required by the old declarative
  converter).

### Fixed

- Scriptlet exception rules with comma-containing arguments now work correctly
  ([AdguardBrowserExtension#3533]).
- Expanded wildcard TLD domains in DNR conversion for `$domain` and `$to`
  modifiers [#189].
- Regex domains in the `$domain` modifier with multiple escaped separators
  (e.g. `/example\d*\.(live\|com\|icu\|org)$/`) not matching any domain,
  because only the first escaped separator was unescaped.

[6.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v6.0.2
[#111]: https://github.com/AdguardTeam/tsurlfilter/issues/111
[#189]: https://github.com/AdguardTeam/tsurlfilter/issues/189
[AdguardBrowserExtension#3533]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3533

## [5.0.1] - 2026-04-24

### Changed

- Updated [@adguard/scriptlets] to `v2.4.2`.

[5.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v5.0.1

## [5.0.0-beta.1] - 2026-04-17

### Changed

- **BREAKING: `IRuleSet.getBadFilterRules()` and `IRuleSet.getRulesHashMap()` are now async**
  (return `Promise` instead of synchronous values). This enables lazy loading of heavy
  metadata from the provider, significantly reducing memory usage.
- Added `RuleSetMetadataProvider` type for lazy loading of `badFilterRules` and `rulesHashMap`.
- Added `IRuleSet.unloadMetadata()` method to free heavy metadata (badFilterRules, rulesHashMap)
  from memory. The metadata will be lazy-loaded from the provider on the next access.
- `RuleSet` constructor now accepts `RuleSetMetadataProvider` instead of eager `badFilterRules`
  and `rulesHashMap` parameters.
- Updated [@adguard/scriptlets] to `v2.4.0-beta`.

### Fixed

- `$removeparam` rules not stripping all tracking parameters
  when multiple rules match the same URL in MV3 [AdguardBrowserExtension#3444].

[5.0.0-beta.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v5.0.0-beta.1
[AdguardBrowserExtension#3444]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3444

## [4.0.5] - 2026-03-26

### Changed

- Updated [@adguard/agtree] to `v4.0.4`.

[4.0.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v4.0.5

## [4.0.4] - 2026-03-24

### Changed

- Updated [@adguard/agtree] to `v4.0.3`.
- Updated [@adguard/scriptlets] to `v2.3.1`.

[4.0.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v4.0.4

## [4.0.3] - 2026-03-18

### Changed

- Updated [@adguard/agtree] to `v4.0.2`.
- Updated [@adguard/scriptlets] to `v2.3.0`.

### Fixed

- $badfilter incorrectly negates rules with different $denyallow values [AdguardBrowserExtension#3428].

[4.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v4.0.3
[AdguardBrowserExtension#3428]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3428

## [4.0.2] - 2026-02-19

### Changed

- Updated [@adguard/agtree] to `v4.0.1`.
- Updated [@adguard/scriptlets] to `v2.2.16`.

[4.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v4.0.2

## [4.0.1] - 2026-02-17

### Fixed

- `Engine.createAsync` using `setTimeout` (macrotask)
  instead of `Promise.resolve()` (microtask)
  for yielding to the UI thread between rule-loading chunks.
- Parsing cosmetic rules with `$path` modifier.

[4.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v4.0.1

## [4.0.0] - 2026-01-26

### Added

- Support of `$header` modifier in declarative converter.
- Support of `:has()` pseudo-class as standard CSS conditionally:
    - if there are no other extended pseudo-classes in the selector, or
    - if the `#?#` separator is explicitly used in the rule [AdguardBrowserExtension#2587].
- **New `FilterList` class** for managing filter lists with automatic rule conversion.
    - Provides O(1) access to original rules via conversion data.
    - Automatically converts rules to AdGuard format using `RawRuleConverter.convertToAdg()`.
    - Supports bidirectional mapping between converted and original rules.
- **Engine factory methods** `Engine.createSync()` and `Engine.createAsync()` for creating engine instances.
- **Async engine creation** support to avoid UI blocking during rule loading.
- New `retrieveOriginalRuleText()` method on `Engine` for retrieving unconverted rule text.
- Full CSS selector syntax support in HTML filtering rules [#96].
- `getHtmlSelectorList()` method to `CosmeticRule` class to retrieve
  the list of CSS selectors used in HTML filtering rules.

### Changed

- Updated [@adguard/agtree] to `v4.0.0`.
- **BREAKING: Refactored Engine API** - replaced constructor with factory methods.
    - Use `Engine.createSync(options)` instead of `new Engine(ruleStorage)`.
    - Use `Engine.createAsync(options)` for async initialization.
- **BREAKING: Replaced `FilterListPreprocessor` with `FilterList`**.
    - `FilterList` handles rule conversion automatically.
    - Provides simpler API with `getContent()`, `getOriginalContent()`, etc.
- **BREAKING: Replaced `BufferRuleList` with `FilterRuleList`**.
    - `FilterRuleList` works with `FilterList` instances.
    - Simplified internal architecture.
- **BREAKING: Removed `allowlist-creator` module**.
- Refactored `CosmeticEngine` and `NetworkEngine` to use factory pattern internally.
- Improved rule storage architecture with new scanner and reader implementations.
- Enhanced performance with optimized lookup tables and rule indexing.

### Removed

- **BREAKING: `FilterListPreprocessor` class** - use `FilterList` instead.
- **BREAKING: `BufferRuleList` class** - use `FilterRuleList` with `FilterList` instead.
- **BREAKING: Direct `Engine` constructor** - use `Engine.createSync()` or `Engine.createAsync()`.

### Fixed

- Apply $document blocking rule even if specific exception rule is present [AdguardBrowserExtension#3262].
- The extension got an unexpected error on `[::]:8000` [AdguardBrowserExtension#3360].

[4.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v4.0.0
[AdguardBrowserExtension#2587]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2587
[AdguardBrowserExtension#3262]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3262
[AdguardBrowserExtension#3360]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3360
[#96]: https://github.com/AdguardTeam/tsurlfilter/issues/96

## [3.5.2] - 2025-12-16

### Changed

- Updated [@adguard/agtree] to `v3.4.3`.
- Updated [@adguard/scriptlets] to `v2.2.14`.

[3.5.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.5.2

## [3.5.1] - 2025-11-26

### Changed

- Updated [@adguard/agtree] to `v3.3.1`.
- Updated [@adguard/scriptlets] to `v2.2.13`.

[3.5.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.5.1

## [3.5.0] - 2025-11-20

### Added

- Support for regexp patterns in cosmetic rules.
- Support for regexp in `domain` modifier [#105].

### Changed

- Updated [@adguard/agtree] to `v3.3.0`.

[3.5.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.5.0
[#105]: https://github.com/AdguardTeam/tsurlfilter/issues/105

## [3.4.8] - 2025-11-12

### Changed

- Updated [@adguard/agtree] to `v3.2.5`.
- Updated [@adguard/scriptlets] to `v2.2.12`.

[3.4.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.8

## [3.4.7] - 2025-10-17

### Changed

- Updated [@adguard/agtree] to `v3.2.4`.
- Updated [@adguard/scriptlets] to `v2.2.11`.

[3.4.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.7

## [3.4.6] - 2025-09-11

### Changed

- Updated [@adguard/agtree] to `v3.2.3`.
- Updated [@adguard/scriptlets] to `v2.2.10`.

[3.4.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.6

## [3.4.5] - 2025-07-10

### Added

- `MatchingResult.getDocumentBlockingResult()` method.

[3.4.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.5

## [3.4.4] - 2025-07-09

### Added

- Possibility to pack additional properties into metadata ruleset.

[3.4.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.4

## [3.4.3] - 2025-07-08

### Changed

- Updated [@adguard/scriptlets] to `v2.2.8`.
- Updated [@adguard/agtree] to `v3.2.2`.

[3.4.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.3

## [3.4.2] - 2025-07-03

### Fixed

- Marked `unsafeRules` in Ruleset as optional to keep backward compatibility.

[3.4.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.2

## [3.4.1] - 2025-07-02

### Added

- Possibility to exclude unsafe rules from rulesets and save them to the metadata of rulesets
  for use "skip review" feature in CWS.
- Export of `isSafeRule` from `declarative-converter-utils`.

### Fixed

- CLI was not worked since switch to ESM builds.
- `unsafeRulesCount` is added for rulesets after the conversion.

[3.4.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.1

## [3.4.0] - 2025-06-06

### Added

- Compatibility of `$header` modifier with `$match-case`
  and `$third-party` modifiers in MV2 [AdguardBrowserExtension#2942].

### Changed

- Updated [@adguard/logger] to `v2.0.0`.
- Updated [@adguard/scriptlets] to `v2.2.7`.

### Removed

- `getText` and `getUsedOptionNames` methods from `NetworkRule` class.

[3.4.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.4.0
[AdguardBrowserExtension#2942]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2942

## [3.3.4] - 2025-05-28

### Changed

- Updated [@adguard/agtree] to `v3.2.1`.

### Fixed

- Types for `NodeNext` module resolution.

[3.3.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.3.4

## [3.3.3] - 2025-05-22

### Changed

- Updated [@adguard/agtree] to `v3.2.0`.

### Fixed

- Internal code for source rule finding from rulesets.

[3.3.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.3.3

## [3.3.2] - 2025-05-19

### Changed

- Updated [@adguard/agtree] to `v3.1.4`.

### Fixed

- Updated `zod` dependency to version `3.24.4` to resolve vulnerability warnings.

[3.3.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.3.2

## [3.3.1] - 2025-05-15

### Changed

- DNR converter now keep IDs of converted rules the same between launches
  if text of the rule is the same.

[3.3.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.3.1

## [3.3.0-alpha.0] - 2025-04-30

### Changed

- Updated [@adguard/agtree] to `v3.1.3`.

### Removed

- Byte ranges management for rulesets.

[3.3.0-alpha.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.3.0-alpha.0

## [3.2.3] - 2025-04-15

### Fixed

- `fetchExtensionResourceText` util — enforce min byte range length when fetching resources
  [AdguardBrowserExtension#3128].

[3.2.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.2.3
[AdguardBrowserExtension#3128]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3128

## [3.2.2] - 2025-03-31

### Changed

- Updated [@adguard/agtree] to `v3.1.0`.

[3.2.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.2.2

## [3.2.1] - 2025-03-06

### Changed

- Updated [@adguard/scriptlets] to `v2.1.6`.

[3.2.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.2.1

## [3.2.0] - 2025-02-28

### Added

- Unload methods for `RuleSet` and `Filter` in the declarative converter.
- `retrieveRuleNode` method to `Engine` class for retrieving rule nodes by their filter id and index.

### Changed

- Updated [@adguard/agtree] to `v3.0.1`.
- Updated [@adguard/scriptlets] to `v2.1.5`.

### Fixed

- Reworked the shortcut extractor for regular expressions. It now correctly handles disjunctions,
  named groups, character classes, and other complex patterns. [AdguardBrowserExtension#3105].

[3.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.2.0
[AdguardBrowserExtension#3105]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3105

## [3.1.0-alpha.8] - 2025-01-30

### Added

- Metadata declarative rule to hold additional information about the filter list.
  It is a special rule at the beginning of the ruleset that contains metadata, e.g.
  raw filter list rules, declarative metadata, lazy metadata, conversion map, source map, etc.
- Byte range maps. This feature allows retrieving only specific parts of the ruleset `.json` file, saving memory
  and improving performance.
- Optional property `maxNumberOfUnsafeRules` to `DeclarativeConverterOptions`
  for unsafe rules (only for dynamic rulesets).

### Changed

- Drop UMD support, now only ESM builds.
- Updated [@adguard/agtree] to `v3.0.0-alpha.3` which improves the bundle size
  and performance.
- Updated [@adguard/scriptlets] to `v2.1.4` which improves the bundle size and
  performance.

### Fixed

- URI encoded `$removeparam` value is not removed in MV3 [AdguardBrowserExtension#3014].
- `$removeparam` fails to match encoded URL params in MV2 [AdguardBrowserExtension#3015].
- `$popup,third-party` modifiers cause document blocking [AdguardBrowserExtension#3012].
- `$removeparam` incorrectly removes parameters from encoded URLs [AdguardBrowserExtension#3076].
- Pattern shortcut extraction from regexp patterns with character classes [AdguardBrowserExtension#2924].

[3.1.0-alpha.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.1.0-alpha.8
[AdguardBrowserExtension#3014]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3014
[AdguardBrowserExtension#3012]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3012
[AdguardBrowserExtension#3076]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3076
[AdguardBrowserExtension#2924]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2924

## [3.0.8] - 2024-11-25

### Changed

- Error throwing for empty modifier list in network rules.
- Updated `@adguard/agtree` to `v2.1.4`.

### Fixed

- Handling missing children data in the deserializer for certain nodes.

[3.0.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.8

## [3.0.7] - 2024-11-19

### Fixed

- `$removeparam` fails to match encoded URL params in MV2 [AdguardBrowserExtension#3015].

[AdguardBrowserExtension#3015]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/3015
[3.0.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.7

## [3.0.6] - 2024-11-02

### Changed

- Updated `@adguard/agtree` to `v2.1.3`.

[3.0.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.6

## [3.1.0-alpha.7] - 2024-10-16

### Fixed

- Excluding request types causes document blocking [AdguardBrowserExtension#2992].
- Not unique `eventId` on `ApplyPermissionsRule` filtering log events.

[3.1.0-alpha.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.1.0-alpha.7
[AdguardBrowserExtension#2992]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2992

## [3.1.0-alpha.6] - 2024-10-09

### Fixed

- Content-type matching of `$permissions` and `$removeparam` rules [AdguardBrowserExtension#2954].

[3.1.0-alpha.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.1.0-alpha.6
[AdguardBrowserExtension#2954]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2954

## [3.1.0-alpha.5] - 2024-10-02

### Changed

- Updated [@adguard/scriptlets] to `v1.12.1`.

[3.1.0-alpha.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.1.0-alpha.5

## [3.0.5] - 2024-09-26

### Fixed

- Scriptlets exclusion matching is not working properly
  for rules with arguments [AdguardBrowserExtension#2947].

[3.0.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.5
[AdguardBrowserExtension#2947]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2947

## [3.1.0-alpha.4] - 2024-09-20

### Fixed

- In some cases dynamic rules can have not unique IDs [AdguardBrowserExtension#2953].

[3.1.0-alpha.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.1.0-alpha.4
[AdguardBrowserExtension#2953]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2953

## [3.0.4] - 2024-09-19

### Changed

- Updated [@adguard/agtree] to `v2.1.2`.

[3.0.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.4

## [3.0.3] - 2024-09-19

### Changed

- Updated [@adguard/agtree] to `v2.1.1`.
- Updated [@adguard/css-tokenizer] to `v1.1.1`.

[3.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.3

## [3.1.0-alpha.3] - 2024-08-30

### Changed

- Updated [@adguard/scriptlets] to `v1.11.27`.

[3.1.0-alpha.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.1.0-alpha.3

## [3.0.2] - 2024-08-29

### Changed

- Updated [@adguard/scriptlets] to `v1.11.27`.

[3.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.2

## [3.0.1] - 2024-08-27

### Fixed

- Negated domains in the $to modifier are not working as expected [AdguardBrowserExtension#2910].

[3.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.1
[AdguardBrowserExtension#2910]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2910

## [3.0.0] - 2024-08-15

### Added

- Support of pipe separator in `$permissions` modifier values [#116].
- Support for disabling specific `$stealth` options:
  `searchqueries`, `donottrack`, `referrer`, `xclientdata`, `1p-cookie` and `3p-cookie` [#100].
- Support for regexp values in `$domain` modifier of network and cosmetic rules [#41].
- New `$permissions` modifier to set Permissions-Policy response header [#66].
- New `$header` modifier to match requests by response headers [#63].
- Support conversion to DNR for `$permissions` modifier.
- Support conversion to DNR for `$cookie` modifier.
- `$url` modifier support for non-basic rules [#64].
- Ability to allowlist scriptlets by name [#377].
- New rule indexing algorithm. The storage index is now an integer representing
  the rule position in the concatenated filter list text.
  The list id is determined by the pre-stored filter list offset during the scan.
- Allowlist rule creation utilities: `createAllowlistRuleNode` and `createAllowlistRuleList`.
- `PreprocessFilterList` utility class to preprocess filter lists before scanning.
- Source map and source map utilities.
- Utility for extension resource names.

### Changed

- How rule validation on being `too wide` works. New rule is "total rule length must be 4 or more characters" [#110].
- Integrated AGTree library into the project [#85].
- `IFilter`'s content now based on `PreprocessFilterList` interface.
- Rule classes now expect AGTree AST nodes in the constructor instead of rule text.
- Reworked CSS validation. Now it's done with the [@adguard/css-tokenizer] package.
- Reworked scanning mechanism, from now on the scanner expects an AGTree byte buffer
  and reads the AGTree rule nodes from it.
- Changed `IRuleList`s `retrieveRuleText` method to `retrieveRuleNode`.
- `BufferRuleList` now expects an AGTree byte buffer in the constructor.
- `ILineReader` changed to `IReader`.
- `$header` modifier removed from supported modifiers list in the declarative converter.

### Fixed

- Shortcut extraction from regexp patterns with zero-length alternative [#69].
- Scriptlets not being logged when filtering log is open [AdguardBrowserExtension#2481].
- Filtering log clearing on `$removeparam` rule application [AdguardBrowserExtension#2442].
- Extension leaking it's instance id when redirecting requests [AdguardBrowserExtension#2278].
- Cosmetic option allowlist rules interfering with basic blocking rules [AdguardBrowserExtension#2690].

### Removed

- `BufferLineReader`, `FileLineReader`, `StringRuleList`, `RuleValidator`, `ScriptletParser`
  and `RuleConverter` classes.
- Cosmetic rule parser.

[3.0.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v3.0.0
[#116]: https://github.com/AdguardTeam/tsurlfilter/issues/116
[#110]: https://github.com/AdguardTeam/tsurlfilter/issues/110
[#100]: https://github.com/AdguardTeam/tsurlfilter/issues/100
[#85]: https://github.com/AdguardTeam/tsurlfilter/issues/85
[#69]: https://github.com/AdguardTeam/tsurlfilter/issues/69
[#64]: https://github.com/AdguardTeam/tsurlfilter/issues/64
[#63]: https://github.com/AdguardTeam/tsurlfilter/issues/63
[#41]: https://github.com/AdguardTeam/tsurlfilter/issues/41
[AdguardBrowserExtension#2690]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2690
[AdguardBrowserExtension#2278]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2278

## [2.2.23] - 2024-08-01

### Changed

- Updated [@adguard/scriptlets] to `v1.11.16`.

[2.2.23]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.23

## [2.2.22] - 2024-07-17

### Fixed

- listId -1 not found in the storage

[2.2.22]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.22

## [2.2.21] - 2024-07-12

### Changed

- Updated [@adguard/scriptlets] to `v1.11.6`.

[2.2.21]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.21

## [2.2.20] - 2024-07-01

### Added

- Ability to allowlist scriptlets by name [Scriptlets#377].
- New rule indexing algorithm. The storage index is now an integer representing
  the rule position in the concatenated filter list text.
  The list id is determined by the pre-stored filter list offset during the scan.

### Changed

- Updated [@adguard/scriptlets] to `v1.11.1`.

[2.2.20]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.20
[Scriptlets#377]: https://github.com/AdguardTeam/Scriptlets/issues/377

## [2.2.19] - 2024-04-03

### Added

- Simple support of `$header` modifier — just for compiler validation.

[2.2.19]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.19

## [2.2.18] - 2024-03-29

### Fixed

- Do not block "Should collapse" mechanism with `$popup` rules.

[2.2.18]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.18

## [2.2.17] - 2024-03-28

### Changed

- Updated [@adguard/scriptlets] to `v1.10.25`.

[2.2.17]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.17

## [2.2.16] - 2024-03-28

### Fixed

- Correct work `$all` and `$popup` when they both selected for request
  [AdguardBrowserExtension#2620], [AdguardBrowserExtension#2728].

[2.2.16]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.16

## [2.2.15] - 2024-03-01

### Changed

- `$popup` should not disable simple blocking rule [AdguardBrowserExtension#2728].

[2.2.15]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.15
[AdguardBrowserExtension#2728]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2728

## [2.2.14] - 2024-02-13

### Added

- New `BufferRuleList` class that is supposed to replace `StringRuleList`.
  It provides the same performance, but at the same time uses less memory
  as the original filter list is stored as a UTF-8 encoded byte array.
  In addition to that, it solves the problem of leaking links to the original leaking strings
  that in turn was leading to higher memory usage.

[2.2.14]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.14

## [2.2.13] - 2024-02-13

### Changed

- Updated [@adguard/scriptlets] to `v1.10.1`.

[2.2.13]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.13

## [2.2.12] - 2024-02-07

### Changed

- Priority calculation for `$popup` modifier [AdguardBrowserExtension#2620].

[2.2.12]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.12
[AdguardBrowserExtension#2620]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2620

## [2.2.11] - 2024-01-25

### Changed

- Disable default support of newly added modifiers in MV3 converter.

[2.2.11]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.11

## [2.2.10] - 2024-01-09

### Added

- Export path for type declarations.

[2.2.10]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.10

## [2.2.9] - 2023-12-27

### Changed

- Updated [@adguard/scriptlets] to `v1.9.105`.

### Fixed

- Cosmetic rules with wildcard do not work on some domains [AdguardBrowserExtension#2650].

[2.2.9]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.9
[AdguardBrowserExtension#2650]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2650

## [2.2.8] - 2023-12-07

### Added

- Library version number to the exports [AdguardBrowserExtension#2237].

[2.2.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.8
[AdguardBrowserExtension#2237]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2237

## [2.2.7] - 2023-11-30

### Changed

- Updated [@adguard/scriptlets] to `v1.9.101`.

[2.2.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.7

## [2.2.6] - 2023-11-15

### Changed

- Updated [@adguard/scriptlets] to `v1.9.96`.

[2.2.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.6

## [2.2.5] - 2023-11-13

### Changed

- Updated [@adguard/scriptlets] to `v1.9.91`.

[2.2.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.5

## [2.2.4] - 2023-11-08

### Added

- Support of `$permissions` modifier for compiler validation [#66].

[2.2.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.4
[#66]: https://github.com/AdguardTeam/tsurlfilter/issues/66

## [2.2.3] - 2023-11-03

### Added

- Support of `$referrerpolicy` modifier for compiler validation [FiltersCompiler#191].

[2.2.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.3
[FiltersCompiler#191]: https://github.com/AdguardTeam/FiltersCompiler/issues/191

## [2.2.2] - 2023-10-17

### Fixed

- Added all resource types for $removeparam [AdGuardMV3#49].

[2.2.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.2
[AdGuardMV3#49]: https://github.com/AdguardTeam/AdGuardMV3/issues/49

## [2.2.1] - 2023-10-13

### Changed

- Updated [@adguard/scriptlets] to `v1.9.83`.

[2.2.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.1

## [2.2.0] - 2023-10-12

### Added

- Support for $badfilter rules to Declarative Converter.

[2.2.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.2.0

## [2.1.12] - 2023-09-25

### Fixed

- Scriptlets not being logged when filtering log is open [AdguardBrowserExtension#2481].
- Filtering log clearing on `$removeparam` rule application [AdguardBrowserExtension#2442].

[2.1.12]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.12
[AdguardBrowserExtension#2481]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2481
[AdguardBrowserExtension#2442]: https://github.com/AdguardTeam/AdguardBrowserExtension/issues/2442

## [2.1.11] - 2023-08-25

### Changed

- Updated [@adguard/scriptlets] to `v1.9.72`.

[2.1.11]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.11

## [2.1.10] - 2023-08-21

### Changed

- Updated [@adguard/scriptlets] to `v1.9.70`.

[2.1.10]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.10

## [2.1.9] - 2023-08-18

### Added

- Added `CspReport` to RequestType enum.

[2.1.9]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.9

## [2.1.8] - 2023-08-14

### Fixed

- Crash on converting allowlist csp rules.

[2.1.8]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.8

## [2.1.7] - 2023-08-10

### Added

- Support for `$to` modifier in the MV3 converter.
- Support for `$method` modifier in the MV3 converter.

### Changed

- Replace the `ip6addr` and `netmask` dependencies with the platform-independent
  `cidr-tool`.
- Remove Node Api polyfills from the bundle.

### Fixed

- Bad conversion of `allowAllRequests` rules.

[2.1.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.7

## [2.1.6] - 2023-08-04

### Changed

- Updated [@adguard/scriptlets] to `v1.9.62`.
- Esm module now imports external dependencies instead of bundling.

[2.1.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.6

## [2.1.5] - 2023-07-21

### Changed

- Updated [@adguard/scriptlets] to `v1.9.57`.

[2.1.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.5

## [2.1.4] - 2023-07-13

### Added

- Support for `$csp` modifier in the MV3 converter.
- Scheme for converting network rules into declarative rules.

### Changed

- Converting rules in MV3 with these modifiers `$elemhide`, `$specifichide`
  and `$generichide` now does not cause any errors and is simply skipped.

### Fixed

- Matching result caching for rules with `$method` modifier.

[2.1.4]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.4

## [2.1.3] - 2023-06-26

### Added

- New `$to` modifier to match requests by target domains and subdomains.
- In the MV3 declarative converter, the obsolete `$mp4` and `$empty` are now
  converted by replacing them with `$redirect` rules.
- Support for $removeheader modifier in the MV3 converter.

### Fixed

- Rule converter incorrectly converting network rules with regexp.

[2.1.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.3

## [2.1.2] - 2023-06-19

### Fixed

- Unwanted escape character removal when running `RuleConverter.convertRule()`
  on rules with regexp-value modifiers.

[2.1.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.2

## [2.1.1] - 2023-06-16

### Added

- New `$method` modifier to match requests by HTTP method.
- New `NetworkRule` method `isFilteringDisabled` to check if rule is completely
  disabled filtering.

[2.1.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.1

## [2.1.0] - 2023-06-14

### Changed

- The algorithm of priority calculation: adding more accurate calculation
  of weights for each rule type - more details in [KnowledgeBase#196].
- `$all` modifier is one NetworkRule rule with all included options.
- Removed `$csp` modifier from `$all` (`$inline-font` and `$inline-script`).
- `$document` in blocking rule now just puts content-type: document (main_frame).
- Exception with `$document` modifier, for example in rule
  `@@||example.com^$document` is an alias for
  `$content,jsinject,elemhide,urlblock`.
  In all other cases, `$document` is treated as a regular content-type modifier.
- Exceptions with `$urlblock` disables `$cookie` rules.
- `$redirect` rules are higher in priority than blocking rules.
- Exceptions are higher in priority than `$redirect` and blocking rules.
- `$important` is higher than all others.

[2.1.0]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.1.0
[KnowledgeBase#196]: https://github.com/AdguardTeam/KnowledgeBase/pull/196

## [2.0.7] - 2023-06-14

### Fixed

- Do not remove escape characters from regexp modifiers values during
  `RuleConverter.convertRule()`.

[2.0.7]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.7

## [2.0.6] - 2023-06-06

### Changed

- Updated [@adguard/scriptlets] to `v1.9.37`.

### Fixed

- Domain matching for wildcard tld in rules.

[2.0.6]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.6

## [2.0.5] - 2023-04-24

### Changed

- RuleConverter speed has been improved by 2x [#83].
- Declarative converter build has been separated from the main package.

[2.0.5]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.5
[#83]: https://github.com/AdguardTeam/tsurlfilter/issues/83

<!-- 2.0.4 is the same as 2.0.3, no difference -->

## [2.0.3] - 2023-04-17

### Fixed

- `require` export of `umd`.

[2.0.3]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.3

## [2.0.2] - 2023-04-17

### Changed

- Updated [@adguard/scriptlets] to `v1.9.7`.

[2.0.2]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.2

## [2.0.1] - 2023-03-31

### Added

- New `DeclarativeConverter` API that provides functionality for converting AG
  rules to MV3 declarative syntax.
- New `@adguard/tsurlfilter/cli` tool for compiling filter lists into
  declarative MV3 rules from the terminal.

### Removed

- Removed `ContentFilter`, `ContentFiltering`, `ModificationsListener`,
  `RequestContext`, `ExtendedCss`, `CssHitsCounter`, `CookieController`,
  `StealthHelper`, `CookieFiltering`, `HeadersService` classes.
  The provided functionality is now available in the new
  `@adguard/tswebextension` package.
- Removed `TSUrlFilterContentScript` API. Now content script is implemented in
  the `@adguard/tswebextension` package.

[2.0.1]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.1

## [2.0.0-alpha.49] - 2023-03-14

### Changed

- Updated [@adguard/scriptlets] to `v1.9.1`.

[2.0.0-alpha.49]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.0-alpha.49

## [2.0.0-alpha.47]  - 2023-01-20

### Changed

- The enum RequestType is made as const to avoid side effects for tree shaking.

[2.0.0-alpha.47]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.0-alpha.47

## [2.0.0-alpha.35] - 2022-12-23

### Removed

- Support of `$webrtc` modifier.

[2.0.0-alpha.35]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v2.0.0-alpha.35

## [1.0.77] - 2023-03-10

### Changed

- Updated [@adguard/scriptlets] to `v1.9.1`.

[1.0.77]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.77

## [1.0.76] - 2023-03-01

### Fixed

- Avoid cases where two `CssHitsCounter`s try to append and remove the same
  elements one after another.

[1.0.76]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.76

## [1.0.75] - 2023-02-17

### Changed

- Updated [@adguard/extended-css] to `v2.0.51`.

[1.0.75]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.75

## [1.0.74] - 2023-02-07

### Changed

- Updated [@adguard/extended-css] to `v2.0.49`.

[1.0.74]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.74

## [1.0.73] - 2023-02-01

### Changed

- Updated [@adguard/extended-css] to `v2.0.45`.

[1.0.73]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.73

## [1.0.68] - 2023-01-19

### Changed

- Updated [@adguard/scriptlets] to `v1.8.2`.

[1.0.68]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.68

## [1.0.67] - 2022-12-27

### Added

- Simple support of `$jsonprune` modifier — just for compiler validation.

### Changed

- Improved selector validation unknown pseudo-class error.

[1.0.67]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.67

## [1.0.66] - 2022-12-23

### Removed

- Support of `$webrtc` modifier.

[1.0.66]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.66

## [1.0.65] - 2022-12-22

### Changed

- Updated [@adguard/extended-css] to `v2.0.33`.
- Updated [@adguard/scriptlets] to `v1.7.19`.

[1.0.65]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.65

## [1.0.64] - 2022-12-16

### Changed

- Updated [@adguard/scriptlets] to `v1.7.14`.

[1.0.64]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.64

## [1.0.63] - 2022-12-13

### Changed

- Updated [@adguard/scriptlets] to `v1.7.13`.

[1.0.63]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.63

## [1.0.62] -  2022-12-12

### Changed

- Always consider `:has()` pseudo-class as extended.

[1.0.62]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.62

## [1.0.59] - 2022-12-08

### Changed

- Updated [@adguard/extended-css] to `v2.0.26`.

[1.0.59]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.59

## [1.0.57] - 2022-12-06

### Changed

- Updated [@adguard/extended-css] to `v2.0.24`.
- Updated [@adguard/scriptlets] to `v1.7.10`.

### Removed

- `:if()` and `:if-not()` pseudo-classes

[1.0.57]: https://github.com/AdguardTeam/tsurlfilter/releases/tag/tsurlfilter-v1.0.57

[@adguard/logger]: ../logger/CHANGELOG.md
[@adguard/agtree]: ../agtree/CHANGELOG.md
[@adguard/css-tokenizer]: ../css-tokenizer/CHANGELOG.md

[@adguard/extended-css]: https://github.com/AdguardTeam/ExtendedCss/blob/master/CHANGELOG.md
[@adguard/scriptlets]: https://github.com/AdguardTeam/Scriptlets/blob/master/CHANGELOG.md
